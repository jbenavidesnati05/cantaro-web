// Lógica pura del catálogo (carta y artesanías) que usa la API del panel.
// Sin dependencias: se prueba con `node --test` y se ejecuta en el Worker.

export type Coleccion = 'carta' | 'artesanias';

export type Producto = {
  id: string;
  name: string;
  description?: string;
  priceCOP: number | null;
  /** En memoria siempre `category`; en el archivo de la carta se escribe `categoryId`. */
  category: string;
  image?: string | null;
  available: boolean;
  featured: boolean;
  hidden: boolean;
  sortOrder: number;
  [k: string]: unknown;
};

export type Categoria = {
  id: string;
  name: string;
  description?: string;
  icon?: string;
  sortOrder: number;
  [k: string]: unknown;
};

export class ValidationError extends Error {
  override name = 'ValidationError';
}

export const CATEGORY_ICONS = [
  'coffee', 'cup-soda', 'leaf', 'sandwich', 'cake-slice', 'glass-water', 'flame', 'sparkles',
  'gift', 'amphora', 'droplets', 'gem', 'party-popper', 'palette', 'spool', 'hand-platter',
];

const MAX_PRICE = 10_000_000;

export const slugify = (s: string): string =>
  s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

/** "3.500", "$ 7.000", 4500 → entero; vacío → null. Cero, negativos, decimales o texto → error. */
export function parsePrice(v: unknown): number | null {
  if (v === null || v === undefined) return null;
  if (typeof v === 'number') {
    if (Number.isInteger(v) && v > 0 && v <= MAX_PRICE) return v;
    throw new ValidationError('El precio debe ser un número mayor que 0 (o vacío para "Precio en barra").');
  }
  const s = String(v).trim();
  if (s === '') return null;
  if (!/^\$?\s*\d{1,3}(\.\d{3})*$|^\$?\s*\d+$/.test(s)) {
    throw new ValidationError('El precio debe ser un número mayor que 0 (o vacío para "Precio en barra").');
  }
  return parsePrice(Number(s.replace(/[^\d]/g, '')));
}

function text(v: unknown, campo: string, min: number, max: number): string {
  const s = typeof v === 'string' ? v.replace(/\s+/g, ' ').trim() : '';
  if (s.length < min) throw new ValidationError(`Escribe ${campo}.`);
  if (s.length > max) throw new ValidationError(`${campo[0]!.toUpperCase()}${campo.slice(1)} es muy largo (máximo ${max} caracteres).`);
  return s;
}

const asObject = (v: unknown): Record<string, unknown> => {
  if (!v || typeof v !== 'object' || Array.isArray(v)) throw new ValidationError('Datos incompletos.');
  return v as Record<string, unknown>;
};

function uniqueId(name: string, taken: Set<string>): string {
  const root = slugify(name) || 'producto';
  let id = root;
  for (let n = 2; taken.has(id); n++) id = `${root}-${n}`;
  return id;
}

const catKey = (c: Coleccion) => (c === 'carta' ? 'categoryId' : 'category');

/** Lee el JSON del archivo y normaliza a Producto (categoría siempre en `category`). */
export function parseProducts(coleccion: Coleccion, json: string): Producto[] {
  const raw = JSON.parse(json) as Record<string, unknown>[];
  return raw.map((r) => {
    const { [catKey(coleccion)]: category, ...rest } = r;
    return {
      ...rest,
      category: String(category),
      available: r['available'] !== false,
      featured: r['featured'] === true,
      hidden: r['hidden'] === true,
    } as Producto;
  });
}

/** Producto → objeto del archivo, con el orden de campos y los valores por defecto omitidos. */
export function toFileShape(coleccion: Coleccion, p: Producto): Record<string, unknown> {
  const { id, name, description, priceCOP, category, sortOrder, image, featured, available, hidden, ...extra } = p;
  const out: Record<string, unknown> = { id, name };
  if (description) out['description'] = description;
  if (coleccion === 'carta') {
    out['priceCOP'] = priceCOP;
    out['categoryId'] = category;
  } else {
    out['category'] = category;
    out['priceCOP'] = priceCOP;
  }
  out['sortOrder'] = sortOrder;
  if (image !== undefined) out['image'] = image;
  if (featured) out['featured'] = true;
  if (!available) out['available'] = false;
  if (hidden) out['hidden'] = true;
  return { ...out, ...extra };
}

/** Un objeto por línea; línea en blanco cuando cambia el grupo (mismo formato que usaba `npm run carta`). */
export function formatList(items: Record<string, unknown>[], groupKey?: string): string {
  const line = (o: Record<string, unknown>) =>
    '  { ' + Object.entries(o).map(([k, v]) => `${JSON.stringify(k)}: ${JSON.stringify(v)}`).join(', ') + ' }';
  let out = '[\n';
  items.forEach((o, i) => {
    const prev = items[i - 1];
    const sep = i === 0 ? '' : groupKey && prev && prev[groupKey] !== o[groupKey] ? ',\n\n' : ',\n';
    out += sep + line(o);
  });
  return out + '\n]\n';
}

