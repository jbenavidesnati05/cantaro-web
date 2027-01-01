# Cántaro arte & diseño — cantaroarte.com

Sitio web y carta digital (QR) de **Cántaro**: café, artesanías y talleres en Sibundoy, Putumayo.
Hecho con Astro + Tailwind CSS v4, sitio estático en Cloudflare Workers, con un Worker pequeño para el panel `/admin`.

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

### Carta y artesanías: panel `/admin`

El equipo actualiza la carta desde el celular en **https://cantaroarte.com/admin** (contraseña compartida):
productos, precios, descripciones, Agotado / Recomendado / Oculto, orden, categorías y **fotos reales**
(la foto se recorta cuadrada y se comprime en el teléfono antes de subirla).

- Cada "Guardar" es un commit en `main` hecho por el Worker; el sitio se reconstruye y el cambio se ve en **unos 2 minutos**. El QR no cambia.
- **Precio** vacío → la web muestra "Precio en barra" (nunca $0). Se escribe como `3500`, `3.500` o `$ 3.500`.
- **Oculto** en vez de borrar: el producto deja de verse pero se puede recuperar.
- Las fotos quedan en `src/assets/menu/` y `src/assets/crafts/` (`<id>-<fecha>.jpg`).
- Los archivos `src/content/menu/*.json`, `src/content/artesanias/products.json` y `src/data/craft-categories.json`
  los escribe el panel. Se pueden editar a mano, pero mejor usar el panel para no pisar cambios.
- Costo y margen **nunca** llegan a la web: `carta/pos/` y `carta/fuentes/` están fuera de git (el repositorio es público).

#### Configuración (una sola vez, la hace el dueño)

1. **Token de GitHub:** GitHub → Settings → Developer settings → Personal access tokens → *Fine-grained tokens* → Generate.
   Repository access: **solo `cantaro-web`**. Permisos: **Contents → Read and write** (nada más). Pon fecha de vencimiento y anótala.
2. **Secretos en Cloudflare:** Workers y Pages → `cantaro-web` → Configuración → Variables y secretos → Agregar (tipo *Secreto*):
   - `ADMIN_PASSWORD`: la contraseña del panel.
   - `SESSION_SECRET`: un texto largo al azar (p. ej. `openssl rand -base64 32`).
   - `GITHUB_TOKEN`: el token del paso 1.
3. Cambiar la contraseña = cambiar `ADMIN_PASSWORD`. Cerrar todas las sesiones abiertas = cambiar `SESSION_SECRET`.

Nunca escribas estos valores en el repositorio, el código ni los mensajes de commit.

#### Probar el panel en local

```bash
cp .dev.vars.example .dev.vars   # pon una contraseña de prueba y FAKE_GITHUB=1
npm run build
npx wrangler dev                 # http://127.0.0.1:8787/admin
npm test                         # pruebas del Worker
```

Con `FAKE_GITHUB=1` los guardados quedan en memoria (no se hace ningún commit real).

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
git commit -m "feat: cambio en el sitio"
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
- [x] Carta real y catálogo de artesanías con precios reales (tomados del POS).
- [x] Panel `/admin` para actualizar la carta y subir fotos desde el celular.
- [ ] Cargar en Cloudflare los secretos del panel (`ADMIN_PASSWORD`, `SESSION_SECRET`, `GITHUB_TOKEN`).
- [ ] Fase 2: que el POS tome su catálogo de la web.
- [ ] Postres y tortas: en el POS hay un solo producto genérico ("Postre o torta").
- [ ] Fotos reales de la carta y de las artesanías: hoy son fotos ilustrativas CC0 (ver `CREDITS.md`). Se suben desde el panel `/admin`.
- [ ] Foto del agua en botella (hoy va con el ícono).
- [ ] Calendario real de talleres.
- [x] Preguntas frecuentes y proceso de inscripción a talleres (confirmados por el dueño).
- [ ] Fotos reales del local, productos y talleres (reemplazan las de Unsplash y los recortes del banner).
- [ ] Logo en SVG o PNG con fondo transparente (para favicon e ícono más nítidos).
- [ ] TikTok, cuando exista (`business.ts` → `social.tiktok`).
- [ ] Al terminar: `PUBLIC_SHOW_DEMO=false` en `.env.production`.
