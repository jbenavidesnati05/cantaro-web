import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ConflictError, commitFiles, readFiles, type GitHubConfig } from '../lib/github.ts';
import { fakeGitHub } from '../lib/fake-github.ts';

const cfgFor = (gh: ReturnType<typeof fakeGitHub>): GitHubConfig => ({
  token: 't0k3n',
  repo: 'dueno/repo',
  branch: 'main',
  fetch: gh.fetch,
});

test('readFiles devuelve el head y el contenido de cada archivo', async () => {
  const gh = fakeGitHub({ 'a.json': '[1]', 'b.json': '[2]' });
  const r = await readFiles(cfgFor(gh), ['a.json', 'b.json']);
  assert.equal(r.head, gh.head());
  assert.deepEqual(r.files, { 'a.json': '[1]', 'b.json': '[2]' });
  assert.ok(gh.calls.every((c) => c.auth === 'Bearer t0k3n'));
});

test('commitFiles sube JSON y foto en un solo commit sin forzar', async () => {
  const gh = fakeGitHub({ 'a.json': '[1]' });
  const antes = gh.head();
  const foto = new Uint8Array([0xff, 0xd8, 0xff, 0x00]);
  const r = await commitFiles(
    cfgFor(gh),
    (files) => ({ message: 'carta(panel): editar A', files: [{ path: 'a.json', content: files['a.json'] + '!' }, { path: 'f.jpg', content: foto }] }),
    ['a.json'],
  );
  assert.equal(r.commit, gh.head());
  assert.notEqual(gh.head(), antes);
  assert.equal(gh.file('a.json'), '[1]!');
  assert.deepEqual(gh.bytes('f.jpg'), foto);
  assert.equal(gh.lastCommit()?.message, 'carta(panel): editar A');
  assert.deepEqual(gh.lastCommit()?.parents, [antes]);
  assert.equal(gh.refUpdates.at(-1)?.force, false);
});

test('si otra persona guardó entre tanto, reintenta sobre la versión nueva', async () => {
  const gh = fakeGitHub({ 'a.json': 'v1' });
  gh.beforeNextRefUpdate(() => gh.externalCommit({ 'a.json': 'v2' }));
  const vistos: string[] = [];
  await commitFiles(
    cfgFor(gh),
    (files) => {
      vistos.push(files['a.json']!);
      return { message: 'm', files: [{ path: 'a.json', content: files['a.json'] + '+yo' }] };
    },
    ['a.json'],
  );
  assert.deepEqual(vistos, ['v1', 'v2']);
  assert.equal(gh.file('a.json'), 'v2+yo');
});

test('dos choques seguidos lanzan ConflictError', async () => {
  const gh = fakeGitHub({ 'a.json': 'v1' });
  gh.beforeNextRefUpdate(() => gh.externalCommit({ 'a.json': 'v2' }));
  gh.beforeNextRefUpdate(() => gh.externalCommit({ 'a.json': 'v3' }), 2);
  await assert.rejects(
    commitFiles(cfgFor(gh), (f) => ({ message: 'm', files: [{ path: 'a.json', content: f['a.json']! }] }), ['a.json']),
    ConflictError,
  );
});
