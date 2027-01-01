# Panel de administración de la carta — diseño (fase 1)

Fecha: 1 ene 2027 · Estado: aprobado e implementado (fase 1). Falta que el dueño cargue los secretos en Cloudflare.

## Para qué
Que el equipo de Cántaro actualice la carta virtual (`/menu`) y las artesanías sin depender de un programador,
y sobre todo que **suba las fotos reales del negocio desde el celular**, donde están las fotos. Hoy cada cambio
pasa por regenerar la carta desde el CSV del POS y publicar a mano.

Fase 2 (otro diseño, después): el POS se alimenta del catálogo de la web con un botón "Actualizar catálogo desde la web".

## Objetivos
- Entrar a `cantaroarte.com/admin` con **una contraseña compartida** (la que usa el equipo) y quedar con la sesión abierta en ese celular.
- Ver los productos por categoría (carta y artesanías) con su foto, precio y estado.
- Editar un producto: nombre, descripción, precio (vacío = "Precio en barra"), categoría, **foto** (cámara o galería), agotado, recomendado, oculto.
- Crear productos nuevos y cambiar su orden dentro de la categoría.
- Editar nombre y descripción de las categorías de la carta y crear categorías nuevas.
- Al guardar, el cambio se ve en la carta pública en unos 2 minutos, **sin cambiar los QR**.

## No objetivos (fase 1)
- Conexión con el POS (fase 2). Costos, inventario y ventas no existen en el panel.
- Talleres, horarios, datos del negocio y textos del sitio.
- Usuarios individuales, roles o historial por persona.
- Pedidos en línea (la carta sigue siendo de solo lectura).

## Anti-objetivos (sería un fracaso aunque funcione)
- Que la carta pública se vuelva lenta o dependa del panel para abrir.
- Que la contraseña, el token de GitHub o cualquier costo del POS terminen en el repositorio público o en el navegador.
- Que sea incómodo desde un celular con conexión lenta.
- Que se muestre un precio $0 o una foto rota.

## Restricciones
- Sitio estático (Astro) en Cloudflare Workers; `/menu` es permanente y de solo lectura.
- El repositorio es público: las fotos subidas serán públicas (igual que en la web) y nada secreto se guarda en él.
- Sin React ni frameworks nuevos en el sitio (reglas del proyecto).

## Enfoques considerados
1. **Panel propio que guarda en el repositorio** (elegido). Un Worker agrega `/admin` y una API pequeña; al guardar,
   hace un commit en GitHub con el JSON de la carta y la foto; Cloudflare recompila y publica como hoy.
   Sin base de datos, con historial de cada cambio y la carta pública intacta.
2. Panel con base de datos en Cloudflare (D1 + R2). Más piezas y posible costo; sobra para una carta que cambia pocas veces al mes.
3. Editor ya hecho (Decap / Sveltia CMS). Exige cuenta de GitHub por persona y es incómodo en el celular.

El dueño eligió el 1 y pidió contraseña compartida en lugar de inicio de sesión por correo.

## Cómo funciona

### Piezas
- **Worker** `cantaro-web` (el mismo de hoy) con un script propio. Solo atiende `/admin*` y `/api/*`
  (`run_worker_first`); todo lo demás lo siguen sirviendo los archivos estáticos como hoy.
- **Página `/admin`**: una sola página HTML con JavaScript nativo, pensada para celular (375 px), `noindex`.
- **Secretos del Worker** (en Cloudflare, nunca en el repo):
  - `ADMIN_PASSWORD`: la contraseña compartida.
  - `SESSION_SECRET`: clave para firmar la sesión.
  - `GITHUB_TOKEN`: token de GitHub con permiso solo de escritura de contenido en `cantaro-web`.
  - En local, los mismos valores en `.dev.vars` (ignorado por git).

### Sesión
- `POST /api/login` compara la contraseña en tiempo constante. Si es correcta, entrega una cookie `HttpOnly`, `Secure`,
  `SameSite=Strict`, firmada con HMAC, válida 30 días.
- Intentos fallidos limitados por IP (límite de Cloudflare: ~5 por minuto).
- Cambiar `ADMIN_PASSWORD` o `SESSION_SECRET` cierra todas las sesiones.
- "Salir" borra la cookie.

