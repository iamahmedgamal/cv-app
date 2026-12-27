# CVLineo Web template visual assets — review candidate

Base: 3711fbb212b4b474ffd82697b16a7abbdc81b6ec. No app/engine/contracts, auth, sync, AI, billing, deployment or private profile changes.

- Added 14 original WebP atlases for six templates, seven registered layout-version/look combinations, both print languages. Generated 84 actual fictional one-page PDFs using the pinned Web rendering path, rather than manufactured CSS bars. Rasterization at 360px, 255x360 tiles in each 765x720 atlas. Generator validates derivative metadata and extracted fictional email, records source/layout and image hashes.
- Picker displays the actual layout atlas matching print language (not UI language), version, and look; unknown routes display no misleading sample. Actual selected document remains the separate live preview. Keyboard focus is restored and selection state is explicit.
- Six custom outline SVGs for document, application, letter, import, download, check. Text labels are retained. Desktop thumbnails 124x175px, narrow thumbnails 94x133px (+ responsive label and toolbar spacing). Actual render busy state drives a short transition and status indicator; reduced-motion disables these animations and smooth scrolling.
- Actual local browser checks with fictional CV: before 4/4 + after 4/4 at 1440 EN/light, 1440 AR/dark, 390 EN/dark, 320 AR/light. No external requests or personal data. Actual thumbnail loads and canvas visible, keyboard focus, selected template persistence, version/look route, render busy lifecycle and reduced-motion verified. Official font preparation precedes browser QA; blank glyphs seen in earlier incomplete headless harness were not a renderer diagnosis.
- This is a review branch, not a deployment or Android build. The previous staging authentication and export flows are unchanged, and AI remains disabled.

Reproduce: run the standard Web build preparation, then `node scripts/render-template-atlases.mjs` and `node --test scripts/template-thumbnail-check.mjs`; see the scripts for local browser/fixture options.
