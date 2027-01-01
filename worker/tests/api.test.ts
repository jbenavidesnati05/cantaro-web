import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { handleApi, PATHS, type Env } from '../lib/api.ts';
import { fakeGitHub } from '../lib/fake-github.ts';
import { createSession } from '../lib/session.ts';

const ORIGIN = 'https://cantaroarte.com';
const NOW = Date.UTC(2027, 0, 1, 15, 30, 0);
const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4]);
const b64 = (b: Uint8Array) => Buffer.from(b).toString('base64');

function setup(limiterOk = true) {
  const seed = Object.fromEntries(Object.values(PATHS).map((p) => [p, fs.readFileSync(p, 'utf8').replace(/\r\n/g, '\n')]));
  const gh = fakeGitHub(seed);
  const env: Env = {
    ASSETS: { fetch: async () => new Response('asset') },
    LOGIN_LIMITER: { limit: async () => ({ success: limiterOk }) },
    ADMIN_PASSWORD: 'Clave2026*',
    SESSION_SECRET: 'secreto',
    GITHUB_TOKEN: 'tok',
    GITHUB_REPO: 'dueno/repo',
    GITHUB_BRANCH: 'main',
  };
  const call = (path: string, init: RequestInit = {}) =>
    handleApi(new Request(`${ORIGIN}${path}`, init), env, { now: () => NOW, fetch: gh.fetch });
  const post = (path: string, body: unknown, headers: Record<string, string> = {}) =>
    call(path, { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: ORIGIN, ...headers }, body: JSON.stringify(body) });
  return { gh, env, call, post };
}

const cookieFor = async (secret = 'secreto') => `cantaro_admin=${await createSession(secret, NOW)}`;

test('login correcto entrega una cookie segura', async () => {
  const { post } = setup();
  const r = await post('/api/login', { password: 'Clave2026*' });
  assert.equal(r.status, 204);
  const c = r.headers.get('Set-Cookie') ?? '';
  for (const part of ['cantaro_admin=v1.', 'HttpOnly', 'Secure', 'SameSite=Strict', 'Path=/', 'Max-Age=2592000']) assert.ok(c.includes(part), part);
});

test('login incorrecto → 401; demasiados intentos → 429', async () => {
  assert.equal((await setup().post('/api/login', { password: 'otra' })).status, 401);
  assert.equal((await setup(false).post('/api/login', { password: 'Clave2026*' })).status, 429);
});

test('sin sesión o con cookie de otra clave → 401', async () => {
  const { call } = setup();
  assert.equal((await call('/api/catalogo')).status, 401);
  assert.equal((await call('/api/catalogo', { headers: { Cookie: await cookieFor('otra') } })).status, 401);
  assert.equal((await call('/api/sesion', { headers: { Cookie: await cookieFor() } })).status, 200);
});

test('catálogo devuelve carta y artesanías', async () => {
  const { call } = setup();
  const r = await call('/api/catalogo', { headers: { Cookie: await cookieFor() } });
  assert.equal(r.status, 200);
  const d = (await r.json()) as { carta: { productos: { id: string; category: string }[]; categorias: unknown[] }; artesanias: { productos: unknown[] }; iconos: string[] };
  assert.ok(d.carta.productos.some((p) => p.id === 'cafe-negro' && p.category === 'bebidas'));
  assert.ok(d.carta.categorias.length >= 3);
  assert.ok(d.artesanias.productos.length > 100);
  assert.ok(d.iconos.includes('coffee'));
  assert.equal((d as unknown as { fotosBase: string }).fotosBase, 'https://raw.githubusercontent.com/dueno/repo/main/src/assets/');
});

test('POST desde otro origen → 403', async () => {
  const { post } = setup();
  const r = await post('/api/producto', {}, { Origin: 'https://malo.example', Cookie: await cookieFor() });
  assert.equal(r.status, 403);
});

test('crear producto con foto hace un solo commit con JSON y foto', async () => {
  const { post, gh } = setup();
  const antes = gh.calls.filter((c) => c.method === 'PATCH').length;
  const r = await post(
    '/api/producto',
    { coleccion: 'carta', producto: { name: 'Tinto campesino', priceCOP: '2.500', category: 'bebidas' }, foto: b64(JPEG) },
    { Cookie: await cookieFor() },
  );
  assert.equal(r.status, 200);
  const d = (await r.json()) as { producto: { id: string; image: string } };
  assert.equal(d.producto.id, 'tinto-campesino');
  assert.equal(d.producto.image, 'menu/tinto-campesino-20270101153000.jpg');
  assert.equal(gh.calls.filter((c) => c.method === 'PATCH').length - antes, 1);
  assert.deepEqual(gh.bytes('src/assets/menu/tinto-campesino-20270101153000.jpg'), JPEG);
  const guardado = gh.file(PATHS.cartaProductos)!;
  assert.match(guardado, /"id": "tinto-campesino", "name": "Tinto campesino", "priceCOP": 2500, "categoryId": "bebidas"/);
  assert.equal(gh.lastCommit()?.message, 'carta(panel): crear Tinto campesino');
});