const endOf = (list: Producto[], category: string) =>
  list.filter((p) => p.category === category).reduce((m, p) => Math.max(m, p.sortOrder), 0) + 1;

/**
 * Crea (sin id) o edita (con id) un producto. `opts.image`: string = nueva foto, null = quitarla, undefined = dejarla.
 * Solo toma del input los campos que maneja el panel; los demás campos del original se conservan.
 */
export function saveProduct(
  list: Producto[],
  cats: Categoria[],
  input: unknown,
  opts: { image?: string | null },
): { list: Producto[]; producto: Producto; accion: 'crear' | 'editar' } {
  const d = asObject(input);
  const name = text(d['name'], 'el nombre', 1, 80);
  const description = text(d['description'] ?? '', 'la descripción', 0, 300);
  const priceCOP = parsePrice(d['priceCOP']);
  const category = String(d['category'] ?? '');
  if (!cats.some((c) => c.id === category)) throw new ValidationError('Elige una categoría válida.');
  const flags = {
    available: d['available'] !== false,
    featured: d['featured'] === true,
    hidden: d['hidden'] === true,
  };

  const id = typeof d['id'] === 'string' && d['id'] ? d['id'] : null;
  if (id) {
    const original = list.find((p) => p.id === id);
    if (!original) throw new ValidationError('Ese producto ya no existe. Recarga el panel.');
    const { description: _omit, ...rest } = original;
    const producto: Producto = {
      ...rest,
      ...(description && { description }),
      name,
      priceCOP,
      category,
      ...flags,
      sortOrder: category === original.category ? original.sortOrder : endOf(list, category),
      ...(opts.image !== undefined && { image: opts.image }),
    };
    return { list: list.map((p) => (p.id === id ? producto : p)), producto, accion: 'editar' };
  }

  const producto: Producto = {
    id: uniqueId(name, new Set(list.map((p) => p.id))),
    name,
    ...(description && { description }),
    priceCOP,
    category,
    ...flags,
    sortOrder: endOf(list, category),
    ...(opts.image !== undefined && { image: opts.image }),
  };
  return { list: [...list, producto], producto, accion: 'crear' };
}

/** Intercambia el orden con el vecino de la misma categoría. En el borde no cambia nada. */
export function moveProduct(list: Producto[], id: string, direccion: 'arriba' | 'abajo'): Producto[] {
  const p = list.find((x) => x.id === id);
  if (!p) throw new ValidationError('Ese producto ya no existe. Recarga el panel.');
  const same = list.filter((x) => x.category === p.category).sort((a, b) => a.sortOrder - b.sortOrder);
  const i = same.indexOf(p);
  const other = same[direccion === 'arriba' ? i - 1 : i + 1];
  if (!other) return list;
  return list.map((x) =>
    x.id === p.id ? { ...x, sortOrder: other.sortOrder } : x.id === other.id ? { ...x, sortOrder: p.sortOrder } : x,
  );
}

/** Crea (sin id) o edita (con id) una categoría de la carta. */
export function saveCategory(
  cats: Categoria[],
  input: unknown,
): { cats: Categoria[]; categoria: Categoria; accion: 'crear' | 'editar' } {
  const d = asObject(input);
  const name = text(d['name'], 'el nombre', 1, 40);
  const description = text(d['description'] ?? '', 'la descripción', 0, 160);
  const icon = d['icon'] === undefined || d['icon'] === '' ? undefined : String(d['icon']);
  if (icon !== undefined && !CATEGORY_ICONS.includes(icon)) throw new ValidationError('Elige un ícono de la lista.');

  const id = typeof d['id'] === 'string' && d['id'] ? d['id'] : null;
  if (id) {
    const original = cats.find((c) => c.id === id);
    if (!original) throw new ValidationError('Esa categoría ya no existe. Recarga el panel.');
    const { description: _omit, ...rest } = original;
    const categoria: Categoria = { ...rest, name, ...(description && { description }), ...(icon && { icon }) };
    return { cats: cats.map((c) => (c.id === id ? categoria : c)), categoria, accion: 'editar' };
  }
  const categoria: Categoria = {
    id: uniqueId(name, new Set(cats.map((c) => c.id))),
    name,
    ...(description && { description }),
    icon: icon ?? 'coffee',
    sortOrder: cats.reduce((m, c) => Math.max(m, c.sortOrder), 0) + 1,
  };
  return { cats: [...cats, categoria], categoria, accion: 'crear' };
}
