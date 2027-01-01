// API del panel /admin: sesión, lectura del catálogo y guardado (cada guardado = un commit en GitHub).
import {
  CATEGORY_ICONS,
  ValidationError,
  formatList,
  moveProduct,
  parseProducts,
  saveCategory,
  saveProduct,
  toFileShape,
  type Categoria,
  type Coleccion,
  type Producto,
} from './catalog.ts';
import { ConflictError, GitHubError, commitFiles, readFiles, type GitHubConfig } from './github.ts';
import { fakeGitHub } from './fake-github.ts';
import { photoPath, validatePhoto } from './photo.ts';
import { SESSION_COOKIE, SESSION_MAX_AGE_S, createSession, passwordMatches, verifySession } from './session.ts';

export type Env = {
  ASSETS: { fetch(r: Request): Promise<Response> };
  LOGIN_LIMITER?: { limit(o: { key: string }): Promise<{ success: boolean }> };
  ADMIN_PASSWORD: string;
  SESSION_SECRET: string;
  GITHUB_TOKEN: string;
  GITHUB_REPO: string;
  GITHUB_BRANCH: string;
  /** Solo en local (.dev.vars): "1" = GitHub simulado en memoria, leyendo el repo público. */
  FAKE_GITHUB?: string;
};

export const PATHS = {
  cartaProductos: 'src/content/menu/products.json',
  cartaCategorias: 'src/content/menu/categories.json',
  artesaniasProductos: 'src/content/artesanias/products.json',
  artesaniasCategorias: 'src/data/craft-categories.json',
} as const;

const files = (c: Coleccion) =>
  c === 'carta'
    ? { productos: PATHS.cartaProductos, categorias: PATHS.cartaCategorias, grupo: 'categoryId' }
    : { productos: PATHS.artesaniasProductos, categorias: PATHS.artesaniasCategorias, grupo: 'category' };

const MAX_BODY = 4 * 1024 * 1024;

const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...headers } });
const empty = (status: number, headers: Record<string, string> = {}) => new Response(null, { status, headers: { 'Cache-Control': 'no-store', ...headers } });
const error = (status: number, message: string) => json({ error: message }, status);

const cookie = (value: string, maxAge: number) =>
  `${SESSION_COOKIE}=${value}; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=${maxAge}`;

function readCookie(req: Request): string | null {
  const m = new RegExp(`(?:^|;\\s*)${SESSION_COOKIE}=([^;]+)`).exec(req.headers.get('Cookie') ?? '');
  return m ? m[1]! : null;
}

let devFake: ReturnType<typeof fakeGitHub> | null = null;

function github(env: Env, f?: typeof fetch): GitHubConfig {
  // En Workers, `fetch` llamado como método de otro objeto (cfg.fetch(...)) lanza "Illegal invocation".
  let doFetch: typeof fetch = f ?? ((input, init) => fetch(input, init));
  if (!f && env.FAKE_GITHUB === '1') {
    devFake ??= fakeGitHub({}, async (path) => {
      const r = await fetch(`https://raw.githubusercontent.com/${env.GITHUB_REPO}/${env.GITHUB_BRANCH}/${path}`);
      return r.ok ? r.text() : null;
    });
    doFetch = devFake.fetch;
  }
  return { token: env.GITHUB_TOKEN, repo: env.GITHUB_REPO, branch: env.GITHUB_BRANCH, fetch: doFetch };
}

const coleccion = (v: unknown): Coleccion => {
  if (v === 'carta' || v === 'artesanias') return v;
  throw new ValidationError('Colección inválida.');
};

/** Ordena por el orden de las categorías y luego por sortOrder, y escribe el archivo. */
function writeProducts(c: Coleccion, list: Producto[], cats: Categoria[]): string {
  const rank = new Map(cats.map((x) => [x.id, x.sortOrder]));
  const sorted = [...list].sort((a, b) => (rank.get(a.category) ?? 1e9) - (rank.get(b.category) ?? 1e9) || a.sortOrder - b.sortOrder);
  return formatList(sorted.map((p) => toFileShape(c, p)), files(c).grupo);
}

