// Worker de cantaroarte.com: los archivos estáticos se sirven solos (assets);
// este script solo atiende /api/* (panel /admin). Ver wrangler.jsonc → assets.run_worker_first.
import { handleApi, type Env } from './lib/api.ts';

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const url = new URL(req.url);
    if (url.pathname.startsWith('/api/')) return handleApi(req, env);
    return env.ASSETS.fetch(req);
  },
};
