# CVLineo — website deployment

The app is live at **https://cv-studio-0i4.pages.dev/** (landing) and **/app** (the editor), on Cloudflare Pages, free
plan, no custom domain and nothing paid. The existing hostname and Cloudflare project remain unchanged; the new CVLineo branding is source-only until the owner deploys the build.

## Deploy

```bash
cd web
CV_WEB_TARGET=production npm run build           # explicit; only the existing production origin may initialize Firebase
CLOUDFLARE_API_TOKEN=… CLOUDFLARE_ACCOUNT_ID=… \
  ./node_modules/.bin/wrangler pages deploy dist --project-name=cv-studio --branch=main
```

The token is the vault entry "Cloudflare (ahmedgamalhq) API token"; read it with `tools vault write-file` rather than
pasting it anywhere. The account id is in every dashboard URL; it is not a secret, but it is not in this repo either.
`--branch=main` is what makes a deployment the production one; without it you get a preview URL that nobody bookmarks.

## What the live site proved, and how

- `https://cv-studio-0i4.pages.dev/` and `/app` return the built pages (Pages serves `app.html` as `/app`).
- The editor renders a page in a real browser: one canvas, status "1 page", and the 10.8 MB wasm engine loads from the
  same origin. That is the check that matters, because a static host that serves the HTML but not the engine looks fine
  until the preview stays blank.
- Both screenshots are in the handover for the evening of 13–14 December 2026.

## What a deploy does not prove

- Nothing about Android.
- The importer's text-layer loss is fixed in the shipped worker (see IMPORT-TEXT-LAYER.md). The live site serves the
  patched worker; `curl` the asset named in `dist/assets/` and look for the `PDFJS-TEXT-FIX` marker if you need to
  confirm which copy is live.
- The product name on the link is the working name in `web/src/brand.js`. Changing it changes the site, not the URL: the
  pages.dev subdomain is fixed to the project name.
