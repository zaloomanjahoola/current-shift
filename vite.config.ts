import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  server: { port: 5230, strictPort: true },
  build: { chunkSizeWarningLimit: 2500, assetsInlineLimit: 1_000_000, cssCodeSplit: false, rolldownOptions: { output: { codeSplitting: false } } },
});
