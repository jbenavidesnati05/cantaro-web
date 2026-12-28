// Genera la carta (/menu) y el catálogo de artesanías desde los mismos Excel con los que se alimenta el POS.
//
//   npm run carta
//
// Entrada (carta/pos/ NO se sube a git: trae costos y márgenes):
//   carta/pos/*.csv   → exportación de productos del POS (columnas name, category, price, description, is_active).
//                       Es la fuente recomendada: trae los precios reales tal como están en la caja.
//   carta/pos/*.xlsx  → plantillas de importación del POS (hoja 1, columnas "Nombre *", "Categoría *", "Precio venta *",
//                       "Descripción", "Activo", "Controlar inventario", "Stock").
//   Las columnas de costo nunca se leen.
//   carta/web.json    → qué categoría va a la carta y cuál a artesanías, íconos, fotos y recomendados.
// Salida (sí se sube; solo nombre, descripción, precio de venta y disponibilidad):
//   src/content/menu/categories.json, src/content/menu/products.json,
//   src/content/artesanias/products.json, src/data/craft-categories.json
//
// Reglas: precio 0 o vacío → la web muestra "Precio en barra" (nunca $0). Activo = No → no se publica.
// Inventario controlado con stock 0 → "Agotado".
import fs from 'node:fs';
import path from 'node:path';
import { readSheet } from 'read-excel-file/node';

const POS_DIR = 'carta/pos';
const config = JSON.parse(fs.readFileSync('carta/web.json', 'utf8'));

const norm = (s) => String(s ?? '').trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
export const slugify = (s) => norm(s).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const clean = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();
const yes = (v) => ['si', 'sí', 'yes', 'true', '1', 'x'].includes(norm(v));

function toPrice(v) {
  if (v === null || v === undefined || v === '') return null;
  const n = typeof v === 'number' ? v : Number(String(v).replace(/[^\d]/g, ''));
  return Number.isFinite(n) && n > 0 ? Math.round(n) : null;
}

// CSV con comillas (RFC 4180): campos entre comillas pueden traer comas y saltos de línea.
function parseCsv(text) {
  const out = [];
  let row = [], field = '', quoted = false;
  text = text.replace(/^\uFEFF/, '');
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') (field += '"'), i++;
      else if (ch === '"') quoted = false;
      else field += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ',') row.push(field), (field = '');
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(field), out.push(row), (row = []), (field = '');
    } else field += ch;
  }
  if (field || row.length) row.push(field), out.push(row);
  return out.filter((r) => r.some((v) => v.trim() !== ''));
}

// 1) Leer todas las filas de todos los archivos del POS.
const files = fs.existsSync(POS_DIR) ? fs.readdirSync(POS_DIR).filter((f) => /\.(xlsx|csv)$/i.test(f) && !f.startsWith('~$')) : [];
if (files.length === 0) {
  console.error(`No hay archivos en ${POS_DIR}/. Copia ahí la exportación de productos del POS (.csv) o las plantillas (.xlsx).`);
  process.exit(1);
}

const rows = [];
for (const f of files) {
  const file = path.join(POS_DIR, f);
  const data = f.toLowerCase().endsWith('.csv') ? parseCsv(fs.readFileSync(file, 'utf8')) : await readSheet(file, 1);
  const head = data[0].map(norm);
  const col = (...names) => head.findIndex((h) => names.some((n) => h === n || h.startsWith(n + ' ')));
  const c = {
    name: col('nombre', 'name'),
    category: col('categoria', 'category'),
    price: col('precio venta', 'precio', 'price'),
    description: col('descripcion', 'description'),
    active: col('activo', 'is_active'),
    track: col('controlar inventario'),
    stock: col('stock'),
  };
  if (c.name < 0 || c.category < 0 || c.price < 0) {
    console.error(`✖ ${f}: faltan columnas "Nombre", "Categoría" o "Precio venta" en la primera hoja.`);
    process.exit(1);
  }
  data.slice(1).forEach((r, i) => {
    const name = clean(r[c.name]);
    if (!name) return;
    rows.push({
      file: f,
      line: i + 2,
      name,
      category: clean(r[c.category]),
      price: toPrice(r[c.price]),
      description: c.description >= 0 ? clean(r[c.description]) : '',
      active: c.active < 0 || r[c.active] == null || r[c.active] === '' || yes(r[c.active]),
      soldOut: c.track >= 0 && c.stock >= 0 && yes(r[c.track]) && Number(r[c.stock]) <= 0,
    });
  });
}

// 2) Repartir por destino según carta/web.json.
const menuCats = Object.keys(config.carta);
const craftCats = Object.keys(config.artesanias);
const byNorm = (list) => Object.fromEntries(list.map((k) => [norm(k), k]));
const menuMap = byNorm(menuCats);
const craftMap = byNorm(craftCats);
const fotos = config.fotos ?? {};
const porPalabra = Object.entries(config.fotosPorPalabra ?? {}).filter(([k]) => !k.startsWith('_')).map(([k, v]) => [norm(k), v]);
const craftImage = (id, name, cat) =>
  fotos[id] ?? porPalabra.find(([k]) => norm(name).startsWith(k))?.[1] ?? config.artesanias[cat].imagen ?? undefined;
