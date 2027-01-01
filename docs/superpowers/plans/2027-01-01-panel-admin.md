# Panel de administración de la carta — plan de implementación

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** `/admin` con contraseña compartida para editar carta y artesanías (incluida la foto desde el celular); cada guardado es un commit en GitHub que Cloudflare publica.

**Architecture:** El Worker `cantaro-web` pasa a tener script (`worker/index.ts`) que solo atiende `/api/*` (`run_worker_first`); el resto lo sirven los assets estáticos como hoy. `/admin` es una página estática de Astro (sin layout del sitio) con un script nativo que habla con la API. La API lee y escribe los JSON de la carta en GitHub (Git Data API) con un token guardado como secreto.

**Tech Stack:** Astro 7 + Tailwind 4 (página), Cloudflare Workers (API, Web Crypto, binding de rate limit), GitHub REST API, pruebas con `node --test` (Node 22 ejecuta TypeScript con type stripping; sin dependencias nuevas).

**Spec:** `docs/superpowers/specs/2027-01-01-panel-admin-design.md`

## Global Constraints
- Nada secreto en el repo ni en el navegador: `ADMIN_PASSWORD`, `SESSION_SECRET`, `GITHUB_TOKEN` solo como secretos del Worker / `.dev.vars` (ignorado).
- La API nunca acepta ni escribe campos de costo; solo los campos del esquema de `src/content.config.ts` (+ `hidden`).
- Precio: entero 1–10.000.000 o `null` ("Precio en barra"). Nunca 0.
- Cookie de sesión: `HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=2592000` (30 días), firmada HMAC-SHA256.
- Login: máx. 5 intentos por minuto por IP (binding `LOGIN_LIMITER`).
- Foto: JPEG (bytes `FF D8 FF`), máx. 2 MB; el navegador la recorta a cuadrado 1200 × 1200, calidad 0,8.
- Rutas de foto: `src/assets/menu/<id>-<AAAAMMDDhhmmss>.jpg` (carta) y `src/assets/crafts/<id>-<AAAAMMDDhhmmss>.jpg` (artesanías); en el JSON se guardan sin `src/assets/`.
- Mensaje de commit: `carta(panel): <acción> <nombre>`.
- JSON con el formato actual: un objeto por línea, agrupado por categoría con línea en blanco entre grupos.
- Textos de interfaz en español de Colombia, tuteando. Sin React. Código TypeScript solo con sintaxis borrable (sin `enum`, sin parameter properties) para que `node --test` lo ejecute.
- `/menu` no cambia de ruta ni de comportamiento; `/admin` con `noindex` y fuera del sitemap.

## Review Focus
1. Dos personas guardan casi al tiempo → el segundo guardado no borra el cambio del primero (el cambio se aplica sobre la versión más reciente del archivo; si el ref avanzó, se reintenta). Prueba en Task 3 y Task 4.
2. Nombre nuevo que ya existe ("Café negro" dos veces) → id único `cafe-negro-2`, no se pisa el producto existente. Prueba en Task 2.
3. Precio escrito con puntos o vacío desde el celular ("3.500", "") → 3500 / `null`; "0" o negativo → error claro. Prueba en Task 2 (normalización en el servidor).
4. Sesión vencida o cookie alterada a mitad de edición → la API responde 401 y el panel vuelve al login sin perder lo escrito en el formulario. Prueba en Task 4 (401) y verificación en Task 5.
5. Foto que no es JPEG o pesa más de 2 MB (p. ej. HEIC que el navegador no convirtió) → 400 con mensaje "La foto debe ser JPEG de máximo 2 MB". Prueba en Task 4.

---

### Task 1: Campo `hidden` en la carta y artesanías

**Files:**
- Modify: `src/content.config.ts` (products y artesanias: `hidden: z.boolean().default(false)`)
- Modify: `src/lib/menu.ts` (`getMenu` y destacados excluyen `hidden`), `src/lib/catalog.ts` (`getCrafts` excluye `hidden`)

- [ ] **Step 1:** Agregar el campo y los filtros.
- [ ] **Step 2:** Verificar: marcar temporalmente `"hidden": true` en `carajillo` → `npm run build` pasa y `grep -c Carajillo dist/menu.html` da `0`; revertir el JSON.
- [ ] **Step 3:** Commit `feat(carta): campo hidden para ocultar productos`.

### Task 2: Lógica de catálogo (pura)

**Files:**
- Create: `worker/lib/catalog.ts`
- Test: `worker/tests/catalog.test.ts`

