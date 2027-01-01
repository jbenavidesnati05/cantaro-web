/**
 * Acceso a artesanías y talleres (mismo patrón que lib/menu.ts):
 * la fuente de datos se cambia aquí sin tocar componentes.
 */
import { getCollection, type CollectionEntry } from 'astro:content';
import { showDemo } from './menu';
import craftCategories from '@/data/craft-categories.json';

export type Craft = CollectionEntry<'artesanias'>['data'];
export type Workshop = CollectionEntry<'talleres'>['data'];
export type CraftCategory = { id: string; name: string; icon: string; blurb: string; image: string | null; sortOrder: number };

/**
 * Categorías de artesanías (las del POS), generadas por `npm run carta` desde carta/web.json.
 * `image`: ilustración de marca opcional (recorte del banner), ruta relativa a src/assets.
 */
export const CRAFT_CATEGORIES: CraftCategory[] = [...(craftCategories as CraftCategory[])].sort((a, b) => a.sortOrder - b.sortOrder);

export async function getCrafts(): Promise<Craft[]> {
  const items = await getCollection('artesanias');
  const known = new Set(CRAFT_CATEGORIES.map((c) => c.id));
  const crafts = items.map((i) => i.data).filter((c) => !c.hidden && (showDemo || !c.demo));
  for (const c of crafts) {
    if (!known.has(c.category)) throw new Error(`Artesanía "${c.id}" apunta a la categoría inexistente "${c.category}"`);
  }
  return crafts.sort((a, b) => a.sortOrder - b.sortOrder);
}

/** Talleres futuros (desde hoy, hora de Colombia), ordenados por fecha. */
export async function getUpcomingWorkshops(): Promise<Workshop[]> {
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Bogota' }).format(new Date());
  const items = await getCollection('talleres');
  return items
    .map((i) => i.data)
    .filter((w) => (showDemo || !w.demo) && w.date >= today)
    .sort((a, b) => a.date.localeCompare(b.date));
}
