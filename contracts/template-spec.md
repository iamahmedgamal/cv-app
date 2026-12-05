# Template spec v1.0.0
> **Superseded (2026-12-05) for rail contact lines:** the rail contact-line rules in the sidebar section below are superseded by `docs/RAIL_CONTACT_CLIP_SPEC_2026-12-05.md`. That spec cancels the widest-prefix break for rail contact lines (each contact is one line, clipped visually at the column edge) and the "the rail is never clipped" reading for contact lines. Everything else in this document stands.
A template is data plus layout rules over the resolved CV. Both engines implement the same spec. Not pixel-identical across engines; identical in content, order, pagination rules and extracted text.
## Manifest (`templates/<id>.json`, owned by lane G)
`{ id, name{locale:text}, columns: 1, supports:{photo, sections[], fieldRoles[]}, header:{layout:"stacked"|"photo-side"}, sectionTitle:{style:"rule"|"caps"|"bar"}, defaults:{accent, margins, fontSizeScale}, atsSafe: true }`
## Rules
1. v1: single column only. No tables, no icons as the only carrier of information, no text inside images, no text boxes floating over content.
2. Reading order in the PDF = resolved order (header, personal, sections in order). RTL locale mirrors alignment and bullets; photo moves to the start side.
3. Page: A4 or Letter, margins from tokens. Header on page 1 only.
4. Pagination: sections may split between items, never inside one item's title+subtitle+date block; keep a section title with at least its first item (no orphan titles); at least 2 lines of a bullet list together (widow/orphan control); an item may split between bullets.
5. Roles to style: title (bold), subtitle (regular), date (muted, never wraps, own isolate), body, bullet (marker on start side), tag (skills laid out inline separated by a middle dot with spaces), meta (small muted).
6. Photo: round or square, 22 mm, optional; if hidden no empty space is left.
7. Fonts by script from tokens; a run's font is chosen by script of its text (Arabic runs use the Arabic stack, Latin runs the Latin stack, same size optically).
8. PDF metadata: Title = name only, no author software strings with personal data, language tag = locale. Links (email, url) are real link annotations where the engine allows; record the result in lane A's report.
9. Minimum v1 templates (lane G): `clean-1` (stacked header, rule titles), `classic-1` (centred titles, ink rules), `compact-1` (service worker, large type, one page).

## Behaviour notes (v1.0.15)
- Findings dismissal: per CV and reversible. A dismissed finding leaves the list and the header count; "show dismissed (n)" brings it back; the header count always equals the visible list. Completeness counts filled CV fields only, so dismissals never move it. The ATS view never drops a finding because of a dismissal.
- Fit line: from the engine result only. fitLevel 0 and fitReached true shows nothing; otherwise "level N of 3" (N = fitLevel) and the margin in mm only when fitLevel >= 2; fitReached false shows the PAGE_COUNT wording.
- Icons: Material Symbols Rounded, subset of 22 names (add, auto_awesome, check, check_circle, close, cloud_off, compare_arrows, dark_mode, description, devices, download, drag_indicator, info, language, link, lock, open_in_new, palette, preview, share, upload_file, visibility). A name outside the subset renders raw ligature text; adding one means re-subsetting the font. Every platform ships its own copy of the same subset.
- Engine v14 geometry: vertical margin max(12, preset minus 4) mm plus 2.2 mm top and 1.2 mm bottom; side margin 12/16/20 mm by preset; side glyph bearing tolerance 0.5 mm in ink checks.

## PDF fonts (hard rule)
Template families stay "Noto Sans" then "Noto Naskh Arabic", then "Noto Emoji" for emoji. They resolve only to the five files in `fonts.lock.json` under `pdf` (files in `fonts-pdf/`, sha256, source URL and OFL licence recorded). No fallback: an unresolved family is a render failure. A PDF that embeds any other font is invalid.

