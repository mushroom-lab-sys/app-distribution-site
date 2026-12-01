import { Hono } from 'hono';
import type { Env } from './types';
import { publicApi } from './routes/public';
import { adminApi } from './routes/admin';
import { notFoundPage, pages } from './routes/pages';

// Worker が動くのは wrangler.jsonc の run_worker_first に書いたパス(/api/*, /apps/*)だけ。
// それ以外は assets 設定で public/ から直接配信される
const app = new Hono<{ Bindings: Env }>();

app.route('/api/admin', adminApi);
app.route('/api', publicApi);
app.route('/', pages);

app.notFound((c) => (c.req.path.startsWith('/api/') ? c.json({ error: 'not_found' }, 404) : notFoundPage(c)));
app.onError((err, c) => {
  console.error(err);
  return c.json({ error: 'internal_error' }, 500);
});

export default app;
