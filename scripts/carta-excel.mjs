// Carta en Excel: el dueño llena precios (y mesas) en carta/carta-cantaro.xlsx; el sitio se actualiza solo.
//
//   npm run carta:plantilla   → crea carta/carta-cantaro.xlsx con todos los productos (no sobrescribe; usa --forzar)
//   npm run carta:precios     → lee el Excel y actualiza src/content/menu/products.json
//
// Hoja "Precios": solo se editan las columnas Precio y Disponible. La columna ID no se toca.
// Hoja "Mesas": una fila por mesa; la usa `npm run qr` para generar una tarjeta con QR por mesa.
import fs from 'node:fs';
import { readSheet } from 'read-excel-file/node';
import writeXlsxFile from 'write-excel-file/node';

export const EXCEL = 'carta/carta-cantaro.xlsx';
const PRODUCTS = 'src/content/menu/products.json';
const CATEGORIES = 'src/content/menu/categories.json';
export const DEFAULT_TABLES = [...Array.from({ length: 10 }, (_, i) => `Mesa ${i + 1}`), 'Barra 1', 'Barra 2'];

const readJson = (f) => JSON.parse(fs.readFileSync(f, 'utf8'));
const norm = (s) => String(s ?? '').trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

/** "8.000", "$ 8.000", 8000 → 8000. Vacío → null. Texto sin números → NaN. */
function parsePrice(v) {
  if (v === null || v === undefined || String(v).trim() === '') return null;
  if (typeof v === 'number') return Math.round(v);
  const digits = String(v).replace(/[^\d]/g, '');
  return digits ? Number(digits) : NaN;
}

/** Lee la hoja "Mesas" (para el script del QR). Sin Excel u hoja vacía → mesas por defecto. */
export async function readTables() {
  if (!fs.existsSync(EXCEL)) return DEFAULT_TABLES;
  try {
    const rows = await readSheet(EXCEL, 'Mesas');
    const names = rows.slice(1).map((r) => String(r[0] ?? '').trim()).filter(Boolean);
    return names.length ? names : DEFAULT_TABLES;
  } catch {
    return DEFAULT_TABLES;
  }
}

async function plantilla(force) {
  if (fs.existsSync(EXCEL) && !force) {
    console.log(`Ya existe ${EXCEL}: edítalo directamente. (Para crearlo de nuevo desde cero: npm run carta:plantilla -- --forzar)`);
    return;
  }
  const products = readJson(PRODUCTS);
  const categories = readJson(CATEGORIES).sort((a, b) => a.sortOrder - b.sortOrder);
  const catName = Object.fromEntries(categories.map((c) => [c.id, c.name]));
  const catOrder = Object.fromEntries(categories.map((c, i) => [c.id, i]));
  const sorted = [...products].sort((a, b) => catOrder[a.categoryId] - catOrder[b.categoryId] || a.sortOrder - b.sortOrder);

  const head = (value, extra = {}) => ({ value, fontWeight: 'bold', color: '#F8EEDD', backgroundColor: '#2F3E0F', ...extra });
  const gray = { color: '#7A5A40', backgroundColor: '#F1E2C8' };
  const edit = { backgroundColor: '#FFFDF8', borderColor: '#B5521D', borderStyle: 'thin' };

  const precios = [
    [head('ID (no cambiar)'), head('Categoría'), head('Producto'), head('Precio de referencia'), head('PRECIO REAL', { backgroundColor: '#B5521D' }), head('Disponible (Sí/No)', { backgroundColor: '#B5521D' })],
    ...sorted.map((p) => [
      { value: p.id, ...gray },
      { value: catName[p.categoryId] ?? p.categoryId, ...gray },
      { value: p.name, ...gray, fontWeight: 'bold' },
      { value: p.priceCOP > 0 ? p.priceCOP : null, format: '"$" #,##0', ...gray },
      // Si el precio ya está confirmado se precarga; si es de referencia queda vacío para que se escriba.
      { value: p.pricePending || !(p.priceCOP > 0) ? null : p.priceCOP, type: Number, format: '"$" #,##0', ...edit },
      { value: p.available === false ? 'No' : 'Sí', ...edit },
    ]),
  ];

  const mesas = [[head('Mesa (una por fila)')], ...DEFAULT_TABLES.map((t) => [{ value: t, ...edit }])];

  const ayuda = [
    [head('Cómo actualizar la carta')],
    ['1. Hoja "Precios": escribe el precio en la columna PRECIO REAL (solo el número, por ejemplo 8000).'],
    ['2. Si un producto se acabó, escribe "No" en Disponible. Se verá como "Agotado".'],
    ['3. Deja vacío PRECIO REAL si aún no lo sabes: se sigue mostrando el de referencia con aviso.'],
    ['4. No cambies la columna ID ni el nombre de las hojas.'],
    ['5. Guarda el archivo y en la terminal ejecuta: npm run carta:precios'],
    ['6. Revisa con npm run dev y publica con git push (el QR no cambia).'],
    [''],
    ['Hoja "Mesas": escribe el nombre de cada mesa (Mesa 1, Barra 1, Terraza…). Luego: npm run qr'],
  ];

  fs.mkdirSync('carta', { recursive: true });
  await writeXlsxFile([
    { sheet: 'Precios', data: precios, columns: [{ width: 26 }, { width: 28 }, { width: 30 }, { width: 20 }, { width: 18 }, { width: 18 }], stickyRowsCount: 1 },
    { sheet: 'Mesas', data: mesas, columns: [{ width: 28 }], stickyRowsCount: 1 },
    { sheet: 'Cómo usar', data: ayuda, columns: [{ width: 100 }] },
  ]).toFile(EXCEL);
  console.log(`Plantilla creada: ${EXCEL} (${sorted.length} productos, ${DEFAULT_TABLES.length} mesas).`);
}

