import { defineConfig } from 'vite';

export default defineConfig({
  server: { host: true },
  // Three.js alone weighs ~550 kB: that is expected for a 3D game.
  build: { target: 'es2022', chunkSizeWarningLimit: 900 },
});
