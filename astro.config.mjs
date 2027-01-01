// @ts-check
import { defineConfig } from 'astro/config';
import tailwindcss from '@tailwindcss/vite';
import sitemap from '@astrojs/sitemap';

export default defineConfig({
  site: 'https://cantaroarte.com',
  // /menu.html → Cloudflare Pages sirve /menu sin redirección (la URL del QR queda limpia).
  trailingSlash: 'never',
  build: { format: 'file' },
  // El panel /admin no va al sitemap.
  integrations: [sitemap({ filter: (page) => !page.includes('/admin') })],
  vite: { plugins: [tailwindcss()] },
});
