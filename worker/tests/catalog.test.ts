import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  ValidationError,
  formatList,
  moveProduct,
  parsePrice,
  parseProducts,
  saveCategory,
  saveProduct,
  slugify,
  toFileShape,
  type Categoria,
  type Producto,
} from '../lib/catalog.ts';

const cats: Categoria[] = [
  { id: 'bebidas', name: 'Bebidas', sortOrder: 1 },
  { id: 'comida', name: 'Comida', sortOrder: 2 },
];

const base = (o: Partial<Producto> & { id: string }): Producto => ({
  name: o.id,
  priceCOP: 1000,
  category: 'bebidas',
  available: true,
  featured: false,
  hidden: false,
  sortOrder: 1,
  ...o,
});

const lista: Producto[] = [
  base({ id: 'cafe-negro', name: 'Café negro', sortOrder: 1 }),
  base({ id: 'chocolate', name: 'Chocolate', sortOrder: 2, demo: true, variants: [{ name: 'Grande', priceCOP: 5000 }] }),
  base({ id: 'empanada', name: 'Empanada', category: 'comida', sortOrder: 6 }),
];

test('parsePrice acepta puntos de miles y vacío', () => {
  assert.equal(parsePrice('3.500'), 3500);
  assert.equal(parsePrice('$ 7.000'), 7000);
  assert.equal(parsePrice(4500), 4500);
  assert.equal(parsePrice(''), null);
  assert.equal(parsePrice(null), null);
  assert.equal(parsePrice(undefined), null);
});

test('parsePrice rechaza cero, negativos y texto', () => {
  for (const v of ['0', '-5', 'abc', 0, -1, 1.5, '20000000']) {
    assert.throws(() => parsePrice(v), ValidationError, `debería rechazar ${String(v)}`);
  }
});

test('slugify quita tildes y espacios', () => {
  assert.equal(slugify('Café espumoso'), 'cafe-espumoso');
  assert.equal(slugify('  Niña orando #2 '), 'nina-orando-2');
});

test('crear un producto con nombre repetido genera id único sin pisar el existente', () => {
  const r = saveProduct(lista, cats, { name: 'Café negro', priceCOP: '2.500', category: 'bebidas' }, {});
  assert.equal(r.accion, 'crear');
  assert.equal(r.producto.id, 'cafe-negro-2');
  assert.equal(r.list.length, lista.length + 1);
  assert.equal(r.list.find((p) => p.id === 'cafe-negro')?.priceCOP, 1000);
  assert.equal(r.producto.priceCOP, 2500);
});

test('crear va al final de su categoría', () => {
  const r = saveProduct(lista, cats, { name: 'Sanduche', priceCOP: '', category: 'comida' }, {});
  assert.equal(r.producto.sortOrder, 7);
  assert.equal(r.producto.priceCOP, null);
  assert.equal(r.producto.available, true);
  assert.equal(r.producto.hidden, false);
});

test('editar cambiando de categoría lo deja al final de la nueva', () => {
  const r = saveProduct(lista, cats, { id: 'cafe-negro', name: 'Café negro', priceCOP: 2000, category: 'comida' }, {});
  assert.equal(r.accion, 'editar');
  assert.equal(r.producto.category, 'comida');
  assert.equal(r.producto.sortOrder, 7);
});

test('editar conserva campos que el panel no maneja y descarta campos ajenos', () => {
  const r = saveProduct(
    lista,
    cats,
    { id: 'chocolate', name: 'Chocolate caliente', priceCOP: 4000, category: 'bebidas', cost: 100, featured: true },
    {},
  );
  assert.equal(r.producto.name, 'Chocolate caliente');
  assert.equal(r.producto.demo, true);
  assert.deepEqual(r.producto.variants, [{ name: 'Grande', priceCOP: 5000 }]);
  assert.equal(r.producto.featured, true);
  assert.equal(r.producto.sortOrder, 2);
  assert.equal('cost' in r.producto, false);
});

