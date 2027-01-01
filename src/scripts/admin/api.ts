// Cliente de la API del panel (/api/*). La sesión viaja en una cookie HttpOnly.

export type Coleccion = 'carta' | 'artesanias';

export type Producto = {
  id: string;
  name: string;
  description?: string;
  priceCOP: number | null;
  category: string;
  image?: string | null;
  available: boolean;
  featured: boolean;
  hidden: boolean;
  sortOrder: number;
};

export type Categoria = { id: string; name: string; description?: string; icon?: string; sortOrder: number };

export type Catalogo = {
  carta: { categorias: Categoria[]; productos: Producto[] };
  artesanias: { categorias: Categoria[]; productos: Producto[] };
  iconos: string[];
  fotosBase: string;
};

/** Error con el mensaje para mostrar; `status` 0 = sin conexión. */
export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

async function call<T>(method: 'GET' | 'POST', path: string, body?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(path, {
      method,
      credentials: 'same-origin',
      headers: body === undefined ? {} : { 'Content-Type': 'application/json' },
      ...(body !== undefined && { body: JSON.stringify(body) }),
    });
  } catch {
    throw new ApiError(0, 'No se pudo guardar. Revisa tu conexión e intenta de nuevo.');
  }
  if (res.status === 204) return undefined as T;
  const data = (await res.json().catch(() => ({}))) as { error?: string };
  if (!res.ok) throw new ApiError(res.status, data.error ?? 'Algo salió mal. Intenta de nuevo.');
  return data as T;
}

export const api = {
  login: (password: string) => call<void>('POST', '/api/login', { password }),
  logout: () => call<void>('POST', '/api/logout', {}),
  sesion: () => call<{ ok: true }>('GET', '/api/sesion'),
  catalogo: () => call<Catalogo>('GET', '/api/catalogo'),
  guardarProducto: (p: { coleccion: Coleccion; producto: Record<string, unknown>; foto?: string; quitarFoto?: boolean }) =>
    call<{ ok: true; producto: Producto }>('POST', '/api/producto', p),
  mover: (coleccion: Coleccion, id: string, direccion: 'arriba' | 'abajo') =>
    call<{ ok: true }>('POST', '/api/mover', { coleccion, id, direccion }),
  guardarCategoria: (categoria: Record<string, unknown>) => call<{ ok: true; categoria: Categoria }>('POST', '/api/categoria', { categoria }),
};
