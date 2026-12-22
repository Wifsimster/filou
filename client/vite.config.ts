import { defineConfig } from 'vite';

export default defineConfig({
  server: {
    port: 5317,
    proxy: { '/api': 'http://127.0.0.1:3717' },
  },
  build: {
    target: 'es2023',
    // Three.js pèse à lui seul plus que la limite par défaut.
    chunkSizeWarningLimit: 1600,
  },
});