**Interfaces — Produces:**
- `type Coleccion = 'carta' | 'artesanias'`
- `type Producto = { id: string; name: string; description?: string; priceCOP: number | null; category: string; image?: string | null; available: boolean; featured: boolean; hidden: boolean; sortOrder: number; [k: string]: unknown }` — en memoria la categoría siempre es `category`; `toFileShape(coleccion, p)` la escribe como `categoryId` para la carta.
- `type Categoria = { id: string; name: string; description?: string; icon?: string; sortOrder: number; [k: string]: unknown }`
- `slugify(s: string): string`
- `parsePrice(v: unknown): number | null` — lanza `ValidationError` con mensaje en español.
- `class ValidationError extends Error`
- `parseProducts(coleccion, json: string): Producto[]`, `toFileShape(coleccion, p: Producto): Record<string, unknown>`
- `formatList(items: Record<string, unknown>[], groupKey?: string): string` — mismo formato que `scripts/carta-pos.mjs` (`writeList`).
- `saveProduct(list: Producto[], cats: Categoria[], input: unknown, opts: { image?: string }): { list: Producto[]; producto: Producto; accion: 'crear' | 'editar' }` — sin `id` crea (id único, `sortOrder` = máx. de la categoría + 1); con `id` edita (si cambia de categoría va al final); conserva campos que no maneja el panel (`variants`, `allergens`, `demo`).
- `moveProduct(list: Producto[], id: string, direccion: 'arriba' | 'abajo'): Producto[]` — intercambia `sortOrder` con el vecino de la misma categoría; en el borde no cambia nada.
- `saveCategory(cats: Categoria[], input: unknown): { cats: Categoria[]; categoria: Categoria; accion: 'crear' | 'editar' }` — `icon` debe estar en `CATEGORY_ICONS`.
- `CATEGORY_ICONS = ['coffee','cup-soda','leaf','sandwich','cake-slice','glass-water','flame','sparkles','gift','amphora','droplets','gem','party-popper','palette','spool','hand-platter']`
- Límites: nombre 1–80, descripción ≤ 300 (categoría: nombre 1–40, descripción ≤ 160).

- [ ] **Step 1: Pruebas que fallan** (`node:test` + `node:assert/strict`):
  - `parsePrice('3.500') === 3500`, `parsePrice('') === null`, `parsePrice(null) === null`, `parsePrice('0')` y `parsePrice('-5')` y `parsePrice('abc')` lanzan `ValidationError`.
  - `slugify('Café espumoso') === 'cafe-espumoso'`.
  - `saveProduct` crear "Café negro" cuando ya existe `cafe-negro` → `producto.id === 'cafe-negro-2'`, la lista tiene un elemento más y el original intacto.
  - crear en categoría `comida` con máx. `sortOrder` 6 → `sortOrder === 7`.
  - editar cambiando de categoría → queda al final de la nueva.
  - editar conserva `demo`/`variants` del original; `input` con `cost: 100` → el resultado no tiene `cost`.
  - categoría inexistente o nombre vacío → `ValidationError`.
  - `moveProduct` arriba intercambia con el anterior de la misma categoría; el primero no se mueve.
  - `formatList` de dos grupos → `'[\n  { "id": "a", ... },\n\n  { "id": "b", ... }\n]\n'` (línea en blanco entre grupos).
  - ida y vuelta: `formatList(parseProducts('carta', archivoReal).map(p => toFileShape('carta', p)), 'categoryId')` es idéntico a `src/content/menu/products.json` actual tras normalizar `hidden`/defaults ausentes (solo escribe `hidden` si es `true`; `available` solo si es `false`; `featured` solo si es `true`).
- [ ] **Step 2:** `node --test worker/tests/` → FAIL (módulo no existe).
- [ ] **Step 3:** Implementar `worker/lib/catalog.ts`.
- [ ] **Step 4:** `node --test worker/tests/` → PASS.
- [ ] **Step 5:** Commit `feat(panel): lógica de catálogo con pruebas`.

### Task 3: Sesión y cliente de GitHub

**Files:**
- Create: `worker/lib/session.ts`, `worker/lib/github.ts`
- Test: `worker/tests/session.test.ts`, `worker/tests/github.test.ts`

**Interfaces — Produces:**
- `createSession(secret: string, nowMs: number): Promise<string>` → valor de cookie `v1.<expMs>.<firmaBase64url>`.
- `verifySession(value: string | null, secret: string, nowMs: number): Promise<boolean>`
- `passwordMatches(input: string, expected: string, secret: string): Promise<boolean>` — compara HMAC de ambos en tiempo constante.
- `SESSION_COOKIE = 'cantaro_admin'`, `SESSION_MAX_AGE_S = 2592000`
- `type GitHubConfig = { token: string; repo: string; branch: string; fetch: typeof fetch }`
- `readFiles(cfg, paths: string[]): Promise<{ head: string; files: Record<string, string> }>`
- `commitFiles(cfg, build: (files: Record<string, string>) => { files: { path: string; content: string | Uint8Array }[]; message: string }, readPaths: string[]): Promise<{ commit: string }>` — lee los archivos en el head actual, llama a `build`, crea blobs/árbol/commit y actualiza el ref sin forzar; si GitHub responde 422 (el ref avanzó) repite todo una vez más; si vuelve a fallar lanza `ConflictError`.
- `class ConflictError extends Error`

