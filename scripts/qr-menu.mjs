// Genera los QR de la carta: una tarjeta por mesa (logo + número de mesa + QR) y una general.
// Uso: npm run qr  →  archivos en print/
//
// Las mesas salen de carta/mesas.txt (una por línea).
// Cada QR abre https://cantaroarte.com/menu?mesa=mesa-3 → la misma carta, con "Mesa 3" visible.
// La ruta /menu es permanente: cambiar productos o precios NUNCA obliga a reimprimir.
import fs from 'node:fs';
import QRCode from 'qrcode';
import sharp from 'sharp';

/** Mesas desde carta/mesas.txt (una por línea; "#" = comentario). Sin archivo: Mesa 1–10, Barra 1–2. */
function readTables() {
  const file = 'carta/mesas.txt';
  const fallback = [...Array.from({ length: 10 }, (_, i) => `Mesa ${i + 1}`), 'Barra 1', 'Barra 2'];
  if (!fs.existsSync(file)) return fallback;
  const names = fs.readFileSync(file, 'utf8').split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !l.startsWith('#'));
  return names.length ? names : fallback;
}

const URL_MENU = 'https://cantaroarte.com/menu';
const out = 'print';
const olive = '#2f3e0f';
const cream = '#f8eedd';
const clay = '#b5521d';

/** "Mesa 3" → "mesa-3"; "Terraza Café" → "terraza-cafe". Debe coincidir con la lectura en src/pages/menu.astro. */
export const slugify = (s) =>
  s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 24);

const esc = (s) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

// Corrección "Q" (25 %): el QR se sigue leyendo con manchas o desgaste de la mesa.
const qrOpts = { errorCorrectionLevel: 'Q', color: { dark: olive, light: '#ffffff' } };

// Logo oficial recortado en círculo (el PNG trae fondo blanco cuadrado; el logo no se modifica).
const logoSize = 250;
const circle = Buffer.from(`<svg width="${logoSize}" height="${logoSize}"><circle cx="${logoSize / 2}" cy="${logoSize / 2}" r="${logoSize / 2 - 4}" fill="#fff"/></svg>`);
const logo = await sharp('src/assets/brand/logo-circular.png')
  .resize(logoSize, logoSize)
  .composite([{ input: circle, blend: 'dest-in' }])
  .png()
  .toBuffer();

/** Tarjeta A6 vertical (105 × 148 mm a 300 ppp = 1240 × 1748 px). Sin mesa → tarjeta general "La carta". */
async function card(url, table, file) {
  const W = 1240;
  const H = 1748;
  const qrSize = 780;
  const qrTop = 650;
  const qrPng = await QRCode.toBuffer(url, { ...qrOpts, margin: 1, width: qrSize });
  const title = table ? esc(table) : 'La carta';
  const subtitle = table ? 'Escanea y mira la carta' : 'Escanea con la cámara de tu celular';
  const titleSize = title.length > 10 ? 104 : 132;

  const svg = Buffer.from(`
<svg width="${W}" height="${H}" xmlns="http://www.w3.org/2000/svg">
  <rect width="100%" height="100%" fill="${cream}"/>
  <rect x="40" y="40" width="${W - 80}" height="${H - 80}" rx="56" fill="none" stroke="${olive}" stroke-opacity="0.25" stroke-width="4"/>
  <text x="50%" y="${table ? 500 : 480}" text-anchor="middle" font-family="Georgia, 'Times New Roman', serif" font-size="${titleSize}" font-weight="700" fill="${table ? clay : olive}">${title}</text>
  <text x="50%" y="575" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-size="42" fill="${table ? olive : clay}">${subtitle}</text>
  <rect x="${(W - qrSize - 60) / 2}" y="${qrTop - 30}" width="${qrSize + 60}" height="${qrSize + 60}" rx="40" fill="#ffffff"/>
  <text x="50%" y="1575" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-size="48" font-weight="700" fill="${olive}">cantaroarte.com/menu</text>
  <text x="50%" y="1645" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-size="36" fill="${olive}" fill-opacity="0.75">Haz tu pedido en la barra o con nuestro personal</text>
</svg>`);

  await sharp(svg)
    .composite([
      { input: logo, top: 95, left: (W - logoSize) / 2 },
      { input: qrPng, top: qrTop, left: (W - qrSize) / 2 },
    ])
    .withMetadata({ density: 300 })
    .png({ compressionLevel: 9 })
    .toFile(file);
}

fs.rmSync(`${out}/mesas`, { recursive: true, force: true });
fs.mkdirSync(`${out}/mesas`, { recursive: true });

// 1) QR general (sin mesa) en vectorial y PNG, para afiches, stickers o la carta impresa.
fs.writeFileSync(`${out}/qr-carta.svg`, await QRCode.toString(URL_MENU, { ...qrOpts, margin: 2, type: 'svg' }));
await QRCode.toFile(`${out}/qr-carta.png`, URL_MENU, { ...qrOpts, margin: 2, width: 2000 });
await card(URL_MENU, null, `${out}/tarjeta-general.png`);

// 2) Una tarjeta por mesa.
const tables = readTables();
const seen = new Set();
const made = [];
for (const t of tables) {
  const slug = slugify(t);
  if (!slug || seen.has(slug)) {
    console.warn(`⚠ Mesa "${t}" repetida o sin nombre válido: se omite.`);
    continue;
  }
  seen.add(slug);
  await card(`${URL_MENU}?mesa=${slug}`, t, `${out}/mesas/${slug}.png`);
  made.push({ t, slug });
}

// 3) Hoja para imprimir: 4 tarjetas A6 por página A4 (abrir en el navegador → Imprimir, márgenes "Ninguno").
const cards = made.map((m) => `<img src="mesas/${m.slug}.png" alt="${esc(m.t)}">`).join('\n    ');
fs.writeFileSync(
  `${out}/imprimir-mesas.html`,
  `<!doctype html>
<html lang="es-CO">
<head>
  <meta charset="utf-8">
  <title>Cántaro · Tarjetas QR por mesa</title>
  <style>
    @page { size: A4 portrait; margin: 0; }
    * { box-sizing: border-box; }
    body { margin: 0; font-family: system-ui, sans-serif; background: #ccc; }
    .tip { padding: 12px 16px; background: #fffdf8; }
    .sheet { display: grid; grid-template-columns: repeat(2, 105mm); grid-auto-rows: 148mm; width: 210mm; margin: 0 auto; background: #fff; }
    img { width: 105mm; height: 148mm; display: block; outline: 0.2mm dashed #bbb; outline-offset: -0.1mm; break-inside: avoid; }
    @media print { .tip { display: none; } body { background: #fff; } }
  </style>
</head>
<body>
  <p class="tip">${made.length} tarjetas · Ctrl+P → Tamaño A4, márgenes "Ninguno", escala 100 %. Recorta por la línea punteada.</p>
  <div class="sheet">
    ${cards}
  </div>
</body>
</html>
`,
);

console.log(`✔ QR de ${URL_MENU}: tarjeta general + ${made.length} mesas en ${out}/ (imprime con ${out}/imprimir-mesas.html)`);
