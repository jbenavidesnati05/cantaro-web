// Cliente mínimo de la API de GitHub: leer archivos de una rama y hacer un commit con varios archivos.

export type GitHubConfig = { token: string; repo: string; branch: string; fetch: typeof fetch };

export class ConflictError extends Error {
  override name = 'ConflictError';
}

export class GitHubError extends Error {
  override name = 'GitHubError';
  /** Código HTTP que respondió GitHub (401/403 = token sin permiso o vencido). */
  readonly status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

/** Arma el error con el código y el motivo que da GitHub (nunca incluye el token). */
async function githubError(res: Response, what: string): Promise<GitHubError> {
  let reason = '';
  try {
    reason = String(((await res.json()) as { message?: unknown }).message ?? '');
  } catch {
    // cuerpo vacío o no JSON
  }
  return new GitHubError(`GitHub respondió ${res.status} al ${what}${reason ? `: ${reason}` : ''}`, res.status);
}

type FileChange = { path: string; content: string | Uint8Array };

async function gh(cfg: GitHubConfig, method: string, path: string, body?: unknown, accept = 'application/vnd.github+json') {
  const res = await cfg.fetch(`https://api.github.com/repos/${cfg.repo}${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${cfg.token}`,
      Accept: accept,
      'User-Agent': 'cantaro-panel',
      'X-GitHub-Api-Version': '2022-11-28',
      ...(body !== undefined && { 'Content-Type': 'application/json' }),
    },
    ...(body !== undefined && { body: JSON.stringify(body) }),
  });
  return res;
}

async function json<T>(res: Response, what: string): Promise<T> {
  if (!res.ok) throw await githubError(res, what);
  return (await res.json()) as T;
}

const toBase64 = (b: Uint8Array) => {
  let s = '';
  for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000));
  return btoa(s);
};

async function headSha(cfg: GitHubConfig): Promise<string> {
  const r = await json<{ object: { sha: string } }>(await gh(cfg, 'GET', `/git/ref/heads/${cfg.branch}`), 'leer la rama');
  return r.object.sha;
}

async function readAt(cfg: GitHubConfig, sha: string, paths: string[]): Promise<Record<string, string>> {
  const entries = await Promise.all(
    paths.map(async (p) => {
      const res = await gh(cfg, 'GET', `/contents/${p.split('/').map(encodeURIComponent).join('/')}?ref=${sha}`, undefined, 'application/vnd.github.raw');
      if (!res.ok) throw await githubError(res, `leer ${p}`);
      return [p, await res.text()] as const;
    }),
  );
  return Object.fromEntries(entries);
}

export async function readFiles(cfg: GitHubConfig, paths: string[]): Promise<{ head: string; files: Record<string, string> }> {
  const head = await headSha(cfg);
  return { head, files: await readAt(cfg, head, paths) };
}

/**
 * Lee `readPaths` en el último commit de la rama, arma los cambios con `build` y los sube en un solo commit.
 * Si la rama avanzó mientras tanto (GitHub responde 422), repite una vez sobre la versión nueva.
 */
export async function commitFiles(
  cfg: GitHubConfig,
  build: (files: Record<string, string>) => { files: FileChange[]; message: string },
  readPaths: string[],
): Promise<{ commit: string }> {
  for (let attempt = 0; attempt < 2; attempt++) {
    const head = await headSha(cfg);
    const files = await readAt(cfg, head, readPaths);
    const change = build(files);
    const commit = await json<{ tree: { sha: string } }>(await gh(cfg, 'GET', `/git/commits/${head}`), 'leer el commit');
    const blobs = await Promise.all(
      change.files.map(async (f) => {
        const body =
          typeof f.content === 'string' ? { content: f.content, encoding: 'utf-8' } : { content: toBase64(f.content), encoding: 'base64' };
        const b = await json<{ sha: string }>(await gh(cfg, 'POST', '/git/blobs', body), `subir ${f.path}`);
        return { path: f.path, mode: '100644', type: 'blob', sha: b.sha };
      }),
    );
    const tree = await json<{ sha: string }>(await gh(cfg, 'POST', '/git/trees', { base_tree: commit.tree.sha, tree: blobs }), 'armar el árbol');
    const created = await json<{ sha: string }>(
      await gh(cfg, 'POST', '/git/commits', { message: change.message, tree: tree.sha, parents: [head] }),
      'crear el commit',
    );
    const res = await gh(cfg, 'PATCH', `/git/refs/heads/${cfg.branch}`, { sha: created.sha, force: false });
    if (res.ok) return { commit: created.sha };
    if (res.status !== 422) throw await githubError(res, 'actualizar la rama');
  }
  throw new ConflictError('Alguien guardó al mismo tiempo; vuelve a intentar.');
}
