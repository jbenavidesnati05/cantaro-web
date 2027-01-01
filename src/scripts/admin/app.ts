// Panel /admin: login, lista de productos por categoría y formularios (producto y categoría).
// DOM nativo; todo texto del usuario se escapa antes de insertarlo.
import { ApiError, api, type Catalogo, type Categoria, type Coleccion, type Producto } from './api';
import { resizeToJpeg } from './photo';

const $ = <T extends HTMLElement>(sel: string, root: ParentNode = document) => root.querySelector<T>(sel)!;
const esc = (s: unknown) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
const cop = new Intl.NumberFormat('es-CO', { style: 'currency', currency: 'COP', maximumFractionDigits: 0 });
const precio = (p: Producto) => (p.priceCOP ? cop.format(p.priceCOP) : 'Precio en barra');

const app = $('#app');
const toastEl = $('#toast');

let cat: Catalogo | null = null;
let tab: Coleccion = 'carta';
/** Fotos subidas en esta sesión (aún no visibles en el repo): id → URL local. */
const localPhotos = new Map<string, string>();
/** Acción que falló por sesión vencida; se repite después de entrar. */
let pending: (() => Promise<void>) | null = null;

const btn = 'inline-flex min-h-11 items-center justify-center gap-2 rounded-full px-5 font-semibold transition disabled:opacity-50';
const btnPrimary = `${btn} bg-olive-900 text-cream-50 hover:bg-olive-700`;
const btnGhost = `${btn} text-bark-800 ring-1 ring-bark-800/20 hover:bg-cream-100`;
const field = 'mt-1 block w-full rounded-xl border-0 bg-paper px-3 py-3 text-base ring-1 ring-bark-800/15 focus:ring-2 focus:ring-olive-700';

function toast(msg: string, kind: 'ok' | 'error' = 'ok') {
  toastEl.textContent = msg;
  toastEl.className = `fixed inset-x-3 bottom-4 z-50 mx-auto max-w-md rounded-2xl px-4 py-3 text-center font-medium shadow-lg ${
    kind === 'ok' ? 'bg-olive-900 text-cream-50' : 'bg-clay-600 text-cream-50'
  }`;
  toastEl.hidden = false;
  clearTimeout((toast as unknown as { t?: number }).t);
  (toast as unknown as { t?: number }).t = window.setTimeout(() => (toastEl.hidden = true), kind === 'ok' ? 4000 : 7000);
}

/** Ejecuta una acción de guardado; si la sesión venció, pide la contraseña y la repite. */
async function run(action: () => Promise<void>, button?: HTMLButtonElement | null) {
  if (button) button.disabled = true;
  try {
    await action();
  } catch (e) {
    if (e instanceof ApiError && e.status === 401) {
      pending = action;
      showLogin('Tu sesión terminó. Entra de nuevo y se guardará lo que tenías.');
      return;
    }
    toast(e instanceof Error ? e.message : 'Algo salió mal.', 'error');
  } finally {
    if (button) button.disabled = false;
  }
}

function photoUrl(p: Producto): string | null {
  return localPhotos.get(p.id) ?? (p.image && cat ? cat.fotosBase + p.image : null);
}

// ─── Login ────────────────────────────────────────────────────────────────
let loginOverlay: HTMLElement | null = null;

function showLogin(msg = '') {
  loginOverlay?.remove();
  loginOverlay = document.createElement('div');
  loginOverlay.className = 'fixed inset-0 z-40 grid place-items-center bg-cream-50/95 p-4 backdrop-blur';
  loginOverlay.innerHTML = `
    <form class="w-full max-w-sm rounded-[2rem] bg-paper p-6 shadow-xl ring-1 ring-bark-800/10">
      <img src="/brand/icon-192.png" alt="" width="64" height="64" class="mx-auto size-16 rounded-full" />
      <h1 class="mt-3 text-center font-display text-3xl font-semibold">Panel de la carta</h1>
      ${msg ? `<p class="mt-2 text-center text-sm text-clay-600">${esc(msg)}</p>` : ''}
      <label class="mt-5 block font-medium">Contraseña
        <input name="password" type="password" autocomplete="current-password" required class="${field}" />
      </label>
      <p data-error class="mt-2 min-h-5 text-sm text-clay-600" role="alert"></p>
      <button class="${btnPrimary} mt-2 w-full">Entrar</button>
    </form>`;
  document.body.append(loginOverlay);
  const form = $('form', loginOverlay) as HTMLFormElement;
  const input = $<HTMLInputElement>('input', form);
  input.focus();
  form.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const b = $<HTMLButtonElement>('button', form);
    b.disabled = true;
    try {
      await api.login(input.value);
      loginOverlay?.remove();
      loginOverlay = null;
      if (!cat) await load();
      if (pending) {
        const p = pending;
        pending = null;
        await run(p);
      }
    } catch (e) {
      $('[data-error]', form).textContent = e instanceof Error ? e.message : 'No se pudo entrar.';
      input.select();
    } finally {
      b.disabled = false;
    }
  });
}

