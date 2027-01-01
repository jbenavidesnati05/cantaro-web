import { defineCollection } from 'astro:content';
import { z } from 'astro/zod';
import { file } from 'astro/loaders';

const variant = z.object({
  name: z.string().min(1),
  priceCOP: z.number().int().positive(),
});

const categories = defineCollection({
  loader: file('src/content/menu/categories.json'),
  schema: z.object({
    id: z.string().regex(/^[a-z0-9-]+$/, 'id en kebab-case'),
    name: z.string().min(1),
    description: z.string().optional(),
    icon: z.string().optional(),
    sortOrder: z.number().int(),
  }),
});

const products = defineCollection({
  loader: file('src/content/menu/products.json'),
  // Generado por `npm run carta` desde los Excel del POS (carta/pos/). No editar a mano.
  schema: z.object({
    id: z.string().regex(/^[a-z0-9-]+$/, 'id en kebab-case'),
    name: z.string().min(1),
    description: z.string().optional(),
    /** null = sin precio en el POS → se muestra "Precio en barra". Nunca se muestra $0. */
    priceCOP: z.number().int().positive().nullable(),
    categoryId: z.string(),
    image: z.string().nullable().optional(),
    available: z.boolean().default(true),
    featured: z.boolean().default(false),
    /** true = no se muestra en el sitio (el panel oculta en vez de borrar). */
    hidden: z.boolean().default(false),
    sortOrder: z.number().int(),
    variants: z.array(variant).optional(),
    allergens: z.array(z.string()).optional(),
    demo: z.boolean().default(false),
  }),
});

const artesanias = defineCollection({
  loader: file('src/content/artesanias/products.json'),
  schema: z.object({
    id: z.string().regex(/^[a-z0-9-]+$/, 'id en kebab-case'),
    name: z.string().min(1),
    description: z.string().optional(),
    /** id de src/data/craft-categories.json (generado por `npm run carta`). */
    category: z.string().regex(/^[a-z0-9-]+$/),
    /** null = "Pregunta el precio" (sin precio en el POS). */
    priceCOP: z.number().int().positive().nullable(),
    image: z.string().nullable().optional(),
    available: z.boolean().default(true),
    featured: z.boolean().default(false),
    hidden: z.boolean().default(false),
    sortOrder: z.number().int(),
    demo: z.boolean().default(false),
  }),
});

const talleres = defineCollection({
  loader: file('src/content/talleres/workshops.json'),
  schema: z.object({
    id: z.string().regex(/^[a-z0-9-]+$/, 'id en kebab-case'),
    title: z.string().min(1),
    description: z.string(),
    date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'fecha YYYY-MM-DD'),
    time: z.string().regex(/^\d{2}:\d{2}$/, 'hora HH:MM').nullable(),
    durationMin: z.number().int().positive().nullable(),
    priceCOP: z.number().int().positive().nullable(),
    spots: z.number().int().positive().nullable(),
    includes: z.array(z.string()).default([]),
    level: z.string().optional(),
    demo: z.boolean().default(false),
  }),
});

export const collections = { categories, products, artesanias, talleres };
