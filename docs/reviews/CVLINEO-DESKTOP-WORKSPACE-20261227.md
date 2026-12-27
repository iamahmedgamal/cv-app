# Desktop workspace visual review — 2026-12-27

Source base: 8c7ea6b6f9829c543432a77eb54975a8586fc589. This change deliberately touches app chrome CSS only, plus this review and a browser QA harness. No account, sync, PDF rendering, export, data, deployment, logo artwork or application identity changes.

- Fluid desktop workspace capped at 1840px; editor/document columns balanced, increased text and action sizes.
- On 1400px+ the masthead is a single row with DOM/reading order preserved in English and Arabic, followed by status. Smaller viewports retain the existing responsive header.
- Desktop editor uses the document scroll; the preview stays sticky with its own paper scroller. Section jumps account for the sticky masthead. Long bilingual text areas stack; shorter fields can remain paired. At 1100–1279 all localized pairs stack.
- Dark preview has a neutral ink reading surface, not a new brand palette; approved mark and existing colors remain. ATS badges can wrap without truncation.

## Real local Chromium measurements

Synthetic fictional CV with an existing synthetic auth test adapter. Production target disabled; all non-loopback network requests blocked. Measured both before and after at six combinations of widths, languages and system color schemes. All six passed each time; no outside requests, app page errors or synthetic remote writes, horizontal overflow absent.

| Width | Previous workspace/editor/preview | New workspace/editor/preview |
|---|---|---|
| 2048px | 1500 / 594 / 821 | 1840 / 837 / 871 |
| 1440px | 1440 / 569 / 786 | 1440 / 656 / 683 |
| 390px | 390 / 366 / 366 | 390 / 366 / 366 |

Desktop navigation now 16px and editor inputs 16px (previous 14/15). At 2048 the paper grew from 785 to 833px; at 1440 it decreased from 750 to 645px to prioritize usable field editing, with the existing preview zoom behavior unchanged. Mobile existing geometry unchanged. Four actual desktop section-jump checks passed, with the Design section and sticky preview below the masthead.

Reproduce: in web with existing pinned dependencies, `node scripts/desktop-workspace-qa.mjs /path/to/chromium /path/to/qa-output after`. The synthetic fixture and app build are local. The headless browser preview canvas raster showed rules but not readable glyphs in **both** source versions; no claim of PDF visual fidelity or fix to this pre-existing headless QA limitation. Actual PDF generation is a separate test gate. No live Firebase/account test, no production deployment.
