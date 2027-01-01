// Contrato público de /carta.json: lo consume el POS (cantaro-pos → "Actualizar desde la web").
// Solo datos de venta. Nunca costos, márgenes, fotos ni campos internos. Si cambias la forma, sube `version`.

type Cat = { id: string; name: string; sortOrder: number };
type Prod = {
  id: string;
  name: string;
  description?: string | undefined;
  priceCOP: number | null;
  sortOrder: number;
  hidden: boolean;
  demo: boolean;
};

export type CartaJson = {
  version: 1;
  generado: string;
  categorias: { id: string; nombre: string; coleccion: 'carta' | 'artesanias'; orden: number }[];
  productos: {
    id: string;
    nombre: string;
    descripcion: string | null;
    /** Entero en COP; null = "Precio en barra". */
    precio: number | null;
    categoria: string;
    coleccion: 'carta' | 'artesanias';
    orden: number;
    /** false = oculto en la web (el POS lo deja inactivo, no lo borra). */
    activo: boolean;
  }[];
};

export function buildCartaJson(d: {
  generado: Date;
  categoriasCarta: Cat[];
  categoriasArtesanias: Cat[];
  productosCarta: (Prod & { categoryId: string })[];
  productosArtesanias: (Prod & { category: string })[];
}): CartaJson {
  const cats = (list: Cat[], coleccion: 'carta' | 'artesanias') =>
    [...list].sort((a, b) => a.sortOrder - b.sortOrder).map((c) => ({ id: c.id, nombre: c.name, coleccion, orden: c.sortOrder }));
  const prods = (list: (Prod & { cat: string })[], coleccion: 'carta' | 'artesanias') =>
    list
      .filter((p) => !p.demo)
      .map((p) => ({
        id: p.id,
        nombre: p.name,
        descripcion: p.description || null,
        precio: p.priceCOP,
        categoria: p.cat,
        coleccion,
        orden: p.sortOrder,
        activo: !p.hidden,
      }));
  return {
    version: 1,
    generado: d.generado.toISOString(),
    categorias: [...cats(d.categoriasCarta, 'carta'), ...cats(d.categoriasArtesanias, 'artesanias')],
    productos: [
      ...prods(d.productosCarta.map((p) => ({ ...p, cat: p.categoryId })), 'carta'),
      ...prods(d.productosArtesanias.map((p) => ({ ...p, cat: p.category })), 'artesanias'),
    ],
  };
}
