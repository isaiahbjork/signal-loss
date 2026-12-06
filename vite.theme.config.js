// Builds the same storefront JS as one IIFE for the Shopify theme (theme/assets/signal-loss.js).
import { defineConfig } from 'vite';
import { resolve } from 'node:path';
export default defineConfig({
  build: {
    outDir: resolve(import.meta.dirname, 'theme/assets'),
    emptyOutDir: false,
    lib: { entry: resolve(import.meta.dirname, 'storefront/src/js/main.js'), name: 'SignalLoss', formats: ['iife'], fileName: () => 'signal-loss.js' },
    rollupOptions: { output: { inlineDynamicImports: true } },
  },
});