test('foto de artesanía va a src/assets/crafts', async () => {
  const { post, gh } = setup();
  const r = await post(
    '/api/producto',
    { coleccion: 'artesanias', producto: { id: 'velas-multiproposito', name: 'Velas multipropósito', priceCOP: 5000, category: 'detalles' }, foto: b64(JPEG) },
    { Cookie: await cookieFor() },
  );
  assert.equal(r.status, 200);
  assert.ok(gh.bytes('src/assets/crafts/velas-multiproposito-20270101153000.jpg'));
});

test('foto que no es JPEG o pesa más de 2 MB → 400 con mensaje claro', async () => {
  const { post } = setup();
  const cookie = await cookieFor();
  const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 1, 2]);
  const grande = new Uint8Array(2 * 1024 * 1024 + 1);
  grande.set([0xff, 0xd8, 0xff]);
  for (const foto of [b64(png), b64(grande), '%%%no-base64']) {
    const r = await post('/api/producto', { coleccion: 'carta', producto: { name: 'X', priceCOP: 1000, category: 'bebidas' }, foto }, { Cookie: cookie });
    assert.equal(r.status, 400);
    assert.equal(((await r.json()) as { error: string }).error, 'La foto debe ser JPEG de máximo 2 MB.');
  }
});

test('quitarFoto deja el producto sin foto', async () => {
  const { post, gh } = setup();
  const r = await post(
    '/api/producto',
    { coleccion: 'carta', producto: { id: 'cafe-negro', name: 'Café negro', priceCOP: 2000, category: 'bebidas' }, quitarFoto: true },
    { Cookie: await cookieFor() },
  );
  assert.equal(r.status, 200);
  assert.match(gh.file(PATHS.cartaProductos)!, /"id": "cafe-negro", [^\n]*"image": null/);
});

test('precio inválido → 400 con el mensaje de validación', async () => {
  const { post } = setup();
  const r = await post('/api/producto', { coleccion: 'carta', producto: { name: 'X', priceCOP: '0', category: 'bebidas' } }, { Cookie: await cookieFor() });
  assert.equal(r.status, 400);
  assert.match(((await r.json()) as { error: string }).error, /precio/i);
});

test('mover y crear categoría hacen commit', async () => {
  const { post, gh } = setup();
  const cookie = await cookieFor();
  assert.equal((await post('/api/mover', { coleccion: 'carta', id: 'cafe-negro', direccion: 'arriba' }, { Cookie: cookie })).status, 200);
  const r = await post('/api/categoria', { categoria: { name: 'Desayunos', description: 'Para empezar el día', icon: 'coffee' } }, { Cookie: cookie });
  assert.equal(r.status, 200);
  assert.match(gh.file(PATHS.cartaCategorias)!, /"id": "desayunos", "name": "Desayunos"/);
});

test('logout vence la cookie', async () => {
  const { post } = setup();
  const r = await post('/api/logout', {}, { Cookie: await cookieFor() });
  assert.equal(r.status, 204);
  assert.match(r.headers.get('Set-Cookie') ?? '', /Max-Age=0/);
});

test('sin deps.fetch usa el fetch global sin cambiarle el `this` (Cloudflare lanza "Illegal invocation")', async () => {
  const { gh, env } = setup();
  const original = globalThis.fetch;
  globalThis.fetch = function (this: unknown, input: RequestInfo | URL, init?: RequestInit) {
    if (this !== undefined && this !== globalThis) throw new TypeError('Illegal invocation');
    return gh.fetch(input, init);
  } as typeof fetch;
  try {
    const r = await handleApi(new Request(`${ORIGIN}/api/catalogo`, { headers: { Cookie: await cookieFor() } }), env, { now: () => NOW });
    assert.equal(r.status, 200);
  } finally {
    globalThis.fetch = original;
  }
});

test('GitHub sin permiso de escritura (403) → mensaje claro y registro con el motivo real, sin el token', async () => {
  const { gh, env } = setup();
  const denied: typeof fetch = async (input, init) => {
    const url = String(input instanceof Request ? input.url : input);
    if ((init?.method ?? 'GET') === 'POST' && url.endsWith('/git/blobs')) {
      return new Response(JSON.stringify({ message: 'Resource not accessible by personal access token' }), { status: 403 });
    }
    return gh.fetch(input, init);
  };
  const logs: string[] = [];
  const original = console.error;
  console.error = (...a: unknown[]) => void logs.push(a.map(String).join(' '));
  try {
    const r = await handleApi(
      new Request(`${ORIGIN}/api/producto`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: ORIGIN, Cookie: await cookieFor() },
        body: JSON.stringify({ coleccion: 'carta', producto: { id: 'cafe-negro', name: 'Café negro', category: 'bebidas', priceCOP: '2500' } }),
      }),
      env,
      { now: () => NOW, fetch: denied },
    );
    assert.equal(r.status, 502);
    assert.match(((await r.json()) as { error: string }).error, /permiso para guardar/);
    const log = logs.join('\n');
    assert.match(log, /403/);
    assert.match(log, /Resource not accessible by personal access token/);
    assert.ok(!log.includes(env.GITHUB_TOKEN + ' ') && !log.includes('Bearer'), 'el registro no debe llevar el token');
  } finally {
    console.error = original;
  }
});
