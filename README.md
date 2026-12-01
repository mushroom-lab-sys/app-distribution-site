# アプリ配布サイト

個人で開発したアプリを配布し、使った人から感想・バグ報告・改善要望を**登録不要・匿名で**受け付けるWebサイトです。
Cloudflare の無料枠だけで運用できるように設計しています。

**公開中のサイト**: https://app-distribution-site.mushroom-lab.workers.dev

[![CI](https://github.com/mushroom-lab-sys/app-distribution-site/actions/workflows/ci.yml/badge.svg)](https://github.com/mushroom-lab-sys/app-distribution-site/actions/workflows/ci.yml)

## 主な機能

**利用者向け**
- アプリ一覧と詳細ページ(概要・機能・使い方・スペック・スクリーンショット)
- ダウンロード(配布ファイルは GitHub Releases に置き、サイトはリンクのみ)
- ダウンロード数の集計と、トップページでの総ダウンロード数・アプリ別ランキング表示
- 匿名フィードバック(感想 / バグ報告 / 改善要望)の投稿と一覧、開発者からの返信表示

**管理者向け**
- コメント管理: 未返信・返信済み・非表示で絞り込み、返信・非表示・削除
- アプリ管理: アプリの追加・編集・公開/非公開の切り替え

## 技術構成

| 項目 | 採用技術 |
|---|---|
| ホスティング | Cloudflare Workers + Static Assets |
| API | [Hono](https://hono.dev/)(TypeScript) |
| データベース | Cloudflare D1(SQLite) |
| スパム対策 | Cloudflare Turnstile |
| 管理者認証 | Cloudflare Access の JWT を [jose](https://github.com/panva/jose) で検証 |
| フロントエンド | HTML / CSS / JavaScript(ES Modules。フレームワーク・ビルド工程なし) |
| テスト | Vitest + `@cloudflare/vitest-plugin`(Workers ランタイム上で実行) |
| CI / CD | GitHub Actions(型チェック・テスト → main への push でテストが通ったら本番へ自動デプロイ) |

```mermaid
flowchart LR
  User[利用者のブラウザ] -->|HTML / CSS / JS| Assets[Static Assets<br>public/]
  User -->|/api/* と /apps/*| Worker[Worker<br>Hono]
  Worker --> D1[(D1<br>apps / comments / downloads)]
  Worker -->|トークン検証| Turnstile[Turnstile]
  User -->|ダウンロード| Worker
  Worker -->|302 転送| Releases[GitHub Releases]
```

## 設計で工夫した点

### 無料枠に収まる構成
- 静的ファイル(HTML / CSS / JS)は Static Assets から直接配信し、Worker を通しません。Worker が動くのは `/api/*` と `/apps/*` だけです(`run_worker_first`)
- 配布ファイル本体は GitHub Releases に置き、サイト側のストレージや転送量を使いません

### セキュリティ
- **XSS 対策**: ユーザーが入力した文字列は必ず `textContent` で表示し、`innerHTML` を使いません。外部 URL は `http(s):` 以外を弾きます
- **SQL インジェクション対策**: SQL はすべてプレースホルダ(`?` + `bind`)で組み立てています
- **プライバシー**: 生の IP アドレスは保存せず、ソルト付き SHA-256 ハッシュだけを連投制限・ダウンロード集計に使います
- **スパム対策**: Turnstile のトークンをサーバー側で検証し、同じ人からの連続投稿を制限しています
- **管理者認証**: Cloudflare Access が付ける JWT の署名・発行者・AUD・有効期限を検証し、JWT 内のメールアドレスを照合します。偽装できるメールアドレスのヘッダーは信用しません。設定が欠けているときは拒否する(fail closed)ようにしています

### ダウンロード数の集計
- ダウンロードボタンは `/apps/:slug/download` を経由させ、記録してから GitHub Releases へ転送します
- 主キーを (アプリ, IPハッシュ, 日付) にして、同じ人の同じ日の重複は1回と数えます。連打や再読み込みでは増えません
- 検索エンジンなどのクローラーは数えません

### SNS で共有したときの表示
- アプリ詳細ページは Worker で HTML を返す際に、HTMLRewriter でアプリごとのタイトル・説明・OGP 画像を差し込みます。JavaScript を実行しないクローラーにもアプリ名が伝わります

## テスト

75件のテストを、push・プルリクエストのたびに GitHub Actions で自動実行しています。

**Worker(50件)**: API・認証・ページ配信・ダウンロード集計・SEO を、本番と同じ Workers ランタイム上でテストしています。

- 公開API: 一覧・詳細・コメント投稿の入力チェック・連投制限・Turnstile 失敗時の拒否
- 管理API: 正しい JWT だけが通ること(AUD違い・期限切れ・署名の偽造・ヘッダー偽装をすべて拒否)
- ページ: タイトル・OGP の差し込み、HTML のエスケープ、存在しないアプリの 404
- ダウンロード: 重複の除外、クローラーの除外、生 IP を保存しないこと

SEO: 本文・構造化データの差し込みとエスケープ、サイトマップ

外部サービス(Turnstile・Access の公開鍵)への通信はモックに差し替えています。

**画面の JavaScript(25件)**: DOM に依存しない計算・判定を切り出して Node 上でテストしています。

- ランキング: 横軸の目盛り(1・2・5 刻み)、同数は同順位、割合
- 管理画面の公開前チェック: 必須項目の抜け、仮の文字「[…]」の検出
- 共通処理: 日本時間への変換、危険な URL(`javascript:` など)の除外、エラーメッセージ

## 自動デプロイ

`main` に push すると、型チェックとテストがすべて通った場合だけ、GitHub Actions が次を順に実行します。プルリクエストではデプロイしません。

1. 本番 D1 へのマイグレーション(新しいものがあれば)
2. `wrangler deploy`
3. 公開ページ・API・サイトマップが応答するかの確認

```bash
npm test
```

## ローカルで動かす

```bash
npm install
npm run db:migrate:local
cp .dev.vars.example .dev.vars
npm run dev        # http://localhost:8787
```

ローカルでは管理画面の認証をスキップします(`.dev.vars` の `ADMIN_DEV_BYPASS`)。

## ディレクトリ構成

```
├── src/                 Worker(API とアプリ詳細ページ)
│   ├── routes/          public.ts(公開API) / admin.ts(管理API) / pages.ts(/apps/*)
│   └── lib/             認証・Turnstile・ハッシュ・入力検証
├── public/              静的ファイル(トップ・アプリ詳細・管理画面・CSS・JS)
├── migrations/          D1 のマイグレーション
├── test/                Vitest のテスト
└── wrangler.jsonc       Workers / D1 / 静的配信の設定
```