async function aplicar() {
  if (!fs.existsSync(EXCEL)) {
    console.error(`No existe ${EXCEL}. Créalo con: npm run carta:plantilla`);
    process.exit(1);
  }
  const rows = await readSheet(EXCEL, 'Precios');
  const header = rows[0].map(norm);
  const col = (needle) => header.findIndex((h) => h.includes(needle));
  const iId = col('id');
  const iPrice = col('precio real');
  const iAvail = col('disponible');
  if (iId < 0 || iPrice < 0) {
    console.error('La hoja "Precios" debe tener las columnas "ID" y "PRECIO REAL". Regenera la plantilla si se dañó.');
    process.exit(1);
  }

  const products = readJson(PRODUCTS);
  const byId = new Map(products.map((p) => [p.id, p]));
  const errors = [];
  const warnings = [];
  let updated = 0;
  let pending = 0;

  rows.slice(1).forEach((r, i) => {
    const line = i + 2;
    const id = String(r[iId] ?? '').trim();
    if (!id) return;
    const p = byId.get(id);
    if (!p) return warnings.push(`Fila ${line}: el ID "${id}" no existe en la carta (se ignora).`);

    const price = parsePrice(r[iPrice]);
    if (price === null) {
      pending++;
    } else if (!Number.isFinite(price) || price <= 0) {
      errors.push(`Fila ${line} (${p.name}): precio "${r[iPrice]}" no es válido.`);
    } else if (price < 500) {
      errors.push(`Fila ${line} (${p.name}): $${price} es muy bajo. ¿Querías escribir ${price * 1000}?`);
    } else {
      if (p.priceCOP !== price || p.pricePending) updated++;
      p.priceCOP = price;
      delete p.pricePending;
    }

    if (iAvail >= 0) {
      const a = norm(r[iAvail]);
      if (a === 'no') p.available = false;
      else if (a === 'si' || a === '') delete p.available; // por defecto: disponible
      else warnings.push(`Fila ${line} (${p.name}): Disponible "${r[iAvail]}" debe ser Sí o No (se deja como estaba).`);
    }
  });

  for (const w of warnings) console.warn('⚠', w);
  if (errors.length) {
    for (const e of errors) console.error('✖', e);
    console.error('\nNo se guardó nada. Corrige el Excel y vuelve a ejecutar npm run carta:precios.');
    process.exit(1);
  }

  // Mismo formato del archivo: un producto por línea, agrupados por categoría.
  const groups = [];
  for (const p of products) {
    const last = groups.at(-1);
    if (last && last[0].categoryId === p.categoryId) last.push(p);
    else groups.push([p]);
  }
  const fmt = (o) =>
    '{ ' + Object.entries(o).map(([k, v]) => `${JSON.stringify(k)}: ${JSON.stringify(v).replace(/,(?=["{\[])/g, ', ').replace(/":/g, '": ')}`).join(', ') + ' }';
  const body = groups.map((g) => g.map((p) => '  ' + fmt(p)).join(',\n')).join(',\n\n');
  fs.writeFileSync(PRODUCTS, `[\n${body}\n]\n`);

  console.log(`✔ Carta actualizada: ${updated} precio(s) nuevos o cambiados; ${pending} producto(s) siguen con precio de referencia.`);
  console.log('  Revisa con: npm run dev   ·   Publica con: git add -A && git commit -m "carta: precios" && git push');
}

// Solo actúa cuando se ejecuta directamente (qr-menu.mjs lo importa para leer las mesas).
if (process.argv[1]?.endsWith('carta-excel.mjs')) {
  const [cmd, flag] = process.argv.slice(2);
  if (cmd === 'plantilla') await plantilla(flag === '--forzar');
  else if (cmd === 'aplicar') await aplicar();
  else console.log('Uso: npm run carta:plantilla | npm run carta:precios');
}