- [ ] **Step 1: Pruebas que fallan:**
  - sesión recién creada verifica `true`; con otro secreto `false`; con firma alterada `false`; con `nowMs` + 31 días `false`; `null` → `false`.
  - `passwordMatches('x','x',s) === true`, `passwordMatches('x','y',s) === false`.
  - github con `fetch` falso: `readFiles` pide el ref, el commit y cada archivo (Accept raw) y devuelve contenidos.
  - `commitFiles` envía blobs (foto en base64, JSON en utf-8), árbol con `base_tree`, commit con `parents: [head]` y `PATCH` del ref con `force: false`.
  - primer `PATCH` responde 422 → vuelve a leer (nuevo head) y `build` recibe el contenido nuevo; el segundo `PATCH` 200 → resuelve. Dos 422 → `ConflictError`.
- [ ] **Step 2:** `node --test worker/tests/` → FAIL.
- [ ] **Step 3:** Implementar ambos módulos (Web Crypto `crypto.subtle`, sin dependencias).
- [ ] **Step 4:** `node --test worker/tests/` → PASS.
- [ ] **Step 5:** Commit `feat(panel): sesión firmada y cliente de GitHub`.

### Task 4: API del Worker

**Files:**
- Create: `worker/index.ts`, `worker/lib/api.ts`, `worker/lib/photo.ts`, `.dev.vars.example`, `worker/tsconfig.json` (no necesario si `astro check` ya cubre `worker/`; decidir al verificar)
- Modify: `wrangler.jsonc`, `.gitignore` (`.dev.vars`), `package.json` (`"test": "node --test worker/tests/"`)
- Test: `worker/tests/api.test.ts`

**Interfaces:**
- Consumes: Task 2 y Task 3 completos.
- Produces: `handleApi(req: Request, env: Env, deps?: { now?: () => number; fetch?: typeof fetch }): Promise<Response>`; `type Env = { ASSETS: { fetch(r: Request): Promise<Response> }; LOGIN_LIMITER?: { limit(o: { key: string }): Promise<{ success: boolean }> }; ADMIN_PASSWORD: string; SESSION_SECRET: string; GITHUB_TOKEN: string; GITHUB_REPO: string; GITHUB_BRANCH: string; SITE_ORIGIN: string; FAKE_GITHUB?: string }`.
- `validatePhoto(b64: string): Uint8Array` (JPEG ≤ 2 MB o `ValidationError('La foto debe ser JPEG de máximo 2 MB')`), `photoPath(coleccion, id, nowMs): string`.
- Rutas (JSON; todas salvo login exigen sesión y `Origin === SITE_ORIGIN` en POST):
  - `POST /api/login {password}` → 204 + cookie | 401 `{error:'Contraseña incorrecta'}` | 429.
  - `POST /api/logout` → 204 + cookie vencida.
  - `GET /api/sesion` → `{ok:true}` | 401.
  - `GET /api/catalogo` → `{ carta:{categorias, productos}, artesanias:{categorias, productos}, iconos: CATEGORY_ICONS }`.
  - `POST /api/producto {coleccion, producto, foto?: base64 | null, quitarFoto?: boolean}` → `{ok:true, producto}`.
  - `POST /api/mover {coleccion, id, direccion}` → `{ok:true}`.
  - `POST /api/categoria {categoria}` (solo carta) → `{ok:true, categoria}`.
  - Errores: 400 `ValidationError` con su mensaje, 401 sin sesión, 403 origen distinto, 409 `ConflictError` ("Alguien guardó al mismo tiempo; vuelve a intentar"), 502 falla de GitHub.
- `FAKE_GITHUB='1'` (solo `.dev.vars`): lecturas desde `https://raw.githubusercontent.com/<repo>/<branch>/…` (repo público) con escrituras guardadas en memoria del isolate, para probar en local sin token.
- `wrangler.jsonc`: `"main": "worker/index.ts"`, `assets.binding: "ASSETS"`, `assets.run_worker_first: ["/api/*"]`, `vars: { GITHUB_REPO: "jbenavidesnati05/cantaro-web", GITHUB_BRANCH: "main", SITE_ORIGIN: "https://cantaroarte.com" }`, `ratelimits: [{ name: "LOGIN_LIMITER", namespace_id: "2001", simple: { limit: 5, period: 60 } }]`.

