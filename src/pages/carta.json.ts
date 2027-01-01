// /carta.json: carta publicada para el POS. Se genera en cada build con los datos que escribe el panel /admin.
import type { APIRoute } from 'astro';
import { getCollection } from 'astro:content';
import { buildCartaJson } from '@/lib/carta-json';
import { CRAFT_CATEGORIES } from '@/lib/catalog';

export const GET: APIRoute = async () => {
  const [categorias, productos, artesanias] = await Promise.all([
    getCollection('categories'),
    getCollection('products'),
    getCollection('artesanias'),
  ]);
  const body = buildCartaJson({
    generado: new Date(),
    categoriasCarta: categorias.map((c) => c.data),
    categoriasArtesanias: CRAFT_CATEGORIES,
    productosCarta: productos.map((p) => p.data),
    productosArtesanias: artesanias.map((p) => p.data),
  });
  return new Response(JSON.stringify(body, null, 2), { headers: { 'Content-Type': 'application/json; charset=utf-8' } });
};
