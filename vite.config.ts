import { defineConfig } from 'vite';
import solidPlugin from '@solidjs/vite-plugin';

export default defineConfig({
  // Relative base works both locally and under subpaths (e.g. GitHub Pages)
  base: './',
  plugins: [solidPlugin()],
});
