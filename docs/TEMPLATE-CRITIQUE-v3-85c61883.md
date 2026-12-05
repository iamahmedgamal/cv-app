# v3 templates — four-pass critique (designer, HR Gulf/Egypt, Arabic typographer, ATS)

Ten layouts, each rendered in Arabic and English, each with a plain and a photo variant:
40 documents, all one page, all built from the same sample CV.

Build: `templates/proto-v3/build.mjs` → `out/*.html|pdf|png`. Sheets: `templates/proto-v3/sheet.sh <layout>` → `/downloads/G-v3-<layout>.png`.

## Layouts and where each idea came from

| # | layout | taken from | photo slot | ATS default |
|---|---|---|---|---|
| 1 | single | Enhancv single column, our v2.1 clean-1 | header-end, square 22mm | plain |
| 2 | sidebar | Novoresume / Resume.io two column | sidebar-top, circle 26mm | plain |
| 3 | band | Canva "modern" tinted header band | band-inline-start, square 24mm | plain |
| 4 | timeline | Zety date rail | header-end, square 20mm | plain |
| 5 | minimal | Swiss type-only CVs, Canva minimal | header-end, square 18mm | plain |
| 6 | executive | Executive search formats, tracked caps | header-end, square 24mm | plain |
| 7 | creative | Canva creative / grey block header | header-start, circle 24mm | plain |
| 8 | compact | dense agency CVs, two-page-in-one | header-end, square 18mm | plain |
| 9 | academic | academic CV, centred masthead, ModernCV | header-center, square 20mm | plain |
| 10 | institutional | Europass structure, centred masthead + rules | header-center, square 24mm | plain |

Every layout's plain variant is the default. The photo is a user toggle, never the default.

## Pass 1 — designer

Took: one accent only (ink `#141414`, user-selectable), section headings on the same ink, rules at 0.5–1.2pt in `#D6D6D6` except where a heavy rule is the point (compact, executive, institutional masthead). Body 10–10.5pt, leading 1.42–1.55. Ten layouts differ in structure, not in decoration: header shape, column count, rule weight, date placement, density. No gradients, no icons, no colour blocks except two neutral greys (`#F2F2F2` band, `#EDEDED` photo bed).
Skipped: side-bar shading with colour, progress bars for skills (unreadable when printed, meaningless to a recruiter), skill dots, "infographic" timelines.
Fixed after looking: bullet glyph was printing as literal `\u2022` (invalid CSS escape) — now a real `•`; sidebar rail now carries the contacts (they were floating in the main column and left the rail empty at the top); header is a flex row so a photo sits beside the text instead of stacking above it; sample content lengthened so each layout is tested near a page full.

## Pass 2 — HR, Gulf and Egypt

Took: name at 19–26pt so it is the first thing seen; role line directly under it with city; dates right-aligned in Latin layouts and left-of-rule in the timeline layout; employer on its own line at 12.63:1; three to four bullets per role; skills as plain labels. Photo optional, because Egyptian and Gulf employers often expect one and European ATS screening often penalises one — the user decides, the default is no photo.
Skipped: marital status, nationality, religion, date of birth fields (removed from the sample, not just hidden), "references available on request".
Fixed after looking: continuation roles were reading as new employers — now indented behind a 1pt hairline bracket with the role in regular weight.

## Pass 3 — Arabic typographer

