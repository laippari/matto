import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Suhteelliset polut, jotta käännös toimii mistä tahansa alihakemistosta.
export default defineConfig({
  base: './',
  plugins: [react()],
  build: { target: 'es2022', chunkSizeWarningLimit: 1200, modulePreload: { polyfill: false } },
  server: { host: true },
});
