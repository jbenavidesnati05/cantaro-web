/**
 * Único punto de acceso a los datos del menú.
 * Para cambiar la fuente (Google Sheets, API, panel) se modifica solo este archivo.
 */
import { getCollection, type CollectionEntry } from 'astro:content';

export type Category = CollectionEntry<'categories'>['data'];
export type Product = CollectionEntry<'products'>['data'];
export type MenuSection = Category & { products: Product[] };

/** Los productos demo se ven en desarrollo; en build solo si PUBLIC_SHOW_DEMO=true. */
export const showDemo = !import.meta.env.PROD || import.meta.env.PUBLIC_SHOW_DEMO === 'true';

const bySort = <T extends { sortOrder: number }>(a: T, b: T) => a.sortOrder - b.sortOrder;

export async function getMenu(): Promise<MenuSection[]> {
  const [categories, products] = await Promise.all([
    getCollection('categories'),
    getCollection('products'),
  ]);

  const visible = products.map((p) => p.data).filter((p) => !p.hidden && (showDemo || !p.demo));
  const categoryIds = new Set(categories.map((c) => c.data.id));
  for (const p of visible) {
    if (!categoryIds.has(p.categoryId)) {
      throw new Error(`Producto "${p.id}" apunta a la categoría inexistente "${p.categoryId}"`);
    }
  }

  return categories
    .map((c) => c.data)
    .sort(bySort)
    .map((c) => ({
      ...c,
      products: visible.filter((p) => p.categoryId === c.id).sort(bySort),
    }))
    // Una categoría sin productos visibles no aparece (ni en la barra ni en la carta).
    .filter((s) => s.products.length > 0);
}

export async function getFeatured(limit = 4): Promise<Product[]> {
  const menu = await getMenu();
  return menu
    .flatMap((s) => s.products)
    .filter((p) => p.featured && p.available)
    .slice(0, limit);
}

/**
 * Precio a mostrar: el base, o el menor de las variantes ("desde").
 * null = el POS no tiene precio → la interfaz muestra "Precio en barra" (nunca $0).
 */
export function displayPrice(p: Product): { value: number; from: boolean } | null {
  if (p.priceCOP !== null) return { value: p.priceCOP, from: false };
  const variantPrices = p.variants?.map((v) => v.priceCOP) ?? [];
  if (variantPrices.length > 0) return { value: Math.min(...variantPrices), from: true };
  return null;
}

/** Texto cuando un producto no tiene precio publicado. */
export const NO_PRICE_LABEL = 'Precio en barra';