Took: Noto Naskh Arabic for Arabic runs, Noto Sans for Latin runs inside an Arabic document (`<bdi dir="ltr">` now sets the Latin family, so an email address is never set in Naskh's Latin); headings one point larger than the Latin equivalent with a 0.8pt rule; Bold section headings; dates as `MMM YYYY` with Arabic month names in a single right-to-left run; the whole layout mirrors (rail to the right, band mirrored, timeline rail on the right, photo corner flips).
Skipped: letter-spacing and small-caps in Arabic — both are Latin devices; Arabic joins, so tracking only opens gaps between joined letters.
Fixed after looking: the Arabic override sat above the `.l-*` rules in the sheet and lost the cascade, so minimal, executive, academic and institutional were still tracking Arabic headings at 0.06–0.09em. The override is now the last rule in the stylesheet.

## Pass 4 — ATS (measured on the PDFs, not on the CSS)

- Fonts: 2 embedded subset CID TrueType fonts per English document (Noto Sans Regular + Bold), 3 in Arabic (Naskh Regular + Bold, Noto Sans Regular). No Type 3, no unembedded font, in all 40 documents.
- Raw text order: the name is the first line of the extracted text in all ten layouts. The sidebar layout used to open with the rail's email and phone because the rail came first in the DOM; the main column now comes first and grid placement keeps the rail on the start side.
- Section order survives extraction; headings extract as text, not as images.
- Arabic bidi: 36 LRE / 34 RLE / 70 PDF per document (sidebar 38/39/77, timeline 36/38/74). For comparison the shipped one-page Arabic template is 35/27/62 and v2.1 was ~23/26/50 per page. Word order in `pdftotext -layout` is correct; `-raw` reverses Arabic word order, which is a parser limitation to show in the "What an ATS sees" view rather than a defect to fix.
- No text-transform, no letter-spacing in Arabic, no columns that split a sentence in the text layer (the sidebar's rail is a real reading block, so its lines stay whole).

## Spec changes for v3 (append to TEMPLATE-SPEC)

1. Photo: optional in all ten layouts, plain is the default. Slot tokens `header-start`, `header-end`, `header-center`, `sidebar-top`, `band-inline-start`. Square or circle crop, 18–26mm. Centred mastheads place the photo in the header's inline-end corner and the header box carries `min-height` = photo + 4mm so the photo never crosses the masthead rule. Full field list in `TEMPLATE-PHOTO-CONTRACT.md`.
2. Accent: default `#141414` (ink) in every layout; the accent lands only on the name and rules, never on body text; user-selectable colour with ink as the default.
3. Arabic: no letter-spacing, no small-caps, Latin runs in Noto Sans, headings Bold +1pt with a 0.8pt rule, dates one rtl run with Arabic month names from the document catalog.
4. Density per layout is fixed by the geometry table in `build.mjs` (`GEOM`): margins 14–22mm, body 10–10.5pt, leading 1.42–1.55, entry gap 8–13pt, section gap 9–16pt.
5. Every layout keeps its entries whole across a page break (`break-after:avoid` on the role row and employer line) and lets groups break.

---

# Addendum: the nine expressive layouts (v4 set)

Added on Ahmed's note that the ten read too alike. Same four passes, same measurement method.

## Designer

Took: nine genuinely different silhouettes rather than nine palettes. A label gutter, a colour band, a
colour rail, filled heading bars, a tall colour panel with the summary inside it, an oversized
editorial name with numbered sections, boxed entries, a date label column, and marker squares. Each
one changes where the eye lands first, not just the ink.
Skipped: gradients, shadows, icon sets, rounded-corner cards with drop shadows, any colour behind body
text, and colour used as the only signal for anything.
Changed after looking: `twotone` started as a shorter navy band and was indistinguishable from
`bandcolour` in the grid, so it became a tall burgundy panel with the summary led under it at +1pt.
`magazine` put the photo above its 32pt name and pushed itself to two pages; the photo now hangs in
the masthead corner and it is one page.

## HR, Gulf and Egypt

Took: colour as structure. A recruiter can see the sections at a glance in `boldheaders`, `organised`
and `marker` without reading a word. `sidebarcolour` keeps the Gulf expectation of contacts and
languages in a side rail while the roles stay in one clean column. Every one of the nine prints
legibly in black and white, which matters because CVs get printed and photocopied.
Skipped: colour-coded skills, rating bars, and any layout where the photo is mandatory.

## Arabic typographer

Took: the colour blocks mirror with the layout, so the rail moves to the right in `sidebarcolour`, the
band photo to the right edge in `bandcolour`, the numbers to the right gutter in `magazine`, the date
column to the right in `tabular`. White Arabic text on a dark fill is set in Naskh at the same sizes
as the ink layouts; the tracking override still sits last in the sheet, so `organised`'s 0.02em and
`marker`'s heading rules do not reach Arabic.
Checked: the 2pt rules in `marker` and the 2.5pt edges in `cards` sit clear of Arabic descenders at
10.5pt.

## ATS

Measured on the nine rendered PDFs, both scripts: no Type 3, no unembedded font, name first in raw
extraction in all nine, Arabic name first under layout extraction, bidi controls 36-41 LRE / 32-40
RLE / 68-81 PDF, and every document one page. `sidebarcolour` keeps the main column first in the DOM
like `sidebar`, so the rail never opens the text layer.

## Review round on the twenty (final)

The passes above were repeated over all twenty after the twentieth look and the picker existed. Five
defects were found and fixed, all recorded with measurements in `TEMPLATE-SPEC-v3.md` section 10:
two layouts leaked the header to the end of the text layer because a positioned header paints last;
the centred mastheads put the photo on the wrong side; `magazine` grew a second page when a photo was
added; four layouts read half-empty at 59.9-71.0% page fill and were opened up to 68.5-76.6%; and
`framed`'s first frame crossed the name and is now a bordered block hung into the margin.

Final state: 80 documents, all one A4 page, no Type 3 font, nothing unembedded, name first in the
text layer in all 40 plain documents, Arabic bidi 36-41 LRE / 32-40 RLE / 68-81 PDF, white on colour
8.43:1 to 15.72:1.