export async function handleApi(req: Request, env: Env, deps: { now?: () => number; fetch?: typeof fetch } = {}): Promise<Response> {
  const now = deps.now ?? Date.now;
  const url = new URL(req.url);
  const route = `${req.method} ${url.pathname}`;

  if (!env.ADMIN_PASSWORD || !env.SESSION_SECRET) return error(500, 'Falta configurar el panel (contraseña o clave de sesión).');

  let body: Record<string, unknown> = {};
  if (req.method === 'POST') {
    if (req.headers.get('Origin') !== url.origin) return error(403, 'Origen no permitido.');
    if (Number(req.headers.get('Content-Length') ?? 0) > MAX_BODY) return error(413, 'La foto es demasiado grande.');
    try {
      const text = await req.text();
      if (text.length > MAX_BODY) return error(413, 'La foto es demasiado grande.');
      body = text ? (JSON.parse(text) as Record<string, unknown>) : {};
    } catch {
      return error(400, 'Datos inválidos.');
    }
  }

  if (route === 'POST /api/login') {
    const ip = req.headers.get('CF-Connecting-IP') ?? 'local';
    if (env.LOGIN_LIMITER && !(await env.LOGIN_LIMITER.limit({ key: `login:${ip}` })).success) {
      return error(429, 'Demasiados intentos. Espera un minuto e intenta de nuevo.');
    }
    if (!(await passwordMatches(String(body['password'] ?? ''), env.ADMIN_PASSWORD, env.SESSION_SECRET))) {
      return error(401, 'Contraseña incorrecta.');
    }
    return empty(204, { 'Set-Cookie': cookie(await createSession(env.SESSION_SECRET, now()), SESSION_MAX_AGE_S) });
  }

  if (!(await verifySession(readCookie(req), env.SESSION_SECRET, now()))) return error(401, 'Tu sesión terminó. Vuelve a entrar.');

  const gh = github(env, deps.fetch);
  try {
    switch (route) {
      case 'POST /api/logout':
        return empty(204, { 'Set-Cookie': cookie('', 0) });

      case 'GET /api/sesion':
        return json({ ok: true });

      case 'GET /api/catalogo': {
        const { files: f } = await readFiles(gh, Object.values(PATHS));
        return json({
          carta: { categorias: JSON.parse(f[PATHS.cartaCategorias]!), productos: parseProducts('carta', f[PATHS.cartaProductos]!) },
          artesanias: {
            categorias: JSON.parse(f[PATHS.artesaniasCategorias]!),
            productos: parseProducts('artesanias', f[PATHS.artesaniasProductos]!),
          },
          iconos: CATEGORY_ICONS,
          // Las fotos actuales se ven desde el repo público (incluye las recién subidas, con unos minutos de caché).
          fotosBase: `https://raw.githubusercontent.com/${env.GITHUB_REPO}/${env.GITHUB_BRANCH}/src/assets/`,
        });
      }

      case 'POST /api/producto': {
        const c = coleccion(body['coleccion']);
        const foto = typeof body['foto'] === 'string' && body['foto'] ? validatePhoto(body['foto']) : null;
        const { productos, categorias } = files(c);
        let saved: Producto | null = null;
        await commitFiles(
          gh,
          (f) => {
            const cats = JSON.parse(f[categorias]!) as Categoria[];
            const r = saveProduct(parseProducts(c, f[productos]!), cats, body['producto'], body['quitarFoto'] === true ? { image: null } : {});
            let list = r.list;
            let producto = r.producto;
            const out: { path: string; content: string | Uint8Array }[] = [];
            if (foto) {
              const image = photoPath(c, producto.id, now());
              producto = { ...producto, image };
              list = list.map((p) => (p.id === producto.id ? producto : p));
              out.push({ path: `src/assets/${image}`, content: foto });
            }
            saved = producto;
            out.unshift({ path: productos, content: writeProducts(c, list, cats) });
            return { files: out, message: `carta(panel): ${r.accion} ${producto.name}` };
          },
          [productos, categorias],
        );
        return json({ ok: true, producto: saved });
      }

      case 'POST /api/mover': {
        const c = coleccion(body['coleccion']);
        const dir = body['direccion'] === 'abajo' ? 'abajo' : 'arriba';
        const { productos, categorias } = files(c);
        await commitFiles(
          gh,
          (f) => {
            const cats = JSON.parse(f[categorias]!) as Categoria[];
            const list = parseProducts(c, f[productos]!);
            const moved = moveProduct(list, String(body['id'] ?? ''), dir);
            const name = list.find((p) => p.id === body['id'])?.name ?? '';
            return { files: [{ path: productos, content: writeProducts(c, moved, cats) }], message: `carta(panel): ordenar ${name}` };
          },
          [productos, categorias],
        );
        return json({ ok: true });
      }

      case 'POST /api/categoria': {
        let saved: Categoria | null = null;
        await commitFiles(
          gh,
          (f) => {
            const r = saveCategory(JSON.parse(f[PATHS.cartaCategorias]!) as Categoria[], body['categoria']);
            saved = r.categoria;
            const sorted = [...r.cats].sort((a, b) => a.sortOrder - b.sortOrder);
            return {
              files: [{ path: PATHS.cartaCategorias, content: formatList(sorted) }],
              message: `carta(panel): ${r.accion} categoría ${r.categoria.name}`,
            };
          },
          [PATHS.cartaCategorias],
        );
        return json({ ok: true, categoria: saved });
      }

      default:
        return error(404, 'Ruta no encontrada.');
    }
  } catch (e) {
    if (e instanceof ValidationError) return error(400, e.message);
    if (e instanceof ConflictError) return error(409, e.message);
    // El registro (Cloudflare → Workers → cantaro-web → Registros) lleva el código y el motivo de GitHub; nunca el token.
    console.error(`[panel] ${route}:`, e instanceof Error ? e.message : String(e));
    if (e instanceof GitHubError && (e.status === 401 || e.status === 403)) {
      return error(502, 'El panel no tiene permiso para guardar en GitHub. Avísale al administrador (revisar el token).');
    }
    return error(502, 'No se pudo guardar en este momento. Intenta de nuevo en un rato.');
  }
}
