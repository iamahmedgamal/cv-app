# The web editor

The same document, the same resolver, the same template the Android app prints with, run in the browser.

- `src/resolve.generated.js` is generated from `contracts/reference/resolve.mjs` by `node scripts/make-web-resolver.mjs`
  (only the file-system header changes: catalogs and tokens become JSON imports). `--check` fails when it is stale.
- `src/engine.js` compiles `public/template.typ` with the Typst WebAssembly compiler and the fonts in `public/fonts`,
  which are the same files the app ships. The preview draws the vector artifact into canvases; the download compiles
  the PDF from the same resolved document.
- `src/brand.js` holds the product name and nothing else does. It is a working name until a real one is chosen.
- `scripts/shoot.mjs` loads the built site in headless Chrome with a document already in storage and writes screenshots,
  so a blank or mis-sized preview is caught by pixels rather than by a green build.

    npm install
    CV_WEB_TARGET=disabled npm run build  # local QA only; account connection disabled
    node scripts/shoot.mjs http://localhost:4173/ /tmp/shots <doc.json>
