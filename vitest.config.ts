import { cloudflareTest, readD1Migrations } from '@cloudflare/vitest-plugin';
import { defineConfig } from 'vitest/config';

// テストは Workers ランタイム(Miniflare)上で動く。D1 はテストごとにローカルの一時DB
export default defineConfig(async () => {
  const migrations = await readD1Migrations('./migrations');
  return {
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
      setupFiles: ['./test/setup.ts'],
    },
  };
});
