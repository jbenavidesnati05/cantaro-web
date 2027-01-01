import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildCartaJson } from '../../src/lib/carta-json.ts';

const input = {
  generado: new Date(Date.UTC(2027, 0, 1, 17, 0, 0)),
  categoriasCarta: [
    { id: 'comida', name: 'Comida', sortOrder: 2, description: 'x', icon: 'utensils' },
    { id: 'bebidas', name: 'Bebidas', sortOrder: 1 },
  ],
  categoriasArtesanias: [{ id: 'materas-3d', name: 'Materas 3D', sortOrder: 2, blurb: 'y', image: null, icon: 'sprout' }],
  productosCarta: [
    { id: 'agua-de-panela', name: 'Agua de Panela', description: 'En leche.', priceCOP: 3000, categoryId: 'bebidas', sortOrder: 1, available: true, featured: false, hidden: false, demo: false, image: 'menu/a.jpg' },
    { id: 'torta', name: 'Postre o torta', priceCOP: null, categoryId: 'comida', sortOrder: 1, available: false, featured: true, hidden: false, demo: false },
    { id: 'oculto', name: 'Oculto', priceCOP: 5000, categoryId: 'comida', sortOrder: 2, available: true, featured: false, hidden: true, demo: false },
    { id: 'ejemplo', name: 'Ejemplo', priceCOP: 1000, categoryId: 'comida', sortOrder: 3, available: true, featured: false, hidden: false, demo: true },
  ],
  productosArtesanias: [
    { id: 'matera-gato', name: 'Matera gato', priceCOP: 25000, category: 'materas-3d', sortOrder: 1, available: true, featured: false, hidden: false, demo: false },
  ],
};

test('carta.json: versión, fecha y categorías de las dos colecciones ordenadas', () => {
  const j = buildCartaJson(input);
  assert.equal(j.version, 1);
  assert.equal(j.generado, '2027-01-01T17:00:00.000Z');
  assert.deepEqual(j.categorias, [
    { id: 'bebidas', nombre: 'Bebidas', coleccion: 'carta', orden: 1 },
    { id: 'comida', nombre: 'Comida', coleccion: 'carta', orden: 2 },
    { id: 'materas-3d', nombre: 'Materas 3D', coleccion: 'artesanias', orden: 2 },
  ]);
});

test('carta.json: productos con el contrato del POS; oculto → activo false; demo no se publica', () => {
  const j = buildCartaJson(input);
  assert.deepEqual(j.productos, [
    { id: 'agua-de-panela', nombre: 'Agua de Panela', descripcion: 'En leche.', precio: 3000, categoria: 'bebidas', coleccion: 'carta', orden: 1, activo: true },
    { id: 'torta', nombre: 'Postre o torta', descripcion: null, precio: null, categoria: 'comida', coleccion: 'carta', orden: 1, activo: true },
    { id: 'oculto', nombre: 'Oculto', descripcion: null, precio: 5000, categoria: 'comida', coleccion: 'carta', orden: 2, activo: false },
    { id: 'matera-gato', nombre: 'Matera gato', descripcion: null, precio: 25000, categoria: 'materas-3d', coleccion: 'artesanias', orden: 1, activo: true },
  ]);
});

test('carta.json: nunca lleva costos, fotos ni campos internos', () => {
  const texto = JSON.stringify(buildCartaJson(input));
  for (const campo of ['cost', 'costo', 'margen', 'image', 'demo', 'featured', 'hidden']) assert.ok(!texto.includes(`"${campo}"`), campo);
});