// ─── Lista ────────────────────────────────────────────────────────────────
function renderList() {
  if (!cat) return;
  const { categorias, productos } = cat[tab];
  const cats = [...categorias].sort((a, b) => a.sortOrder - b.sortOrder);
  const tabBtn = (c: Coleccion, label: string) =>
    `<button data-tab="${c}" class="${btn} ${tab === c ? 'bg-olive-900 text-cream-50' : 'bg-paper text-bark-800 ring-1 ring-bark-800/10'}" aria-pressed="${tab === c}">${label}</button>`;

  app.innerHTML = `
    <header class="sticky top-0 z-20 border-b border-bark-800/10 bg-cream-50/95 backdrop-blur">
      <div class="mx-auto flex max-w-2xl items-center gap-3 px-4 py-3">
        <img src="/brand/icon-192.png" alt="" width="40" height="40" class="size-10 rounded-full" />
        <p class="flex-1 font-display text-xl font-semibold">Panel de la carta</p>
        <button data-logout class="${btnGhost} px-4 text-sm">Salir</button>
      </div>
      <nav class="mx-auto flex max-w-2xl gap-2 px-4 pb-3" aria-label="Secciones">${tabBtn('carta', 'Carta')}${tabBtn('artesanias', 'Artesanías')}</nav>
    </header>
    <main class="mx-auto max-w-2xl space-y-8 px-4 py-6 pb-24">
      <p class="rounded-2xl bg-clay-300/25 px-4 py-3 text-sm text-bark-800">Cada cambio que guardes se ve en la página en unos 2 minutos. Los códigos QR no cambian.</p>
      ${cats
        .map((c) => {
          const items = productos.filter((p) => p.category === c.id).sort((a, b) => a.sortOrder - b.sortOrder);
          return `
        <section aria-labelledby="c-${esc(c.id)}">
          <div class="mb-3 flex items-center gap-2">
            <h2 id="c-${esc(c.id)}" class="flex-1 font-display text-2xl font-semibold">${esc(c.name)}</h2>
            ${tab === 'carta' ? `<button data-edit-cat="${esc(c.id)}" class="${btnGhost} px-3 text-sm">Editar</button>` : ''}
            <button data-new="${esc(c.id)}" class="${btnGhost} px-3 text-sm">+ Nuevo</button>
          </div>
          <ul class="space-y-2">
            ${
              items.length === 0
                ? '<li class="rounded-2xl bg-paper px-4 py-3 text-sm text-bark-600">Sin productos todavía.</li>'
                : items
                    .map((p) => {
                      const img = photoUrl(p);
                      const tags = [
                        p.hidden && '<span class="rounded-full bg-bark-800 px-2 py-0.5 text-xs font-semibold text-cream-50">Oculto</span>',
                        !p.available && '<span class="rounded-full bg-stone-400/40 px-2 py-0.5 text-xs font-semibold">Agotado</span>',
                        p.featured && '<span class="rounded-full bg-clay-500/15 px-2 py-0.5 text-xs font-semibold text-clay-600">★ Recomendado</span>',
                      ]
                        .filter(Boolean)
                        .join(' ');
                      return `
              <li>
                <button data-edit="${esc(p.id)}" class="flex w-full items-center gap-3 rounded-2xl bg-paper p-2 pr-4 text-left ring-1 ring-bark-800/5 transition hover:ring-olive-700/30 ${p.hidden ? 'opacity-60' : ''}">
                  ${
                    img
                      ? `<img src="${esc(img)}" alt="" loading="lazy" class="size-14 shrink-0 rounded-xl object-cover" />`
                      : '<span class="grid size-14 shrink-0 place-items-center rounded-xl bg-cream-100 text-xs text-bark-600">Sin foto</span>'
                  }
                  <span class="min-w-0 flex-1">
                    <span class="block truncate font-medium">${esc(p.name)}</span>
                    <span class="block text-sm text-clay-600">${esc(precio(p))}</span>
                    ${tags ? `<span class="mt-1 flex flex-wrap gap-1">${tags}</span>` : ''}
                  </span>
                  <span aria-hidden="true" class="text-bark-600">›</span>
                </button>
              </li>`;
                    })
                    .join('')
            }
          </ul>
        </section>`;
        })
        .join('')}
      ${tab === 'carta' ? `<button data-new-cat class="${btnGhost} w-full">+ Nueva categoría</button>` : ''}
    </main>`;

  app.querySelectorAll<HTMLButtonElement>('[data-tab]').forEach((b) =>
    b.addEventListener('click', () => {
      tab = b.dataset['tab'] as Coleccion;
      renderList();
      window.scrollTo(0, 0);
    }),
  );
  app.querySelectorAll<HTMLButtonElement>('[data-edit]').forEach((b) =>
    b.addEventListener('click', () => renderProductForm(productos.find((p) => p.id === b.dataset['edit']) ?? null)),
  );
  app.querySelectorAll<HTMLButtonElement>('[data-new]').forEach((b) => b.addEventListener('click', () => renderProductForm(null, b.dataset['new'])));
  app.querySelectorAll<HTMLButtonElement>('[data-edit-cat]').forEach((b) =>
    b.addEventListener('click', () => renderCategoryForm(categorias.find((c) => c.id === b.dataset['editCat']) ?? null)),
  );
  app.querySelector<HTMLButtonElement>('[data-new-cat]')?.addEventListener('click', () => renderCategoryForm(null));
  $<HTMLButtonElement>('[data-logout]').addEventListener('click', async () => {
    await api.logout().catch(() => {});
    cat = null;
    app.innerHTML = '';
    showLogin();
  });
}

