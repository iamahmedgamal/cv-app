# CVLineo — Canonical identity handoff (Folio Rule v3)

![Approved identity concept board v3](references/identity-board-v3.png)

This is the existing owner-approved **CVLineo** identity, not a redesign. The board is the original concept from 25 December 2026 and explicitly is **not an app screenshot**. Keep the name Latin in both languages, and keep the technical package, authentication/storage keys and PDF engine contracts intact.

## Why it looks this way
The **Folio Rule** mark expresses editorial structure: an L-shaped vertical rule and two unequal lines with matching angled ends, like a carefully typeset résumé. It communicates ordered work, not a magic AI result. The geometry is the original vector in [`branding/assets/mark-forest.svg`](../../branding/assets/mark-forest.svg). Never redraw it, mirror it in RTL, add a checkmark, fold, sparkle, gradient, rounded-square border, or shadow. The green/ivory contrast is a restrained, readable document-oriented identity. The mark and wordmark are distinct, and a full lockup is used only where the subtitle is readable.

## Choose the correct real file
The **canonical source SVG directory** is [`branding/assets/`](../../branding/assets/). Its original SVG bytes remain untouched and are the single geometry authority. [`asset-manifest.json`](asset-manifest.json) identifies every source, exported image, actual runtime mapping, and reference with hash, dimensions where applicable, and intended use. Never recreate the logo from pixels or a text prompt.

| Use | File |
| --- | --- |
| Primary mark on paper/white | [SVG](../../branding/assets/mark-forest.svg) · [transparent PNG 512](exports/mark-forest-512.png) |
| Dark/forest background | [reverse SVG](../../branding/assets/mark-reverse.svg) · [transparent PNG 512](exports/mark-reverse-512.png) |
| Single-color ink/print | [SVG](../../branding/assets/mark-ink.svg) · [transparent PNG 512](exports/mark-ink-512.png) |
| English full lockup | [outlined SVG](../../branding/assets/wordmark-en-forest.svg) · [transparent PNG 1200](exports/wordmark-en-forest-1200.png) |
| Arabic full lockup (Latin name, Arabic descriptor) | [outlined SVG](../../branding/assets/wordmark-ar-forest.svg) · [transparent PNG 1200](exports/wordmark-ar-forest-1200.png) |
| Store icon, actual 512×512 square | [original PNG](../../store/icon-512.png) · [SVG](../../branding/assets/app-icon.svg) · [re-export PNG](exports/app-icon-512.png) |
| Favicon | [SVG](../../branding/assets/favicon.svg) · [16px PNG](exports/favicon-16.png) · [32px PNG](exports/favicon-32.png) |
| Android adaptive layers, 108dp originals | [background](../../branding/assets/adaptive-background.svg) · [foreground](../../branding/assets/adaptive-foreground.svg) · [monochrome](../../branding/assets/adaptive-monochrome.svg); 432px PNGs in [exports](exports/) for reference only |
| Store feature graphic, 1024×500 | [original SVG](../../branding/assets/store-feature-graphic.svg) · [PNG](exports/store-feature-graphic-1024.png) — concept, no live-store approval claimed |

Only two outlined full forest lockups are currently checked in. Do not assert six exist. Use the reverse mark and live theme-aware Latin name for dark chrome; no new lockup geometry. Original store icon remains opaque square with OS-controlled clipping; the re-export has exactly identical RGBA pixels. Normal use: mark 24px or above (16px minimum); clear space at least 12/80 of mark artwork; full horizontal lockup where legible. SVG is preferred for web, vectors for Android, PNG for sharing when SVG is unsupported. Actual launcher appearance on physical Samsung/other launchers still needs review.

## Components and colors
| Token | Light | Dark |
| --- | --- | --- |
| main canvas | `#F8F6EF` | `#15231F` |
| surface | `#FFFFFF` | `#1D302A` |
| ink | `#172B28` | `#F8F6EF` |
| muted | `#52635C` | `#B6C9BE` |
| action/focus | `#17483F` | `#C8DECD` |
| border (decorative only) | `#D1DAD1` | `#526A60` |
| danger | `#A12D34` | `#FFADB2` |

The authoritative original colors, sizes, and contrast data live in [`branding/tokens.json`](../../branding/tokens.json). Actual web chrome uses [`web/src/ui-theme.css`](../../web/src/ui-theme.css) and dark rules in `web/src/styles.css`. Actual Android theme uses [`Theme.kt`](../../android/app/src/main/kotlin/cv/app/Theme.kt). The existing guide's planned Inter/Noto typography is a concept, not an instruction to change the shipped files: both live UI implementations use the same tracked **IBM Plex Sans Arabic Regular/Bold** for AR/EN. Outlined logo type is fixed vector artwork. The independent PDF Noto fonts and layout contract must not change. Use English digits in both languages, preserve local Arabic line spacing and LTR name isolation.

Product first: one visible task hierarchy per screen; headings 28/20, body 16, label 14, secondary 12; spacing 4/8/12/16/24/32/48; 16dp mobile margins; calm document surfaces, buttons around 6dp radius, panels around 8dp, preview white paper with 2dp corners. 48dp target, keyboard focus, contrast ≥4.5:1 for ordinary text and 3:1 meaningful control boundaries; no color-only status. No filler cards, generic gradient/AI illustrations, decorative motion, fake progress, or hard-coded heights that clip at 320dp/200% fonts. Preserve page counts, preview/export layout and locked contracts. Motion 120/180ms without bounce, reduced-motion honored. Distinguish real PDF visual rendering from logical ATS text parsing; never promise hiring outcomes.

## Real reference captures (not release screenshots)
The following were captured 26 December 2026 from actual running source in isolated synthetic QA. The web cases use a **synthetic auth seam and fictional data** (the `example.invalid` account is not a person; the displayed sync state is mock), real Typst WASM preview. The native contact sheet is an earlier actual emulator build and not proof of current APK run; includes visible QA names and fictional contents. They are **reference evidence, not campaign material**, not an instruction to reproduce older layout bugs, and not a production feature claim. Use these to assess identity alignment and AR/EN direction; any later UX change should be checked at 320dp / large font / light-dark-system.

- [AR mobile light editor 320×700](references/web-ar-320-light-editor.png)
- [AR mobile dark real PDF preview 390×844](references/web-ar-390-dark-preview.png)
- [EN desktop editor 1440×900](references/web-en-1440-light-editor.png)
- [EN mobile template controls 320×700](references/web-en-320-template.png)
- [Earlier Android actual synthetic QA contact sheet](references/native-previous-qa-contact-sheet.jpg)

Runtime logo mappings stay exactly the same: `web/public/brand/*.svg` and favicon are byte-equal to canonical SVGs, Android launcher vector paths match the canonical mark geometry, adaptive v26/v33 foreground/background/monochrome resources remain unchanged, existing store icon retained. View assets rather than reconstructing them. Run `node scripts/check-brand.mjs` plus `node docs/brand/check.mjs`. For PNG refresh only, run `bash docs/brand/export-assets.sh` using Inkscape (1.4 was used here); other renderer versions may produce different bytes, so review/refresh the manifest only after pixel checks. This checkpoint adds reference assets and docs only; it does not claim a publish, live provider, new brand approval, or new native UX runtime result.

Original full brand rationale: [`branding/BRAND-GUIDE.md`](../../branding/BRAND-GUIDE.md). Source baseline remote `be569382808073cde7571139062d59014dfaddca`, tree `a3a0be218f7cd5d12b4bbbe2ffb5f7bc77ea0e7c`.