- [ ] **Step 1: Pruebas que fallan** (env falso + GitHub en memoria):
  - login correcto → 204 con `Set-Cookie` que contiene `HttpOnly`, `Secure`, `SameSite=Strict`; incorrecto → 401; limitador `success:false` → 429.
  - `GET /api/catalogo` sin cookie → 401; con cookie → 200 con ambas colecciones.
  - `POST /api/producto` con `Origin` ajeno → 403.
  - crear producto con foto JPEG válida → un solo commit con el JSON y `src/assets/menu/<id>-<fecha>.jpg`; el JSON guardado apunta a `menu/<id>-<fecha>.jpg`.
  - foto PNG o > 2 MB → 400 con el mensaje exacto.
  - `quitarFoto: true` → el producto queda con `image: null`.
  - cookie firmada con otro secreto → 401.
- [ ] **Step 2:** `npm test` → FAIL.
- [ ] **Step 3:** Implementar `api.ts`, `photo.ts`, `index.ts` (`fetch`: `/api/*` → `handleApi`; lo demás → `env.ASSETS.fetch`) y la configuración.
- [ ] **Step 4:** `npm test` → PASS; `npm run build` sin errores ni warnings.
- [ ] **Step 5:** Commit `feat(panel): API del Worker (login, catálogo, guardar)`.

### Task 5: Página `/admin`

**Files:**
- Create: `src/pages/admin.astro`, `src/scripts/admin/api.ts`, `src/scripts/admin/photo.ts`, `src/scripts/admin/app.ts`
- Modify: `astro.config.mjs` (sitemap `filter` excluye `/admin`), `public/_headers` (`/admin` → `X-Robots-Tag: noindex` y `Cache-Control: no-store`)

**Interfaces:**
- Consumes: rutas de Task 4.
- Produces (cliente): `resizeToJpeg(file: File, size = 1200, quality = 0.8): Promise<string>` (base64 sin prefijo; recorte centrado cuadrado; `createImageBitmap(file, { imageOrientation: 'from-image' })`).
- Pantallas según el boceto del spec: login → lista con pestañas Carta/Artesanías agrupada por categoría (miniatura, nombre, precio o "Precio en barra", etiquetas Agotado/Oculto/★) → formulario de producto (foto con "Tomar o elegir foto" `accept="image/*"` y "Quitar foto", nombre, descripción, precio con teclado numérico `inputmode="numeric"`, categoría, Disponible, Recomendado, Ocultar, Subir/Bajar, Guardar) → formulario de categoría (carta: nombre, descripción, ícono).
- Mensajes: guardado "Guardado. Se verá en la carta en unos 2 minutos."; red "No se pudo guardar. Revisa tu conexión e intenta de nuevo." (conserva el formulario); 401 → muestra login y al entrar reintenta el guardado pendiente.
- Objetivos táctiles ≥ 44 px, texto ≥ 16 px, colores de marca, sin fuentes externas nuevas.

- [ ] **Step 1:** Implementar la página y los scripts.
- [ ] **Step 2:** Verificar en local: `npm run build && npx wrangler dev` con `.dev.vars` (`FAKE_GITHUB=1`, contraseña de prueba); en el navegador a 375 px: login incorrecto/correcto, editar precio de "Café negro", subir una foto, crear producto, mover, crear categoría; cada guardado responde "Guardado…" y `GET /api/catalogo` refleja el cambio. Capturas a 375 px.
- [ ] **Step 3:** `npm run build` y `npm test` pasan; `/admin` fuera de `dist/sitemap-0.xml`.
- [ ] **Step 4:** Commit `feat(panel): página /admin para celular`.

### Task 6: Retirar la generación desde el POS y documentar

**Files:**
- Delete: `scripts/carta-pos.mjs`, `carta/web.json`; quitar `"carta"` de `package.json` y `read-excel-file` de devDependencies.
- Modify: `src/content.config.ts` (comentarios: "lo edita el panel /admin"), `CLAUDE.md` (decisión 1 ene 2027: la carta se edita en `/admin`; secretos del Worker), `README.md` (cómo usar el panel, cómo cargar secretos, pendientes), spec (estado: implementado).

- [ ] **Step 1:** Aplicar los cambios.
- [ ] **Step 2:** `npm install` (actualiza lockfile), `npm test`, `npm run build` pasan; `grep -rn "npm run carta" README.md CLAUDE.md src` vacío.
- [ ] **Step 3:** Commit `chore(carta): la carta se edita en el panel; se retira la generación desde el POS`.
