export interface Env {
  DB: D1Database;
  ASSETS: Fetcher;
  TURNSTILE_SITE_KEY: string;
  TURNSTILE_SECRET_KEY: string;
  /** 管理画面に入れるメールアドレス。カンマ区切りで複数指定できる */
  ADMIN_EMAIL: string;
  /** Cloudflare Access のチームドメイン(例: myteam.cloudflareaccess.com) */
  ACCESS_TEAM_DOMAIN?: string;
  /** Cloudflare Access アプリケーションの AUD タグ */
  ACCESS_AUD?: string;
  IP_HASH_SALT?: string;
  /** 管理画面に出す環境名の帯(wrangler.admin.jsonc で「本番DBを操作中」を設定)。本番では空 */
  ENV_LABEL?: string;
  /** 管理画面から開く公開サイトのURL(wrangler.admin.jsonc で本番のURLを設定)。空ならこのサーバー自身 */
  PUBLIC_SITE_URL?: string;
  /** ローカル開発専用。'true' のとき管理APIの認証をスキップする */
  ADMIN_DEV_BYPASS?: string;
}

export const COMMENT_TYPES = ['impression', 'bug', 'request'] as const;
export type CommentType = (typeof COMMENT_TYPES)[number];

export const COMMENT_STATUSES = ['visible', 'hidden'] as const;
export type CommentStatus = (typeof COMMENT_STATUSES)[number];

export const COMMENT_BODY_MAX = 1000;
export const REPLY_BODY_MAX = 2000;
/** 同じIPからの連続投稿を禁止する秒数 */
export const POST_INTERVAL_SECONDS = 60;

export interface AppRow {
  id: number;
  slug: string;
  name: string;
  tagline: string;
  description: string;
  features: string;
  usage_steps: string;
  version: string;
  platform: string;
  language: string;
  file_size: string;
  license: string;
  download_url: string;
  repo_url: string;
  screenshot_url: string;
  is_published: number;
  created_at: string;
  updated_at: string;
}

export interface CommentRow {
  id: number;
  app_id: number;
  type: CommentType;
  body: string;
  status: CommentStatus;
  reply: string | null;
  replied_at: string | null;
  ip_hash: string;
  created_at: string;
}

export function isCommentType(v: unknown): v is CommentType {
  return typeof v === 'string' && (COMMENT_TYPES as readonly string[]).includes(v);
}

export function isCommentStatus(v: unknown): v is CommentStatus {
  return typeof v === 'string' && (COMMENT_STATUSES as readonly string[]).includes(v);
}
