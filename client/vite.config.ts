import { defineConfig } from 'vite';

export default defineConfig({
  // La page sait de quelle version elle est (src/version.ts).
  envPrefix: ['VITE_', 'FILOU_VERSION'],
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
