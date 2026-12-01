import { cloudflareTest, readD1Migrations } from '@cloudflare/vitest-plugin';
import { defineConfig } from 'vitest/config';

// テストは2種類:
// - worker:   API・認証・ページ配信。Workers ランタイム(Miniflare)上で動く。D1 はテストごとにローカルの一時DB
// - frontend: 画面の JavaScript(public/js)のうち DOM に依存しない計算・判定。Node 上で動く
export default defineConfig(async () => {
  const migrations = await readD1Migrations('./migrations');
  return {
    test: {
      projects: [
        {
          plugins: [
            cloudflareTest({
              wrangler: { configPath: './wrangler.jsonc' },
              miniflare: {
                // テスト用の値で上書きする(本物のシークレットは使わない)
                bindings: {
                  TEST_MIGRATIONS: migrations,
                  TURNSTILE_SECRET_KEY: 'test-turnstile-secret',
                  IP_HASH_SALT: 'test-salt',
                  ADMIN_EMAIL: 'admin@example.com',
                  ACCESS_TEAM_DOMAIN: 'test-team.cloudflareaccess.com',
                  ACCESS_AUD: 'test-aud',
                  // .dev.vars の ADMIN_DEV_BYPASS=true が読み込まれても、テストでは認証を必ず通す
                  ADMIN_DEV_BYPASS: '',
                },
              },
            }),
          ],
          test: {
            name: 'worker',
            include: ['test/**/*.test.ts'],
            setupFiles: ['./test/setup.ts'],
          },
        },
        {
          test: {
            name: 'frontend',
            include: ['test-frontend/**/*.test.js'],
            environment: 'node',
          },
        },
      ],
    },
  };
});