## Fit rule (final, v1.0.22; tie-break added v1.0.48)
Every engine (web, Node, Android) implements exactly this. The comparison is against natural, never against the target.
1. Render at fit none. Call that natural.
2. Render with auto fit at the target (levels 1 to 3, stop at the first level whose page count is at most the target).
3. If auto reached the target, ship auto. When no level reaches the target and several levels share the same fewest page count below natural, the LOWEST of those levels wins (least compression is the least intrusive). Levels are compared by page count only.
4. If auto did not reach the target but its page count is lower than natural, ship auto and show the `ui.export.fitNotReached` finding (the CV is genuinely shorter).
- Level 3 is maximum compression and brings every look to one dense floor, so a look's roomier defaults cannot cost a page when the user asks for fewer pages: section and entry gaps never exceed the clean-1 values (12 pt and 7 pt), leading never exceeds the clean-1 leading (0.756 em LTR, 0.886 em RTL), the name never exceeds the clean-1 name size (24 pt LTR, 23 pt RTL), and decorative padding (card box, filled heading bar, masthead rule gap) scales to 0.3. The 1 em floor above headings still applies on top. Measured cause: H09-ar was 2 pages at level 3 on six of the new looks and 1 page on four; with the dense floor all ten reach 1 page.
5. If auto did not reach the target and its page count equals natural, ship natural at level 0 and show the `ui.export.fitNotReached` finding (compression that shortens nothing only makes the page denser).
The engine returns `{pdf, pageCount, fitLevel, fitReached, naturalPages}`. Measured on template v2.1b (hash ea19fe3cbef5), page counts at levels 0,1,2,3: `06-ar-multi-page` clean-1 is 4,4,4,4, so targets 1, 2 and 3 all ship natural at level 0 with the `ui.export.fitNotReached` finding; `H06-en-three-pages` clean-1 and classic-1 are 4,3,3,3 (target 3 reached at level 1; target 2 ships level 1 with the finding); `H06-ar-three-pages` compact-1 is 4,4,4,4 (target 2 ships natural at level 0 with the finding); `H02-ar-60-word-bullets` clean-1 is 2,2,2,2. The pre-v2.1 counts (06 at 3 pages) are void: Arabic section headings at their own larger size (section 65), role groups that never end a page and whole short sections each add height, so 06-ar does not fit 3 pages at any level. Proof script: `engine-pdf/web/fit-rule-test.mjs`.

## PDF output post-processing (v1.0.23)
Typst 0.14.2 writes `/MarkInfo <</Marked true /Suspects false>>` in every tagged PDF. It is valid (false is the default) but poppler up to 25.11 prints "Syntax Error: Suspects object is wrong type (boolean)" for it, and poppler-based pipelines (uploaders, document managers, some parsers) can reject or flag the file. It comes from Typst itself: a two-line Typst document with no template triggers it (typst/typst issue 7140, closed as a pdfinfo bug; poppler fixed the diagnostic in late 2025).
Rule for every engine (web, Node, Android): after compiling, overwrite the 15 bytes `/Suspects false` with 15 spaces, in place. The length does not change, so every xref offset stays valid, and an absent key means false. Any other change to the bytes is not allowed. Verified: poppler silent, qpdf clean, pdfium, pdf.js and mutool open it, text extraction identical. `engine-pdf/web/pdf-sanity.mjs <dir>` checks a PDF set (poppler stderr empty, qpdf clean, template hash, no `/Suspects false`) and is the gate for any PDF set handed over.
The byte patch must verify at most one occurrence and fail the render on more than one; zero occurrences is a no-op (Typst may stop emitting the key). It is never the only guard: `pdf-sanity.mjs` enforces the outcome and is what catches a real regression.