test('la foto se pone, se conserva o se quita', () => {
  const puesta = saveProduct(lista, cats, { id: 'cafe-negro', name: 'Café negro', priceCOP: 2000, category: 'bebidas' }, { image: 'menu/x.jpg' });
  assert.equal(puesta.producto.image, 'menu/x.jpg');
  const conservada = saveProduct(puesta.list, cats, { id: 'cafe-negro', name: 'Café negro', priceCOP: 2000, category: 'bebidas' }, {});
  assert.equal(conservada.producto.image, 'menu/x.jpg');
  const quitada = saveProduct(conservada.list, cats, { id: 'cafe-negro', name: 'Café negro', priceCOP: 2000, category: 'bebidas' }, { image: null });
  assert.equal(quitada.producto.image, null);
});

test('datos inválidos lanzan ValidationError', () => {
  assert.throws(() => saveProduct(lista, cats, { name: '   ', priceCOP: 1000, category: 'bebidas' }, {}), ValidationError);
  assert.throws(() => saveProduct(lista, cats, { name: 'X', priceCOP: 1000, category: 'no-existe' }, {}), ValidationError);
  assert.throws(() => saveProduct(lista, cats, { name: 'X'.repeat(81), priceCOP: 1000, category: 'bebidas' }, {}), ValidationError);
  assert.throws(() => saveProduct(lista, cats, { id: 'fantasma', name: 'X', priceCOP: 1000, category: 'bebidas' }, {}), ValidationError);
  assert.throws(() => saveProduct(lista, cats, null, {}), ValidationError);
});

test('moveProduct intercambia con el vecino de la misma categoría', () => {
  const arriba = moveProduct(lista, 'chocolate', 'arriba');
  assert.equal(arriba.find((p) => p.id === 'chocolate')?.sortOrder, 1);
  assert.equal(arriba.find((p) => p.id === 'cafe-negro')?.sortOrder, 2);
  const borde = moveProduct(lista, 'cafe-negro', 'arriba');
  assert.deepEqual(borde, lista);
  const otraCat = moveProduct(lista, 'chocolate', 'abajo');
  assert.deepEqual(otraCat, lista);
});

test('saveCategory crea con id único e ícono permitido, y edita', () => {
  const nueva = saveCategory(cats, { name: 'Bebidas', description: 'Frías', icon: 'cup-soda' });
  assert.equal(nueva.accion, 'crear');
  assert.equal(nueva.categoria.id, 'bebidas-2');
  assert.equal(nueva.categoria.sortOrder, 3);
  const editada = saveCategory(cats, { id: 'comida', name: 'Lonchera', icon: 'sandwich' });
  assert.equal(editada.categoria.name, 'Lonchera');
  assert.equal(editada.categoria.sortOrder, 2);
  assert.throws(() => saveCategory(cats, { name: 'X', icon: 'calavera' }), ValidationError);
  assert.throws(() => saveCategory(cats, { name: '' }), ValidationError);
});

test('formatList escribe un objeto por línea con línea en blanco entre grupos', () => {
  const out = formatList(
    [
      { id: 'a', g: 'x' },
      { id: 'b', g: 'x' },
      { id: 'c', g: 'y' },
    ],
    'g',
  );
  assert.equal(out, '[\n  { "id": "a", "g": "x" },\n  { "id": "b", "g": "x" },\n\n  { "id": "c", "g": "y" }\n]\n');
});

for (const [coleccion, archivo, grupo] of [
  ['carta', 'src/content/menu/products.json', 'categoryId'],
  ['artesanias', 'src/content/artesanias/products.json', 'category'],
] as const) {
  test(`ida y vuelta sin cambios: ${archivo}`, () => {
    const original = fs.readFileSync(archivo, 'utf8').replace(/\r\n/g, '\n');
    const vuelta = formatList(parseProducts(coleccion, original).map((p) => toFileShape(coleccion, p)), grupo);
    assert.equal(vuelta, original);
  });
}
