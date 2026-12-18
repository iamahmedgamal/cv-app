# Sira — سيرة · Brand

The identity for the CV product: an editorial, printed-page identity — warm
paper, black ink, one brick-red accent, rules instead of boxes. It should
look like a well-set document, because the product makes documents. Nothing
about it should read as generated: no purple gradients, no glass panels, no
glowing blobs, no rounded card soup, no stock illustration.

## The name

**Sira** (Arabic: **سيرة**), pronounced **SEE-rah**.

- From «سيرة ذاتية» — curriculum vitae. *Sira* is the Arabic word for a life
  story, so the name says what the product holds: the story of a working
  life, set down properly.
- Four letters, spelled as it sounds. A non-Arabic speaker reads it correctly
  on first sight, and an Arabic speaker hears their own word. That is the
  whole global test: one name, both scripts, no translation and no
  transliteration puzzle.
- It is a word, not an acronym and not a compound ("CV-something"), so it can
  grow past the editor — cover letters, tracking, whatever comes next —
  without the name going stale.

### Availability — not checked, not claimed

Sira is a **proposed** name. Trademark, domain, app-store name and social
handle availability have **not** been verified, and nothing in this repo
claims otherwise. Before publishing under it, someone must check, at minimum:

1. Trademark registers in the markets that matter (Egypt first, then the
   Gulf, EU and US) for software/CV services.
2. Domain availability for the exact name and obvious compounds.
3. Google Play and App Store name availability.
4. Social handles.

If a check fails, the name changes in exactly two places —
`web/src/brand.js` and `app-name.json` — and the identity below survives the
rename, because it is built on paper and ink, not on the letters.

## The wordmark

Type alone. The name set in the serif display face, bold, closed by a small
**brick-red square full stop**:

- English: `Sira` + square. Arabic: `سيرة` + square (the square falls on the
  left, where an Arabic sentence ends).
- One script per surface, always: Arabic pages print «سيرة», English pages
  print "Sira". Never both side by side, never "Sira سيرة" as a lockup.
- Clear space around the wordmark: at least the height of the square on every
  side, more where the layout allows.
- Minimum size: 16 px on screen for the name; below that, use the name as
  plain text without the square.
- Never: stretch or condense it, outline it, put it on a gradient, recolour
  the square, add a tagline inside the lockup, or set it in a rounded/geometric
  sans. The square is the only ornament and it stays square.

There is no pictorial logo. If an app icon is needed, it is the wordmark (or
the single letter س / S) in ink on paper with the red square — set as type,
not drawn as a mascot, document clip-art or sparkle.

## Colour

| Role | Value | Use |
| --- | --- | --- |
| Paper | `#FAF6EF` | Page ground. Warm, like uncoated stock — never blue-white. |
| Sheet | `#FFFDF8` | A sheet laid on the paper (hover states, raised rows). |
| Ink | `#1C1A17` | Text, masthead rule, buttons, the one dark band. |
| Muted ink | `#5C554B` | Secondary text. Still ink, just quieter. |
| Rule | `#DDD2BF` | Hairlines between entries. |
| Brick | `#A63A24` | The accent: the square, entry numbers, focus outline. |
| Brick, dark | `#8F2F1D` | Accent text and hover states on paper. |

Measured contrast on paper: ink 16.1:1, muted ink 6.8:1, brick 6.0:1,
brick-dark 7.5:1 — all pass WCAG AA for body text. Paper on ink is 16.1:1.

Rules:

- Brick is an accent, not a surface. If a screen is more than a few percent
  red, it is wrong. It marks the name, numbers an index, and shows state
  (hover, focus) — it does not fill panels.
- No gradients anywhere. Flat ink on flat paper.
- No glass: no translucency, no backdrop blur. The sticky masthead is solid
  paper over a hairline.
- No drop shadows. Separation comes from rules (hairline, heavy rule, double
  rule), the way print does it.
- Corners are square or nearly so (2 px on buttons at most). Pills and
  16 px-radius cards belong to a different product.

## Type

System faces only — no webfont download, so the page never waits on a font
and works offline.

- **Display** (wordmark, headings): Georgia, "Times New Roman",
  "Noto Naskh Arabic", Amiri, serif. Per-character fallback means Latin is
  set in Georgia and Arabic in a Naskh face on the same line of CSS.
- **Text** (body, buttons, labels): "Noto Sans", "Noto Sans Arabic",
  system-ui, "Segoe UI", sans-serif.
- Arabic body copy is Modern Standard Arabic, never dialect, with generous
  line-height (1.75–1.8) — Arabic needs the air.
- Kickers and entry numbers are small, bold, letter-spaced; uppercase only in
  English (Arabic has no case and letter-spacing breaks its joins, so Arabic
  kickers keep normal spacing).

## Layout habits

- A heavy ink rule over the masthead, hairlines between index entries, a
  double rule over the footer colophon. Rules carry the structure.
- Features are a numbered index (01, 02, … in brick), not cards.
- One ink band per page at most, for the single message that must land
  (on the landing page: your data stays with you).
- Buttons are ink blocks; the secondary action is an outlined block on paper.
  Hover turns brick-dark. Focus is a 2 px brick outline, always visible.

## Voice

- Arabic: فصحى واضحة، جمل قصيرة، بلا مبالغة. English: plain, exact, no
  marketing inflation. Both say the same thing; neither is a summary of the
  other.
- The free/no-account fact is stated plainly wherever a download is offered:
  downloading is free, an account is only for sync. Never a pay-to-download
  trap, never implied.
- Claims stay inside what the product does today (six templates, import with
  review, PDF/Word export, tracker, cover letter). No invented numbers.

## Where the name lives

- `web/src/brand.js` — `APP_NAME` ("Sira"), `APP_NAME_AR` («سيرة»),
  `APP_PRONUNCIATION` ("SEE-rah"). The landing page and the editor read the
  name from here.
- `app-name.json` — the same name for artwork, store listing and the privacy
  page generator.
- Android: `Brand.kt` (`NAME` / `NAME_AR` / `PRONUNCIATION`), the launcher
  label in `res/values/strings.xml` ("Sira") and `res/values-ar/strings.xml`
  («سيرة»), the launcher icon in `res/drawable/ic_launcher.xml` (the letter
  S in ink on paper with the brick square), and `ui.app.name` in the string
  catalogs.

## Not yet renamed (follow-ups, outside the landing change)

These still carry the old names and must be swept before publishing as Sira:

- `web/public/privacy.html` — still "Rafeeq CV"; regenerate from
  `app-name.json`.
- `web/public/favicon.svg` — still the old teal document glyph; replace with
  the ink-on-paper wordmark letter and red square.
- `web/src/styles.css` — the editor interior still uses the old neutral
  palette; bring it onto paper/ink/brick so the editor and the front door
  match.
- `web/src/app.js` / `web/src/studio.js` — backup-file messages still say
  "CV Studio backup". Decide deliberately: the backup *format* name may need
  to stay for compatibility with files users already hold, even if the
  product name in the message changes.
- Android store listing (the app name, launcher label and icon in code are
  Sira / سيرة; nothing has been built, installed or photographed on a device
  yet, and the listing itself is not written).
