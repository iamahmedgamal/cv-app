import { defineConfig } from 'vite';

// The resolver is generated from contracts/reference/resolve.mjs, which lives one level above this package, so the
// dev server has to be allowed to read outside its own root. The build reads it once and inlines it.
export default defineConfig({
  base: './',
  server: { fs: { allow: ['..'] } },
  build: {
    target: 'es2022',
    assetsInlineLimit: 0,
    chunkSizeWarningLimit: 4096,
  },
});