### Datos
- La fuente de la carta pasan a ser los JSON que ya existen: `src/content/menu/products.json`, `categories.json`,
  `src/content/artesanias/products.json` y `src/data/craft-categories.json`. Se conserva su formato (un objeto por línea).
- `GET /api/catalogo` lee esos archivos desde GitHub (rama `main`) y los devuelve con su versión (sha).
- `POST /api/guardar` recibe el cambio de **un** producto o categoría (y la foto, si hay) y hace **un commit** en `main`
  con el JSON actualizado y la foto. Mensaje: `carta(panel): <acción> <nombre>`.
  Si el archivo cambió entre tanto (otra persona guardó), responde "conflicto" y el panel recarga y avisa.
- El servidor valida todo con las mismas reglas del sitio (precio entero positivo o vacío, textos con límite de largo,
  ids en kebab-case generados a partir del nombre y únicos). Nunca acepta campos de costo.

### Fotos
- El celular abre la cámara o la galería (`<input type="file" accept="image/*">`).
- Antes de subir, el navegador la recorta a cuadrado y la reduce a 1200 × 1200 JPEG (~80 %), que pesa ~150–300 KB.
- Se guarda en `src/assets/menu/<id>-<fecha>.jpg` o `src/assets/crafts/<id>-<fecha>.jpg`; el producto apunta a ella.
  Astro la optimiza al compilar, como hoy. Tamaño máximo aceptado por el servidor: 2 MB.
- Quitar la foto deja el producto con el ícono de la categoría. Las fotos viejas quedan en el historial de git.

### Pantallas (celular)
```
┌ Cántaro · Panel ─────── Salir ┐    ┌ ← Café espumoso ───────────────┐
│ [Carta] [Artesanías]          │    │ ┌──────────┐                   │
│ Bebidas ───────────── + Nuevo │    │ │  foto    │ [Tomar/Cambiar foto]│
│ ▢ Agua de Panela    $3.000  › │    │ └──────────┘ [Quitar foto]      │
│ ▢ Café espumoso ★   $3.500  › │    │ Nombre   [Café espumoso      ] │
│ ▢ Cerveza Poker  Agotado    › │    │ Descripción [..............] │
│ Comida ────────────── + Nuevo │    │ Precio $ [3500] (vacío = en barra)│
│ ▢ Empanada Criolla  $1.800  › │    │ Categoría [Bebidas ▾]          │
│ ...                           │    │ [✓] Disponible  [ ] Recomendado │
└───────────────────────────────┘    │ [ ] Ocultar de la carta         │
                                     │ [↑ Subir] [↓ Bajar]             │
                                     │ [ Guardar ]                     │
                                     └────────────────────────────────┘
```
Al guardar: "Guardado. Se verá en la carta en unos 2 minutos." Con error de red: se conserva lo escrito y se ofrece reintentar.

### Cambios al flujo actual
- `npm run carta` (generar desde el CSV del POS) se retira, junto con `carta/web.json`, para que nadie pise lo editado
  en el panel. El contenido actual es el punto de partida. La fase 2 define el camino web → POS.
- Campo nuevo `hidden` (oculto) en productos de carta y artesanías; los ocultos no se muestran en el sitio.
- CLAUDE.md y README se actualizan: la carta se edita en el panel.
- El aviso "Las fotos son ilustrativas" se mantiene mientras existan fotos de referencia (decisión posterior del dueño).

## Lo que debe hacer el dueño (una vez)
- Crear el token de GitHub (fine-grained, solo el repo `cantaro-web`, permiso "Contents: Read and write") y pegarlo
  como secreto del Worker en Cloudflare. Se le darán los pasos exactos.
- Cargar la contraseña como secreto (`ADMIN_PASSWORD`). Sugerencia: usar una distinta a la genérica de otras cuentas,
  porque quien la tenga puede cambiar la carta pública.

## Queda a criterio de quien construye
- Estructura de archivos del Worker, nombres de rutas internas, estilos del panel (con los colores de la marca).
- Cómo agrupar el commit (API de Git Data de GitHub para subir JSON + foto juntos).
- Pruebas: la lógica del servidor (validación, sesión, armado del JSON) debe tener pruebas automatizadas.
