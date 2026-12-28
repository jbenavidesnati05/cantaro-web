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

### Precios de la carta desde Excel (lo más fácil)

1. Abre `carta/carta-cantaro.xlsx`. En la hoja **Precios** escribe el valor en la columna **PRECIO REAL**
   (solo el número: `8000` o `8.000`). En **Disponible** escribe `No` si un producto se acabó.
2. Guarda el archivo y ejecuta `npm run carta:precios`. Revisa con `npm run dev`.
3. Publica con `git add -A && git commit -m "carta: precios" && git push`. El QR no cambia.

- Si dejas vacío PRECIO REAL, ese producto sigue con el precio de referencia y el aviso en la carta.
- Si hay un error (precio con letras, o menor a $500 por un cero de menos), no se guarda nada y te dice qué fila revisar.
- No cambies la columna ID. Para productos nuevos o cambios de nombre/descripción se edita `products.json`
  y luego `npm run carta:plantilla -- --forzar` vuelve a crear el Excel (¡reescribe precios y mesas del Excel!).

### Carta (`src/content/menu/`)
- `categories.json`: categorías (nombre, descripción, ícono, orden).
- `products.json`: productos. Campos útiles:

```json
{
  "id": "capuchino",                 // único, en minúsculas y con guiones
  "name": "Capuchino",
  "description": "Espresso, leche vaporizada y espuma cremosa.",
  "priceCOP": 7000,                  // sin puntos ni $
  "categoryId": "cafes-calientes",
  "sortOrder": 4,                    // orden dentro de la categoría
  "image": "photos/capuchino.jpg",   // opcional, ruta dentro de src/assets/
  "available": false,                // false = se muestra como "Agotado"
  "featured": true,                  // true = "Recomendado" y aparece en el inicio
  "variants": [{ "name": "Grande", "priceCOP": 8500 }],
  "demo": false                      // true = producto de ejemplo
}
```

- **Agotar un producto:** `"available": false`. **Recomendarlo:** `"featured": true`.
- **Precio por confirmar:** `"pricePending": true` muestra en la carta el aviso "Precios de referencia".
  Cuando el precio sea el definitivo, quita esa línea (o ponla en `false`).
- Si el precio base es `0`, debe tener `variants` (se muestra "desde …").

### Artesanías y talleres
- `src/content/artesanias/products.json` — `"priceCOP": null` muestra "Pregunta el precio".
- `src/content/talleres/workshops.json` — fecha `"YYYY-MM-DD"`, hora `"HH:MM"`. Los talleres pasados dejan de verse en la siguiente publicación.

### Datos del negocio (`src/data/business.ts`)
WhatsApp, dirección, horarios, redes. Un campo en `null` **oculta** ese bloque en todo el sitio.
Preguntas frecuentes: `src/data/faq.ts`.

### Fotos
Guardar en `src/assets/` (por ejemplo `src/assets/menu/torta.jpg`) y referenciar como `"image": "menu/torta.jpg"`.
Astro las optimiza solo (WebP, varios tamaños). Las imágenes de terceros se registran en `CREDITS.md`.

## Código QR de la carta

Las mesas se escriben en la hoja **Mesas** de `carta/carta-cantaro.xlsx` (una por fila: `Mesa 1`, `Barra 1`, `Terraza`…).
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
- [ ] Dirección exacta, enlace de Google Maps y coordenadas (hoy son supuestos).
- [ ] Horarios reales (hoy son supuestos: martes a domingo).
- [x] Carta real: productos y descripciones (desde `CARTA CANTARO.docx`, 28 dic 2026).
- [ ] **Precios reales de la carta**: hoy son de referencia (`"pricePending": true` en `products.json`).
- [ ] Postres y tortas: la carta los nombra pero aún no tiene productos.
- [ ] Fotos de la lonchera (sánduches y bombas) y del agua: hoy esas tarjetas van sin foto.
- [ ] Catálogo real de artesanías y calendario real de talleres.
- [ ] Respuestas de preguntas frecuentes marcadas `// SUPUESTO` (medios de pago, reservas…).
- [ ] Fotos reales del local, productos y talleres (reemplazan las de Unsplash y los recortes del banner).
- [ ] Logo en SVG o PNG con fondo transparente (para favicon e ícono más nítidos).
- [ ] TikTok, cuando exista (`business.ts` → `social.tiktok`).
- [ ] Al terminar: `PUBLIC_SHOW_DEMO=false` en `.env.production`.
