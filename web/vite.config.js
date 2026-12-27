import { defineConfig } from 'vite';
import { selectFirebaseBuild } from './src/firebase-target.js';
import { productionFirebaseConfig } from './config/firebase-production.js';

// The resolver is generated from contracts/reference/resolve.mjs, which lives one level above this package, so the
// dev server has to be allowed to read outside its own root. The build reads it once and inlines it.
//
// Two pages: the site's front door (index.html) and the editor (app.html). They are separate entries so a visitor who
// only reads the landing page never downloads the Typst engine, which is the heaviest thing in the build.
export default defineConfig({
  base: './',
  define: { __CV_FIREBASE_BUILD__: JSON.stringify(selectFirebaseBuild(process.env, productionFirebaseConfig)) },
  server: { fs: { allow: ['..'] } },
  build: {
    target: 'es2022',
    assetsInlineLimit: 0,
    chunkSizeWarningLimit: 4096,
    rollupOptions: {
      input: {
        main: new URL('./index.html', import.meta.url).pathname,
        app: new URL('./app.html', import.meta.url).pathname,
      },
    },
  },
});