## Template rules added in v1.0.27
- Heading casing: no template may change the case of any string (no `upper`, `lower`, small caps, text-transform). The PDF text layer equals the resolved strings. `engine-pdf/web/casecheck.mjs` renders every case in all 3 templates and fails if a section title word is not present exactly as written.
- Spacing floor: a section heading and an entry heading each keep at least 1em of the body font size (at the level's body size) as separation above them, at EVERY fit level including 0. Compression may not go below it. Where the floor stops a level from reaching the target, that level simply reports reached false; the fit rule then chooses among the levels as they render.
- Template hash input: `tplhash` is an optional render input. When it is present the PDF Keywords carry `tpl-<hash>`; when it is absent the Keywords are omitted (never `tpl-none`). The hash assertion applies only where the hash was passed. Android JNI signature is render(template, data, level, fonts, tplhash).
- Fit probe: `probeFit(resolved, {target})` returns the page count for each level 0 to 3 without keeping a final PDF, plus `chosen` and `fitReached`. `chooseFit(pagesByLevel, target)` is the pure rule: first level at or below target wins (level 0 if natural already fits); otherwise the level with the fewest pages strictly below natural (lowest level on ties); otherwise level 0. A level that buys nothing is never shipped.
- PDF fonts: the engine loads fonts only from `fonts-pdf/`. A PDF may embed only the five pdf fonts. Emoji render from the bundled monochrome Noto Emoji on every platform, so a CV looks the same on web, Node and Android; the user's emoji are never removed or replaced. A code point that no bundled font covers still shows a missing glyph, and the text layer keeps the character.

## Font bundle refusal (v1.0.30, amended v1.0.31)
A render needs the five pdf fonts exactly as `fonts.lock.json` lists them. If the bundle is absent, a file is missing, or any sha256 differs, the engine must fail with a named error and produce no PDF: no fallback, no partial set, no system fonts, on every platform (web, Node, Android). A hard failure here is not a regression; it is the rule working. The Node reference engine (`FontBundleError`) also refuses when its compiler embeds any font outside the set. It looks for the bundle in CV_FONTS_DIR, then beside the engine (`fonts-pdf/` with `fonts.lock.json`), then `contracts/fonts-pdf`; a CV_FONTS_DIR that does not exist is itself an error. `engine-pdf/web/font-guard-test.mjs` proves seven cases: intact bundle renders; a missing directory, a missing file, a one-byte corruption, a replaced font, no bundle beside the engine and a glyph only a host font has all refuse.

Amended in v1.0.31. Two behaviours stay apart. (1) A bundle problem is a hard named refusal with no PDF. (2) A character that no bundle font covers is user content: it renders as a missing glyph, identically on Node, web and Android, and the render returns a warning naming the characters (`uncoveredChars`, a list of code points as strings). The UI shows the warning; export is never blocked and the text is never changed. The Node reference engine runs the same Typst WASM compiler as the web build and gets fonts only as bytes from the bundle, so no host font is visible to it. Its API is async (`renderPdf`, `probeFit`, `renderPair`); `chooseFit` stays sync. Control characters, ZWJ and variation selectors are not reported.

Text layer of uncovered characters (v1.0.34, known limit). A character that no bundle font covers renders as a missing glyph, and the PDF writer emits no text mapping for a missing glyph, so that character is not reliably in the PDF text layer: measured with U+6F22, U+5B57, U+65E5, U+0F40, U+1F701, U+2234 (some survive when adjacent to another missing glyph, most do not, none can be relied on). The user's own data is never changed; only the exported PDF's searchable text lacks them. The guarantee for these characters is the `uncoveredChars` warning, not the text layer, and the warning text tells the user to remove or replace them before exporting. Covered characters are unaffected: casecheck and the 156-render parity prove their text layer.

## Dates (v1.0.42)
The default date format is "MMM YYYY" (month name and year, from `date.mmm.1..12` in the catalog). A date line that contains RTL letters (Arabic month names, the "present" label) is ONE isolated run with dir "rtl", so it reads right to left (start date at the right). Dates without RTL letters stay one isolated "ltr" run. "MM/YYYY" and "YYYY" remain selectable.

## Page numbers, role groups and leading (v1.0.43, template v2)
- Harakat in the PDF text layer (added 1.0.63): combining marks U+064B-U+065F and U+0670 are dropped in the render
  projection, so the printed page and the text layer carry the unmarked form. Why: this compiler draws a base+mark
  cluster as a zero-width mark glyph plus the base glyph, each carrying the cluster's text, and every extractor we
  measured returns the word broken and duplicated ("حسا ًبًبا" for "حسابًا" in pdftotext). Six PDF-level repairs
  were measured on the delivered file and each left a duplicated or a missing letter, so the projection is the fix
  and not a workaround. The model, the editor and the JSON Resume export keep every mark the user typed; the export
  screen says the PDF prints without harakat. `corpus/expected/*.lines.json` holds the unmarked form for these lines.
  Gate: engine-pdf/web/markgate.mjs (no mark in the text layer, every marked word whole; MARK_PROJECTION=0 makes it fail).
- Footer: a CV of 2 or more pages prints "<label.page> k <label.pageOf> N" centred in the bottom margin of every page ("Page 2 of 3", "صفحة ٢ من ٣"). A 1-page CV prints nothing. The words come from the resolved `footer.page` and `footer.of` (catalog keys `label.page`, `label.pageOf`); the digits come from `footer.digitChars`, which follows `style.digits`. The footer sits in the margin and never changes the page count.
- Role groups: consecutive Experience items with the same employer line stay together at a page break: the first role's last lines are kept with the second role's heading, so a group is never split with the first role left alone at the bottom of a page.
- Arabic date ranges: the en dash inside a date is set in the Arabic font so the text layer keeps the range in order ("يناير 2022 – يونيو 2024" is one contiguous token sequence). Display is unchanged.
- Leading: body leading is 1.46 (clean), 1.48 (classic), 1.45 (compact) for English and about 1.57 to 1.62 for Arabic. Lines inside an entry are spaced by that leading plus the bullet gap; entry gaps keep the 1em floor plus the leading.

## v2.1 rules (contract 1.0.45)
- Default accent is ink (#141414): name, classic masthead and section rule, compact section rule. The accent stays a user option (`style.accent`); it lands on the name and on rules only. Token `docAccentDefault` carries the default; `color.accents` stays additive.
- Arabic section headings are Bold at 12 pt with a 0.8 pt rule. 12 pt is the pinned value, not a ratio: against a 9.5 pt body a 10.5 pt heading leaves almost no hierarchy, and every shipped look has rendered 12 pt since v2.1b, so the spec now describes what ships. No look changes and no page count moves. The earlier "1 pt larger" wording produced a drift between the spec and every rendered page and is retired.
- Role groups: an entry header (title, employer, date, first bullet) never ends a page; a group of roles may break between roles. Consecutive roles at the same employer print the employer once; later roles are indented 10 pt with a 1 pt hairline on the inline-start edge. This replaces the earlier "first role's last lines kept with the second role's heading" paragraph.
- Skill groups: the resolver emits `group` on tag lines; each group prints as "Label:" on its own line, then its keywords. The Arabic label is Regular, the English label Bold. Ungrouped skills form one inline list.
- Skill group import (added 1.0.49): the colon in "Label:" is presentation added by the renderer, not part of the label text. In the model the label is the bare `group` runs on the tag line, so a reader of the resolved model compares labels without a colon and groups consecutive tags that share one. A reader of PDF text must strip the trailing colon from a label line: a line whose text ends with the label colon, followed by a keyword line, is a group label, and it applies to every following tag until the next label line or the end of the section. A label line is never counted as a skill. Ungrouped tags print as one inline keyword line with no label line. The colon is the same U+003A in both scripts; the Arabic label keeps it on the logical right of the label.
- Skill group order (added 1.0.50): ungrouped tags print FIRST, as one inline keyword line with no label line; the labelled groups follow in their original order. A mixed list then round-trips: everything above the first label line is ungrouped, and each label line opens a group that runs until the next label line or the end of the section. Printing ungrouped tags last would make an importer attach them to the preceding group, which is the case 10 defect QA found. The goldens state the same text: `expectedLines` emits the ungrouped keyword line first, then for each group a "Label:" line followed by its keywords joined with two spaces around a middle dot, so `.lines.json` holds what the PDF text layer holds.
- Short sections (skills; education and languages up to 6 items) stay whole across pages.
- Footer (2+ pages only): hairline, document name at the start edge, "Page k of N" at the end edge, 7.5 pt. It is exempt from the 12 mm margin floor by name but must sit at least 8 mm from the bottom edge; everything else stays 12 mm from every edge in every margin mode. Margins are measured on ink, not on font boxes: a glyph box carries ascender and descender space around the painted glyph, so word-box measurement can read 1 to 2 mm inside the floor for large type while the ink itself sits outside it. The delivered PDF's pixels are the measure (engine-pdf/web/inkcheck.mjs).

## v3: 20 looks (contract 1.0.46)
- `tokens.templates` is the registry: ids, layout family, group (ink or colour), signature colour, geometry targets and the default photo slot, shape and size. Mapping of the shipped ids: clean-1 = single, compact-1 = compact, classic-1 = academic (centred masthead). New ids are `<layout>-1`.
- Each template carries a heading style (plain rule, centred underline, bar, tinted bar, numbered, marker); compact-1 keeps the shipped bars.
- `tokens.accentFloors`: a picked accent is refused (code `accent.contrast`) before it is saved when below 7:1 as text on paper, 7:1 for white on the accent as a fill, 3:1 for a fill against paper, 3:1 for the name and for rules.
- Photo: `personal.photo` stays an opaque blob ref; the app hands the bytes to the engine in a separate map. Optional `style.photoShape` (square, circle, rounded), `style.photoFocal` {x,y} and `style.photoSizeMm`. A photo never adds a page and never enters the text layer.
- Page strip: a CV that fits one page keeps the plain bottom margin; the footer strip is reserved only when the CV runs to 2 or more pages (two-pass typeset).
- Picker strings: `ui.tpl.*` (5) and `ui.template.name.<id>` for the new ids (17 names in the contract catalogs; the academic look keeps the name "Classic").

## Entry boxes (contract 1.0.54)
- A boxed look (cards-1) draws its frame OUTSIDE the text column: the frame is outset 7 pt on each side, so the text column keeps the same x whether or not a box is drawn, on the first page and on every continuation page. The leftmost word box therefore starts at the same position on every page of a CV, within 1.0 mm; the measure is the word box, not the ascender. Gate: `engine-pdf/web/framecheck.mjs`. Measured at template 3fcb72d428d0: 105 renders across the seven family-1 looks, worst spread 0.00 mm.
- Frame ink counts as ink for the margin floor. The cards-1 margin floor is 15 mm, so the painted frame clears 12 mm from every edge (measured 14.5 mm at the frame, 15 mm at the text) and no page may shift it: pages 2 and 3 read the same as pages 1 and 4.
- The box's vertical inset is decorative padding and scales to 0.3 at level 3 with every other decorative pad. The horizontal outset does not scale, because it is what holds the text column still.

## Look to accent mapping (contract 1.0.55)
- The renderer paints a look's structure with `style.accent` and nothing else. It never substitutes a template colour of its own, and it never reads `tokens.templates` at render time.
- A colour look therefore needs its own colour sent as `style.accent`. The app sets `style.accent` to `tokens.templates.items.<id>.colour` when the user has not picked an accent, and keeps the user's pick after that. Ink looks send `#141414`.
- Mapping today: bandcolour-1 `#1F3A5F`, twotone-1 `#5B2333`, organised-1 `#14494A`, sidebarcolour-1 `#1F4D3A`, boldheaders-1 `#2E3A45`, magazine-1 `#2B3A67`, cards-1 `#7A3B2E`, tabular-1 `#232323`, marker-1 `#4A2545`, framed-1 `#3F2E56`. Changing a look's colour is a `tokens` change, not a template edit.
- Text inside a colour fill is white, and it must clear 4.5:1 against the background it sits on. The gate is `engine-pdf/web/textcontrast.mjs`: word boxes come from the delivered PDF's text layer, colours from a 200 dpi raster, and each word is measured against the modal colour of its own row, so a word on a panel fill is measured against the fill and a word on paper against paper. The sampling box is inset 22% top and bottom, because a heading's word box contains the rule drawn under it and decoration must not stand in for glyphs. It runs every look against every template accent. Proven able to fail: Arabic headings painted #F7F7F7 fail 11 of 11 renders, and a summary painted ink on the twotone panel fails 11 of 11, both naming the word it cannot see.
- A header panel holds its text inside its own fill. Measured on the twotone panel at levels 0 to 3 with a one-line and a five-line summary, the lowest white text row sits at least 1.8 mm above the panel's bottom edge, and the panel grows with the text instead of clipping it. The bottom inset keeps a 8 pt floor at level 3, where the decorative padding otherwise scales to 0.3.
- The band panel outsets 6 pt past the text column on each side, so the panel edge lands at 12.4 mm and the text column stays at 15 mm. There is no ink-floor exemption for a full-bleed panel.

## 16. The sidebar family (sidebar-1, sidebarcolour-1) — added 1.0.57

A rail plus a main column. The rail is a second reading block, never a second column of roles.

- Geometry is a margin pair, not a single number. Start margin 14 + 58 + 8 = 80 mm, end margin 14 mm. A4 leaves the
  main column 116 mm, Letter 121.9 mm. The rail is 58 mm including 4 mm insets on all four sides, so its text width is
  50 mm; the gutter is 8 mm. The rail sits at the start margin, the gutter after it, the main column on the end side.
- The main column begins with the name and the role (a 3 pt gap between them when both are visible) and carries every
  other section. The rail carries the header's contacts, one per line with no heading over them, then the skills section,
  then the languages section, in resolved order within each group. Dates, job titles, employer lines and experience
  bullets never enter the rail. `personal` stays in the main column. No empty heading is printed and no field is repeated.
- The rail treatment is painted only where rail content exists, and only on page 1: on a continuation page the rail does
  not repeat and the main column keeps its x-position for that direction. `sidebar-1` carries a 0.6 pt ink rule on the
  rail's inline-end edge. `sidebarcolour-1` carries a solid fill in the look's own accent behind the 4 mm insets, no edge
  rule, and the fill hugs the content: it runs from the top margin to 4 mm below the last rail item, inside the page
  margin. A rail fill never bleeds to the paper edge; the 12 mm ink floor applies to it like any other mark.
- Rail typography: 8.5 pt body, 8.5 pt bold section titles, no tracking and no small caps in either script, ink on paper
  for `sidebar-1` and white on the fill for `sidebarcolour-1`. The section heading casing rule of section 41 applies: no
  template changes the case of any string.
- Vertical fit is decided from the data before layout, because the rail cannot flow to page 2. Estimated rail lines are
  29 characters per line at 8.5 pt in 50 mm for both scripts, counted over the contacts, the skills and the languages,
  plus 8 lines for a photo. Above 48 lines the skills and the languages print in the main column at their resolved
  position, the rail keeps the contacts and the photo, and the engine reports `railOverflow`. A field is never dropped
  and the rail is never clipped: a long rail moves sections, it does not lose them.
- Reading order: the main column leads the text layer and the rail's words follow it, so the name stays the first word
  of the document. A positional re-sort of the page (`pdftotext` default mode) reads the rail first in Arabic, because
  the rail sits on the reading-start edge; that is the same parser limitation recorded for `pdftotext -raw`, and it is
  what the "What an ATS sees" view must show.
- Direction is one mirror, not a per-element flip: rail on the right, gutter on its left, edge rule on the rail's left
  edge, rail text flush to its start inset, photo centred in the rail, main column on the left.
- The photo sits at the top of the rail, centred, 26 mm circle by default, 4 mm above the first contact row, and the
  standing rule holds: a photo never adds a page. Inside a fixed rail the photo shrinks to 14 mm and is then dropped and
  reported; the rail wins over the photo, never the reverse.
- A contact that is one unbroken token longer than the 50 mm rail (a long URL or email) is broken inside the rail
  column: the token is split at the widest prefix that fits and the pieces stack, each wrapped in the same link. Only
  where the line turns over changes; the characters in the text layer are untouched. Proven by H01-ar-very-long-names,
  which failed `railcheck.mjs` with a word outside both blocks before the fix and passes after it.
