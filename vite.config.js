import { defineConfig } from 'vite';
import { resolve } from 'node:path';
import fs from 'node:fs';
const root = resolve(import.meta.dirname, 'storefront');
const pages = [...fs.readdirSync(root).filter((f) => f.endsWith('.html')), ...fs.readdirSync(resolve(root, 'products')).map((f) => `products/${f}`)];
export default defineConfig({
  root,
  base: '/signal-loss/',
  build: {
    outDir: resolve(import.meta.dirname, 'dist'),
    emptyOutDir: true,
    modulePreload: { polyfill: false },
    rollupOptions: { input: Object.fromEntries(pages.map((p) => [p.replace(/\.html$/, '').replace('/', '-'), resolve(root, p)])) },
  },
});