// ─── Formulario de producto ───────────────────────────────────────────────
function renderProductForm(p: Producto | null, categoryId?: string) {
  if (!cat) return;
  const coleccion = tab;
  const cats = [...cat[coleccion].categorias].sort((a, b) => a.sortOrder - b.sortOrder);
  const current = p ?? { id: '', name: '', priceCOP: null, category: categoryId ?? cats[0]?.id ?? '', available: true, featured: false, hidden: false, sortOrder: 0 };
  let foto: string | undefined;
  let quitarFoto = false;
  const img = p ? photoUrl(p) : null;

  app.innerHTML = `
    <header class="sticky top-0 z-20 border-b border-bark-800/10 bg-cream-50/95 backdrop-blur">
      <div class="mx-auto flex max-w-2xl items-center gap-2 px-2 py-2">
        <button data-back class="${btn} px-3" aria-label="Volver a la lista">←</button>
        <h1 class="truncate font-display text-xl font-semibold">${p ? esc(p.name) : 'Nuevo producto'}</h1>
      </div>
    </header>
    <form class="mx-auto max-w-2xl space-y-5 px-4 py-6 pb-28" novalidate>
      <div class="flex flex-wrap items-start gap-4">
        <div data-preview class="grid size-32 shrink-0 place-items-center overflow-hidden rounded-2xl bg-cream-100 text-sm text-bark-600">
          ${img ? `<img src="${esc(img)}" alt="Foto actual" class="size-full object-cover" />` : 'Sin foto'}
        </div>
        <div class="flex flex-col gap-2">
          <label class="${btnPrimary} cursor-pointer">
            <input data-file type="file" accept="image/*" class="sr-only" />
            ${img ? 'Cambiar foto' : 'Tomar o elegir foto'}
          </label>
          <button type="button" data-remove-photo class="${btnGhost}" ${img ? '' : 'hidden'}>Quitar foto</button>
          <p class="text-xs text-bark-600">Se recorta cuadrada. Mejor con buena luz y el producto al centro.</p>
        </div>
      </div>
      <label class="block font-medium">Nombre
        <input name="name" required maxlength="80" value="${esc(current.name)}" class="${field}" />
      </label>
      <label class="block font-medium">Descripción <span class="font-normal text-bark-600">(opcional)</span>
        <textarea name="description" maxlength="300" rows="3" class="${field}">${esc(current.description ?? '')}</textarea>
      </label>
      <label class="block font-medium">Precio
        <input name="priceCOP" inputmode="numeric" placeholder="Vacío = Precio en barra" value="${current.priceCOP ?? ''}" class="${field}" />
      </label>
      <label class="block font-medium">Categoría
        <select name="category" class="${field}">
          ${cats.map((c) => `<option value="${esc(c.id)}" ${c.id === current.category ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}
        </select>
      </label>
      <fieldset class="min-w-0 space-y-1 rounded-2xl bg-paper p-2 ring-1 ring-bark-800/10">
        ${[
          ['available', 'Disponible', 'Si lo desmarcas, sale como "Agotado".', current.available],
          ['featured', 'Recomendado', 'Sale con la etiqueta ★ y en el inicio.', current.featured],
          ['hidden', 'Ocultar de la página', 'No se muestra hasta que lo vuelvas a mostrar.', current.hidden],
        ]
          .map(
            ([k, label, help, on]) => `
          <label class="flex min-h-11 items-center gap-3 rounded-xl px-2 py-2">
            <input type="checkbox" name="${k}" ${on ? 'checked' : ''} class="size-6 accent-olive-900" />
            <span><span class="block font-medium">${label}</span><span class="block text-sm text-bark-600">${help}</span></span>
          </label>`,
          )
          .join('')}
      </fieldset>
      ${
        p
          ? `<div class="flex gap-2">
               <button type="button" data-move="arriba" class="${btnGhost} flex-1">↑ Subir</button>
               <button type="button" data-move="abajo" class="${btnGhost} flex-1">↓ Bajar</button>
             </div>`
          : ''
      }
      <div class="fixed inset-x-0 bottom-0 z-20 border-t border-bark-800/10 bg-cream-50/95 p-3 backdrop-blur">
        <button data-save class="${btnPrimary} mx-auto flex w-full max-w-2xl">Guardar</button>
      </div>
    </form>`;

  const form = $('form', app) as HTMLFormElement;
  const preview = $('[data-preview]', form);
  const removeBtn = $<HTMLButtonElement>('[data-remove-photo]', form);
  $('[data-back]').addEventListener('click', renderList);

  $<HTMLInputElement>('[data-file]', form).addEventListener('change', async (ev) => {
    const file = (ev.target as HTMLInputElement).files?.[0];
    if (!file) return;
    try {
      preview.textContent = 'Procesando…';
      const r = await resizeToJpeg(file);
      foto = r.base64;
      quitarFoto = false;
      preview.innerHTML = `<img src="${r.url}" alt="Foto nueva" class="size-full object-cover" />`;
      removeBtn.hidden = false;
    } catch {
      preview.textContent = 'Sin foto';
      toast('No se pudo leer esa foto. Prueba con otra o toma una nueva.', 'error');
    }
  });
  removeBtn.addEventListener('click', () => {
    foto = undefined;
    quitarFoto = true;
    preview.textContent = 'Sin foto';
    removeBtn.hidden = true;
  });

  form.querySelectorAll<HTMLButtonElement>('[data-move]').forEach((b) =>
    b.addEventListener('click', () =>
      run(async () => {
        if (!p || !cat) return;
        const dir = b.dataset['move'] as 'arriba' | 'abajo';
        await api.mover(coleccion, p.id, dir);
        const same = cat[coleccion].productos.filter((x) => x.category === p.category).sort((a, c) => a.sortOrder - c.sortOrder);
        const i = same.findIndex((x) => x.id === p.id);
        const other = same[dir === 'arriba' ? i - 1 : i + 1];
        if (other) [p.sortOrder, other.sortOrder] = [other.sortOrder, p.sortOrder];
        toast(other ? 'Orden guardado.' : 'Ya está en el borde de su categoría.');
      }, b),
    ),
  );

  form.addEventListener('submit', (ev) => {
    ev.preventDefault();
    const fd = new FormData(form);
    const producto = {
      ...(p && { id: p.id }),
      name: String(fd.get('name') ?? ''),
      description: String(fd.get('description') ?? ''),
      priceCOP: String(fd.get('priceCOP') ?? ''),
      category: String(fd.get('category') ?? ''),
      available: fd.get('available') === 'on',
      featured: fd.get('featured') === 'on',
      hidden: fd.get('hidden') === 'on',
    };
    const fotoEnviada = foto;
    const previewUrl = preview.querySelector('img')?.src;
    void run(async () => {
      const r = await api.guardarProducto({
        coleccion,
        producto,
        ...(fotoEnviada && { foto: fotoEnviada }),
        ...(quitarFoto && { quitarFoto: true }),
      });
      if (!cat) return;
      const list = cat[coleccion].productos;
      const i = list.findIndex((x) => x.id === r.producto.id);
      if (i >= 0) list[i] = r.producto;
      else list.push(r.producto);
      if (fotoEnviada && previewUrl) localPhotos.set(r.producto.id, previewUrl);
      if (quitarFoto) localPhotos.delete(r.producto.id);
      renderList();
      toast('Guardado. Se verá en la carta en unos 2 minutos.');
    }, $<HTMLButtonElement>('[data-save]', form));
  });
}

// ─── Formulario de categoría (solo carta) ─────────────────────────────────
function renderCategoryForm(c: Categoria | null) {
  if (!cat) return;
  const iconos = cat.iconos;
  app.innerHTML = `
    <header class="sticky top-0 z-20 border-b border-bark-800/10 bg-cream-50/95 backdrop-blur">
      <div class="mx-auto flex max-w-2xl items-center gap-2 px-2 py-2">
        <button data-back class="${btn} px-3" aria-label="Volver a la lista">←</button>
        <h1 class="truncate font-display text-xl font-semibold">${c ? esc(c.name) : 'Nueva categoría'}</h1>
      </div>
    </header>
    <form class="mx-auto max-w-2xl space-y-5 px-4 py-6" novalidate>
      <label class="block font-medium">Nombre
        <input name="name" required maxlength="40" value="${esc(c?.name ?? '')}" class="${field}" />
      </label>
      <label class="block font-medium">Descripción <span class="font-normal text-bark-600">(opcional)</span>
        <input name="description" maxlength="160" value="${esc(c?.description ?? '')}" class="${field}" />
      </label>
      <label class="block font-medium">Ícono
        <select name="icon" class="${field}">
          ${iconos.map((i) => `<option value="${esc(i)}" ${i === (c?.icon ?? 'coffee') ? 'selected' : ''}>${esc(i)}</option>`).join('')}
        </select>
      </label>
      <p class="text-sm text-bark-600">Una categoría sin productos visibles no aparece en la carta.</p>
      <button data-save class="${btnPrimary} w-full">Guardar</button>
    </form>`;
  const form = $('form', app) as HTMLFormElement;
  $('[data-back]').addEventListener('click', renderList);
  form.addEventListener('submit', (ev) => {
    ev.preventDefault();
    const fd = new FormData(form);
    const categoria = {
      ...(c && { id: c.id }),
      name: String(fd.get('name') ?? ''),
      description: String(fd.get('description') ?? ''),
      icon: String(fd.get('icon') ?? ''),
    };
    void run(async () => {
      const r = await api.guardarCategoria(categoria);
      if (!cat) return;
      const list = cat.carta.categorias;
      const i = list.findIndex((x) => x.id === r.categoria.id);
      if (i >= 0) list[i] = r.categoria;
      else list.push(r.categoria);
      renderList();
      toast('Categoría guardada.');
    }, $<HTMLButtonElement>('[data-save]', form));
  });
}

// ─── Inicio ───────────────────────────────────────────────────────────────
async function load() {
  app.innerHTML = '<p class="p-8 text-center text-bark-600">Cargando la carta…</p>';
  try {
    cat = await api.catalogo();
    renderList();
  } catch (e) {
    if (e instanceof ApiError && e.status === 401) return showLogin();
    app.innerHTML = `<div class="p-8 text-center"><p class="text-clay-600">${esc(e instanceof Error ? e.message : 'No se pudo cargar.')}</p>
      <button data-retry class="${btnPrimary} mt-4">Reintentar</button></div>`;
    $('[data-retry]').addEventListener('click', load);
  }
}

void load();
