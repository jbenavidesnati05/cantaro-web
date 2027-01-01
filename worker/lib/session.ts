// Sesión del panel: cookie firmada con HMAC-SHA256 (Web Crypto; funciona en el Worker y en Node).

export const SESSION_COOKIE = 'cantaro_admin';
export const SESSION_MAX_AGE_S = 2_592_000; // 30 días

const enc = new TextEncoder();

async function hmac(secret: string, data: string): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return new Uint8Array(await crypto.subtle.sign('HMAC', key, enc.encode(data)));
}

const b64url = (b: Uint8Array) => btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

function sameBytes(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i]! ^ b[i]!;
  return diff === 0;
}

/** Valor de la cookie: `v1.<vencimiento ms>.<firma>`. */
export async function createSession(secret: string, nowMs: number): Promise<string> {
  const exp = nowMs + SESSION_MAX_AGE_S * 1000;
  return `v1.${exp}.${b64url(await hmac(secret, `v1.${exp}`))}`;
}

export async function verifySession(value: string | null, secret: string, nowMs: number): Promise<boolean> {
  if (!value) return false;
  const m = /^v1\.(\d{1,16})\.([A-Za-z0-9_-]+)$/.exec(value);
  if (!m) return false;
  const exp = Number(m[1]);
  if (!(exp > nowMs)) return false;
  const expected = b64url(await hmac(secret, `v1.${exp}`));
  return sameBytes(enc.encode(expected), enc.encode(m[2]!));
}

/** Compara las huellas HMAC de ambas contraseñas, en tiempo constante. */
export async function passwordMatches(input: string, expected: string, secret: string): Promise<boolean> {
  if (!input || !expected) return false;
  const [a, b] = await Promise.all([hmac(secret, `pw:${input}`), hmac(secret, `pw:${expected}`)]);
  return sameBytes(a, b);
}