const featured = new Set(config.recomendados ?? []);
const ignored = new Set((config.ignorar ?? []).map(norm));

const warnings = [];
const usedIds = new Set();
const uniqueId = (name) => {
  let id = slugify(name);
  for (let n = 2; usedIds.has(id); n++) id = `${slugify(name)}-${n}`;
  usedIds.add(id);
  return id;
};
const order = {};
const nextOrder = (cat) => (order[cat] = (order[cat] ?? 0) + 1);

const menu = [];
const crafts = [];
let inactive = 0;
for (const r of rows) {
  if (!r.active) {
    inactive++;
    continue;
  }
  const menuCat = menuMap[norm(r.category)];
  const craftCat = craftMap[norm(r.category)];
  if (ignored.has(norm(r.category))) continue;
  if (!menuCat && !craftCat) {
    warnings.push(`${r.file} fila ${r.line}: la categoría "${r.category}" (${r.name}) no está en carta/web.json → no se publica. Agrégala en "carta" o en "artesanias".`);
    continue;
  }
  const id = uniqueId(r.name);
  // Notas internas de compra (p. ej. "Se compra por caja de 16…") no se publican.
  const description = /se compra|proveedor|costo/i.test(r.description) ? '' : r.description;

  if (menuCat) {
    menu.push({
      id,
      name: r.name,
      ...(description && { description }),
      priceCOP: r.price,
      categoryId: slugify(menuCat),
      sortOrder: nextOrder(menuCat),
      ...(fotos[id] && { image: fotos[id] }),
      ...(featured.has(id) && { featured: true }),
      ...(r.soldOut && { available: false }),
    });
  } else {
    crafts.push({
      id,
      name: r.name,
      ...(description && { description }),
      category: slugify(craftCat),
      priceCOP: r.price,
      sortOrder: nextOrder(craftCat),
      ...(craftImage(id, r.name, craftCat) && { image: craftImage(id, r.name, craftCat) }),
      ...(featured.has(id) && { featured: true }),
      ...(r.soldOut && { available: false }),
    });
  }
}

for (const id of Object.keys(fotos)) if (!id.startsWith('_') && !usedIds.has(id)) warnings.push(`carta/web.json → fotos: el producto "${id}" ya no existe en el POS.`);
for (const id of featured) if (!usedIds.has(id)) warnings.push(`carta/web.json → recomendados: el producto "${id}" ya no existe en el POS.`);

// 3) Escribir (un objeto por línea, agrupado por categoría, para revisar cambios fácil en git).
const line = (o) => '  { ' + Object.entries(o).map(([k, v]) => `${JSON.stringify(k)}: ${JSON.stringify(v)}`).join(', ') + ' }';
const writeList = (file, list, groupKey) => {
  const sorted = groupKey ? list : list;
  let out = '[\n';
  sorted.forEach((o, i) => {
    const sep = i === 0 ? '' : groupKey && sorted[i - 1][groupKey] !== o[groupKey] ? ',\n\n' : ',\n';
    out += sep + line(o);
  });
  fs.writeFileSync(file, out + '\n]\n');
};

const menuCategories = menuCats.map((name, i) => ({
  id: slugify(name),
  name,
  description: config.carta[name].descripcion,
  icon: config.carta[name].icono,
  sortOrder: i + 1,
}));
const craftCategories = craftCats.map((name, i) => ({
  id: slugify(name),
  name,
  icon: config.artesanias[name].icono,
  blurb: config.artesanias[name].descripcion,
  image: config.artesanias[name].imagen ?? null,
  sortOrder: i + 1,
}));
const catIndex = (list, key) => (o) => list.findIndex((c) => c.id === o[key]);
const bySortWithin = (list, key) => (a, b) => catIndex(list, key)(a) - catIndex(list, key)(b) || a.sortOrder - b.sortOrder;

writeList('src/content/menu/categories.json', menuCategories);
writeList('src/content/menu/products.json', menu.sort(bySortWithin(menuCategories, 'categoryId')), 'categoryId');
writeList('src/content/artesanias/products.json', crafts.sort(bySortWithin(craftCategories, 'category')), 'category');
writeList('src/data/craft-categories.json', craftCategories);

// 4) Resumen.
for (const w of warnings) console.warn('⚠', w);
const noPrice = (l) => l.filter((p) => p.priceCOP === null).length;
const noPhoto = (l) => l.filter((p) => !p.image).length;
const summary = (l, cats, key) => cats.map((c) => `${c.name} ${l.filter((p) => p[key] === c.id).length}`).join(' · ');
console.log(`✔ Carta: ${menu.length} productos (${summary(menu, menuCategories, 'categoryId')}); ${noPrice(menu)} sin precio → "Precio en barra"; ${noPhoto(menu)} sin foto.`);
console.log(`✔ Artesanías: ${crafts.length} productos (${summary(crafts, craftCategories, 'category')}); ${noPrice(crafts)} sin precio; ${noPhoto(crafts)} sin foto.`);
if (inactive) console.log(`  ${inactive} producto(s) con Activo = No no se publican.`);
console.log('  Revisa con npm run dev y publica con git add -A && git commit -m "carta: actualización" && git push');
