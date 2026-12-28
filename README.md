# Cántaro arte & diseño — cantaroarte.com

Sitio web y carta digital (QR) de **Cántaro**: café, artesanías y talleres en Sibundoy, Putumayo.
Hecho con Astro + Tailwind CSS v4, sitio estático publicado en Cloudflare Pages.

| Página | Ruta |
|---|---|
| Inicio | `/` |
| **Carta del QR** (no cambiar nunca esta ruta) | `/menu` |
| Artesanías | `/artesanias` |
| Talleres | `/talleres` |
| Contacto | `/contacto` |

## Trabajar en local

Requisitos: Node.js 22.23 o superior.

```bash
npm install
npm run dev        # abre http://localhost:4321
npm run build      # revisa tipos y genera dist/
npm run preview    # sirve dist/ para probar el build
```

## Editar el contenido

Todo el contenido está en archivos de datos; no hace falta tocar los componentes.
Si un archivo tiene un error (falta un campo, precio con letras…), `npm run build` falla y avisa dónde.

### Carta y artesanías: salen del POS

La web usa **la lista de productos del POS**. Un solo lugar para productos y precios:

1. En el POS, exporta los productos (`products-export.csv`) y reemplaza el archivo en `carta/pos/`.
   También acepta las plantillas de importación `.xlsx`; usa una sola fuente para no duplicar productos.
2. Ejecuta `npm run carta`. Genera la carta (`/menu`) y el catálogo (`/artesanias`) y muestra un resumen.
3. Revisa con `npm run dev` y publica con `git add -A && git commit -m "carta: actualización" && git push`. El QR no cambia.

Reglas:
- **Precio** vacío o `0` → la web muestra "Precio en barra" (nunca $0). Con precio → se publica tal cual.
- **Activo = No** (`is_active = no`) → no se publica. Categorías en `ignorar` (p. ej. Bolsas) → no se publican. Inventario controlado con **Stock 0** → "Agotado".
- Se publica solo nombre, descripción y precio de venta. **Costo y margen nunca salen del computador**:
  `carta/pos/` y `carta/fuentes/` están fuera de git (el repositorio es público). No los subas.
- Notas internas en la descripción ("Se compra por caja…") no se publican.

`carta/web.json` (este sí se sube) decide:
- qué categorías del POS van a la **carta** y cuáles a **artesanías**, en qué orden, con qué ícono y descripción;
  una categoría nueva en el POS que no esté aquí **no se publica** y `npm run carta` avisa;
- `fotos`: id del producto → foto en `src/assets/`. Sin foto, la tarjeta muestra el ícono de la categoría;
- `fotosPorPalabra` (artesanías): si el nombre empieza por esa palabra usa esa foto; si no, la imagen de la categoría;
- `recomendados`: productos que salen como "Recomendado" y en el inicio.

Los archivos `src/content/menu/*.json`, `src/content/artesanias/products.json` y `src/data/craft-categories.json`
se generan: no se editan a mano (se sobrescriben en el próximo `npm run carta`).

### Talleres
- `src/content/talleres/workshops.json` — fecha `"YYYY-MM-DD"`, hora `"HH:MM"`. Los talleres pasados dejan de verse en la siguiente publicación.

### Datos del negocio (`src/data/business.ts`)
WhatsApp, dirección, horarios, redes. Un campo en `null` **oculta** ese bloque en todo el sitio.
Preguntas frecuentes: `src/data/faq.ts`.

### Fotos
Guardar en `src/assets/` (por ejemplo `src/assets/menu/torta.jpg`) y referenciar como `"image": "menu/torta.jpg"`.
Astro las optimiza solo (WebP, varios tamaños). Las imágenes de terceros se registran en `CREDITS.md`.

## Código QR de la carta

Las mesas se escriben en `carta/mesas.txt` (una por línea: `Mesa 1`, `Barra 1`, `Terraza`…).
Luego `npm run qr` genera en `print/`:
- `mesas/<mesa>.png`: una tarjeta A6 (10,5 × 14,8 cm a 300 ppp) por mesa, con logo, número de mesa y QR.
- `imprimir-mesas.html`: ábrelo en el navegador → Ctrl+P → A4, márgenes "Ninguno", escala 100 %. Salen 4 tarjetas por hoja.
- `tarjeta-general.png`, `qr-carta.svg` y `qr-carta.png`: QR sin mesa, para afiches, stickers o la carta impresa.

Cada QR de mesa abre `https://cantaroarte.com/menu?mesa=mesa-3`: la misma carta, con "Mesa 3" en la barra inferior
(solo informativo, no hay pedidos en línea). La ruta `/menu` **no cambia nunca**: los cambios de productos y precios
se ven en los mismos QR, sin reimprimir. Al imprimir, el QR debe medir al menos 3 × 3 cm.

## Publicar

Cada `git push` a `main` publica el sitio en **Cloudflare Workers** (Workers Builds) en 1–2 minutos. **El QR no cambia nunca.**

```bash
git add -A
git commit -m "carta: nuevos precios"
git push
```

- Worker: `cantaro-web` → https://cantaro-web.jbenavidesnati05.workers.dev
- Configuración: `wrangler.jsonc` (sitio estático desde `dist/`, página 404 propia).
- Dominios: en el panel, **Workers y Pages → cantaro-web → Configuración → Dominios y rutas → Agregar → Dominio personalizado**:
  `cantaroarte.com` y `www.cantaroarte.com`.
- Compilación (panel → Configuración → Compilación): comando `npm run build`, despliegue `npx wrangler deploy`.

### Contenido de ejemplo
`.env.production` tiene `PUBLIC_SHOW_DEMO=true`: los productos, artesanías y talleres con `"demo": true`
se publican con el aviso "de ejemplo". Cuando la información real esté cargada, cambiar a `false`
(o borrar los productos demo) y hacer push.

## Pendientes antes de dar el sitio por terminado

- [x] Número de WhatsApp (+57 310 3831420).
- [x] Ubicación: Calle 17, Sibundoy (pin de Google Maps del dueño). Falta solo el número de casa, si lo hay.
- [x] Horario: lunes a domingo, 9:00 a. m. a 7:00 p. m.
- [x] Carta real y catálogo de artesanías con precios reales, generados desde la exportación del POS (`npm run carta`).
- [ ] Postres y tortas: en el POS hay un solo producto genérico ("Postre o torta").
- [ ] Fotos reales de la carta y de las artesanías: hoy son fotos ilustrativas CC0 (ver `CREDITS.md`). Para cambiar una, guarda la foto real en `src/assets/` y apunta a ella en `carta/web.json`.
- [ ] Foto del agua en botella (hoy va con el ícono).
- [ ] Calendario real de talleres.
- [x] Preguntas frecuentes y proceso de inscripción a talleres (confirmados por el dueño).
- [ ] Fotos reales del local, productos y talleres (reemplazan las de Unsplash y los recortes del banner).
- [ ] Logo en SVG o PNG con fondo transparente (para favicon e ícono más nítidos).
- [ ] TikTok, cuando exista (`business.ts` → `social.tiktok`).
- [ ] Al terminar: `PUBLIC_SHOW_DEMO=false` en `.env.production`.
