// GitHub simulado en memoria: imita los endpoints que usa github.ts.
// Se usa en las pruebas y en local con FAKE_GITHUB=1 (así se prueba el panel sin token y sin tocar el repo real).
// `fallback` permite leer archivos que aún no están en memoria (p. ej. desde raw.githubusercontent.com).

type Commit = { files: Map<string, Uint8Array>; message: string; parents: string[] };

const dec = new TextDecoder();
const enc = new TextEncoder();

export function fakeGitHub(seed: Record<string, string>, fallback?: (path: string) => Promise<string | null>) {
  let n = 0;
  const sha = () => `sha${(++n).toString().padStart(6, '0')}`;
  const commits = new Map<string, Commit>();
  const trees = new Map<string, Map<string, Uint8Array>>();
  const blobs = new Map<string, Uint8Array>();
  const calls: { method: string; path: string; auth: string | null }[] = [];
  const refUpdates: { sha: string; force: boolean }[] = [];
  const hooks = new Map<number, () => void>();
  let patchCount = 0;

  const first = sha();
  const seedFiles = new Map(Object.entries(seed).map(([k, v]) => [k, enc.encode(v)]));
  commits.set(first, { files: seedFiles, message: 'inicio', parents: [] });
  trees.set(`t-${first}`, seedFiles);
  let head = first;

  const treeOf = (c: string) => `t-${c}`;
  const ok = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

  function externalCommit(files: Record<string, string>) {
    const next = new Map(commits.get(head)!.files);
    for (const [k, v] of Object.entries(files)) next.set(k, enc.encode(v));
    const s = sha();
    commits.set(s, { files: next, message: 'externo', parents: [head] });
    trees.set(treeOf(s), next);
    head = s;
  }

  const fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input));
    const method = (init?.method ?? 'GET').toUpperCase();
    const headers = new Headers(init?.headers);
    const path = url.pathname.replace(/^\/repos\/[^/]+\/[^/]+/, '');
    calls.push({ method, path, auth: headers.get('Authorization') });
    const body = init?.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : {};

    if (method === 'GET' && path.startsWith('/git/ref/heads/')) return ok({ object: { sha: head } });
    if (method === 'GET' && path.startsWith('/git/commits/')) {
      const c = path.split('/').pop()!;
      return commits.has(c) ? ok({ sha: c, tree: { sha: treeOf(c) } }) : ok({ message: 'Not Found' }, 404);
    }
    if (method === 'GET' && path.startsWith('/contents/')) {
      const file = decodeURIComponent(path.slice('/contents/'.length));
      const at = url.searchParams.get('ref') ?? head;
      const bytes = commits.get(at)?.files.get(file);
      if (bytes) return new Response(dec.decode(bytes));
      const remote = fallback ? await fallback(file) : null;
      if (remote === null) return new Response('Not Found', { status: 404 });
      for (const c of commits.values()) if (!c.files.has(file)) c.files.set(file, enc.encode(remote));
      return new Response(remote);
    }
    if (method === 'POST' && path === '/git/blobs') {
      const s = sha();
      const content = String(body['content']);
      blobs.set(s, body['encoding'] === 'base64' ? Uint8Array.from(atob(content), (ch) => ch.charCodeAt(0)) : enc.encode(content));
      return ok({ sha: s }, 201);
    }
    if (method === 'POST' && path === '/git/trees') {
      const baseFiles = trees.get(String(body['base_tree']));
      if (!baseFiles) return ok({ message: 'base_tree not found' }, 422);
      const next = new Map(baseFiles);
      for (const e of body['tree'] as { path: string; sha: string }[]) next.set(e.path, blobs.get(e.sha)!);
      const s = `t-${sha()}`;
      trees.set(s, next);
      return ok({ sha: s }, 201);
    }
    if (method === 'POST' && path === '/git/commits') {
      const s = sha();
      commits.set(s, { files: trees.get(String(body['tree']))!, message: String(body['message']), parents: body['parents'] as string[] });
      trees.set(treeOf(s), commits.get(s)!.files);
      return ok({ sha: s }, 201);
    }
    if (method === 'PATCH' && path.startsWith('/git/refs/heads/')) {
      patchCount++;
      hooks.get(patchCount)?.();
      const target = String(body['sha']);
      refUpdates.push({ sha: target, force: body['force'] === true });
      if (!commits.get(target)?.parents.includes(head)) return ok({ message: 'Update is not a fast forward' }, 422);
      head = target;
      return ok({ object: { sha: head } });
    }
    return ok({ message: `no simulado: ${method} ${path}` }, 501);
  }) as typeof fetch;

  return {
    fetch: fetchImpl,
    calls,
    refUpdates,
    head: () => head,
    file: (p: string) => {
      const b = commits.get(head)!.files.get(p);
      return b ? dec.decode(b) : undefined;
    },
    bytes: (p: string) => commits.get(head)!.files.get(p),
    lastCommit: () => commits.get(head),
    externalCommit,
    /** Ejecuta `fn` justo antes de la actualización de rama número `nth` (1 = la próxima). */
    beforeNextRefUpdate: (fn: () => void, nth = 1) => hooks.set(patchCount + nth, fn),
  };
}
