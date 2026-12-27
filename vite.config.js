import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import serviceWorker from './scripts/vite-plugin-sw.mjs';

// Relative base so the built site works whether it's served from a domain root
// or a sub-path (e.g. GitHub Pages project pages).
export default defineConfig({
  base: './',
  plugins: [react(), serviceWorker()],
});
