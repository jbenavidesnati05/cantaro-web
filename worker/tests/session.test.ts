import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSession, passwordMatches, verifySession } from '../lib/session.ts';

const S = 'secreto-de-prueba';
const NOW = Date.UTC(2027, 0, 1);
const DAY = 86_400_000;

test('una sesión recién creada es válida', async () => {
  const c = await createSession(S, NOW);
  assert.match(c, /^v1\.\d+\.[A-Za-z0-9_-]+$/);
  assert.equal(await verifySession(c, S, NOW + DAY), true);
});

test('otra clave, firma alterada, vencida o vacía no es válida', async () => {
  const c = await createSession(S, NOW);
  assert.equal(await verifySession(c, 'otra-clave', NOW), false);
  assert.equal(await verifySession(c.slice(0, -2) + (c.endsWith('AA') ? 'BB' : 'AA'), S, NOW), false);
  const [v, exp, sig] = c.split('.');
  assert.equal(await verifySession(`${v}.${Number(exp) + DAY}.${sig}`, S, NOW), false);
  assert.equal(await verifySession(c, S, NOW + 31 * DAY), false);
  assert.equal(await verifySession(null, S, NOW), false);
  assert.equal(await verifySession('basura', S, NOW), false);
});

test('passwordMatches compara la contraseña', async () => {
  assert.equal(await passwordMatches('Clave2026*', 'Clave2026*', S), true);
  assert.equal(await passwordMatches('clave2026*', 'Clave2026*', S), false);
  assert.equal(await passwordMatches('', 'Clave2026*', S), false);
});
