# Template spec v3 — ten layouts, Arabic and English, optional photo

Supersedes `TEMPLATE-SPEC-v2.md` for the ten v3 layouts. The v2 rules that are not repeated here
still apply: ink body, real bullet glyphs, no text-transform, no colour on body text, whole entries
across page breaks, headings that never end a page.

Reference build: `templates/proto-v3/build.mjs`. Every number below is the value the reference build
renders with; the rendered page is the artifact that ships.

## 1. The ten layouts

| # | id | structure | photo slot | shape | size |
|---|---|---|---|---|---|
| 1 | `single` | one column, 0.6pt rule under each heading | `header-end` | square | 22mm |
| 2 | `sidebar` | 58mm rail (contacts, skills, languages) + main column | `sidebar-top` | circle | 26mm |
| 3 | `band` | full-width `#F2F2F2` header band, name and contacts inside it | `band-inline-start` | square | 24mm |
| 4 | `timeline` | 26mm date rail with hairline, roles in the main column | `header-end` | square | 20mm |
| 5 | `minimal` | one column, wide margins, no rules, type-led | `header-end` | square | 18mm |
| 6 | `executive` | tracked caps, rule above each heading, name first | `header-end` | square | 24mm |
| 7 | `creative` | one neutral block holding the header, single text column | `header-start` | circle | 24mm |
| 8 | `compact` | densest setting, 1pt rule under each heading | `header-end` | square | 18mm |
| 9 | `academic` | centred masthead, caps headings, publication rhythm | `header-center` (header corner) | square | 20mm |
| 10 | `institutional` | Europass-style centred masthead, tinted heading bars | `header-center` (header corner) | square | 20mm |

## 2. Geometry (pt, mm)

| id | margin | body | leading | name | role | contact | section | entry gap | section gap | bullet gap |
|---|---|---|---|---|---|---|---|---|---|---|
| single | 15mm | 10.5 | 1.47 | 24 | 10 | 8.5 | 9.5 | 10.5 | 12 | 2.6 |
| sidebar | 14mm | 10 | 1.45 | 21 | 9.5 | 8.5 | 9.5 | 9 | 10 | 2.2 |
| band | 15mm | 10.5 | 1.47 | 23 | 10 | 8.5 | 9.5 | 10.5 | 12 | 2.6 |
| timeline | 16mm | 10 | 1.45 | 22 | 10 | 8.5 | 9.5 | 11 | 12 | 2.4 |
| minimal | 22mm | 10.5 | 1.55 | 22 | 10 | 8.5 | 9.5 | 13 | 16 | 3 |
| executive | 18mm | 10.5 | 1.5 | 26 | 10 | 8.5 | 9.5 | 12 | 14 | 2.8 |
| creative | 15mm | 10.5 | 1.47 | 23 | 10 | 8.5 | 9.5 | 10.5 | 12 | 2.6 |
| compact | 14mm | 10 | 1.42 | 19 | 9 | 8 | 9 | 8 | 9 | 1.8 |
| academic | 20mm | 10.5 | 1.5 | 20 | 10 | 9 | 9.5 | 10 | 12 | 2.4 |
| institutional | 18mm | 10 | 1.5 | 20 | 10 | 9 | 9 | 10 | 11 | 2.4 |

Page box is A4 with a bottom margin of the layout margin plus 9mm, reserved for the page footer.

## 3. Photo

Optional on every layout, plain is the default. Contract page: `TEMPLATE-PHOTO-CONTRACT.md`.
Slot tokens: `header-start`, `header-end`, `header-center`, `sidebar-top`, `band-inline-start`.
Crop is square or circle only, printed from at least 300dpi source. The placeholder is a neutral
silhouette, never a real person's photo.

Two engine requirements:

- Adding a photo must never change the page count. On the two centred mastheads the photo sits in
  the header's inline-end corner and the header box carries `min-height` = photo + 4mm, so the photo
  clears the masthead rule without pushing content.
- The photo mirrors with the layout: corner photo to the left in Arabic, band photo on the right
  edge, sidebar photo at the top of the right-hand rail.

## 4. Accent

Default `#141414` (ink) in every layout. The accent may land on the name and on rules only, never on
body text, contact lines, dates or headings. It stays user-selectable with ink as the default, and
the picker needs floors: 3:1 for the name, 3:1 for rules, with the UI saying so rather than accepting
a value below them. Contrast of the ink defaults, measured: name 18.42:1, role 18.42:1, headings
18.42:1, contact 12.63:1, employer 12.63:1, dates 8.86:1, separators 8.86:1, footer 7.23:1, bullet
5.33:1.

## 5. Arabic

- No letter-spacing and no small-caps anywhere in an Arabic document. The override is the last rule
  in the stylesheet, so a per-layout tracking rule cannot win over it.
- Latin runs inside an Arabic document (email, phone, profile URL) are set in Noto Sans, wrapped
  `bdi dir="ltr"`; Arabic runs are set in Noto Naskh Arabic.
- Headings are Bold, one point larger than the Latin equivalent, with a 0.8pt rule.
- Dates are one right-to-left run, `MMM YYYY` with Arabic month names from the document catalog
  (`contracts/i18n/ar.json`), never from the UI catalog.
- The whole layout mirrors: rail to the right, band mirrored, timeline rail on the right, photo
  corner flipped.

## 6. ATS invariants (measured on the rendered PDFs)

- Every document: embedded subset CID TrueType fonts, no Type 3, nothing unembedded.
- The name is the first line of extracted text in every layout. The sidebar's main column leads the
  DOM; grid placement puts the rail back on the start side.
- One column of body text in every layout. The sidebar's rail is a second block, never a second
  column of roles, and it carries no dates and no role text.
- Dates stay text in every layout, including the timeline rail.
- Arabic bidi controls: 36 LRE / 34 RLE / 70 PDF per document; sidebar 38/39/77, timeline 36/38/74.
  Arabic word order is correct under layout extraction and reverses under `pdftotext -raw`, which is
  a parser limitation to show in the "What an ATS sees" view.

## 7. The expressive set (nine layouts, added for variety)

The default for every user stays the clean ink ATS template (`single`). These nine are user choices.
Colour is the template's own signature: it lands on fills, bars, rules, section labels and numbers,
never on body text, contacts, dates or employer lines. Where text sits inside a colour fill it is
white.

| # | id | structure | colour | white on colour | photo slot |
|---|---|---|---|---|---|
| 11 | `organised` | section names in a 34mm gutter, hairline between sections | `#14494A` | 10.09:1 | header-end, 20mm |
| 12 | `bandcolour` | solid colour header band, name reversed out, colour rule per heading | `#1F3A5F` | 11.48:1 | band-inline-start, 24mm |
| 13 | `sidebarcolour` | solid colour rail (contacts, skills, languages in white) + ink main column | `#1F4D3A` | 9.63:1 | sidebar-top, 26mm |
| 14 | `boldheaders` | every heading is a filled colour bar with white text | `#2E3A45` | 11.62:1 | header-end, 20mm |
| 15 | `twotone` | tall colour panel with the summary led under it at +1pt | `#5B2333` | 12.12:1 | header-end, 22mm |
| 16 | `magazine` | 32pt name, numbered sections 01..05, 2pt masthead rule | `#2B3A67` | 11.03:1 | header-end, 22mm (masthead corner) |
| 17 | `cards` | each role boxed, 2.5pt colour edge, continuation roles lose the edge | `#7A3B2E` | 8.43:1 | header-end, 20mm |
| 18 | `tabular` | dates in a 30mm label column beside each role | `#232323` | 15.72:1 | header-end, 20mm |
| 19 | `marker` | filled square before each heading, 2pt colour rule under it | `#4A2545` | 12.79:1 | header-end, 20mm |

Geometry (pt, mm), same column order as section 2:

| id | margin | body | leading | name | role | contact | section | entry gap | section gap | bullet gap |
|---|---|---|---|---|---|---|---|---|---|---|
| organised | 16 | 10.5 | 1.47 | 22 | 10 | 8.5 | 9.5 | 10 | 12 | 2.4 |
| bandcolour | 15 | 10.5 | 1.47 | 24 | 10 | 8.5 | 9.5 | 10.5 | 12 | 2.6 |
| sidebarcolour | 14 | 10 | 1.45 | 21 | 9.5 | 8.5 | 9.5 | 9 | 10 | 2.2 |
| boldheaders | 15 | 10.5 | 1.47 | 23 | 10 | 8.5 | 9.5 | 10.5 | 13 | 2.6 |
| twotone | 15 | 10.5 | 1.47 | 28 | 10 | 8.5 | 9.5 | 11 | 12 | 2.6 |
| magazine | 16 | 10.5 | 1.5 | 32 | 10 | 8.5 | 10 | 12 | 14 | 2.8 |
| cards | 15 | 10 | 1.45 | 22 | 10 | 8.5 | 9.5 | 8 | 12 | 2.4 |
| tabular | 16 | 10 | 1.45 | 22 | 10 | 8.5 | 9.5 | 10 | 12 | 2.4 |
| marker | 16 | 10.5 | 1.5 | 23 | 10 | 8.5 | 10 | 11 | 13 | 2.6 |

## 8. Colour rules for the expressive set

1. A template's colour is one fixed value; the user may replace it, and a replacement must clear the
   same floors: 7:1 where the colour is text on paper, 7:1 for white text on the colour as a fill,
   and 3:1 for the fill against paper where it is a non-text block.
2. Body text, contacts, dates, employer lines and bullets are ink on paper in every layout, including
   inside a page that is half colour.
3. No colour on the name in the ink set; in the expressive set the name is either ink or white on its
   fill, never colour on paper.
4. Colour never carries meaning on its own: the filled bars, edges and markers are structure, and the
   same structure survives in a black-and-white print.

## 9. ATS numbers for the nineteen

Every layout: embedded subset CID TrueType fonts, no Type 3, nothing unembedded; name first in raw
extraction; one column of body text; dates as text. Arabic bidi controls across the nineteen:
36-41 LRE, 32-40 RLE, 68-81 PDF per document (`magazine` the highest at 41/40/81, `tabular` the
lowest at 36/32/68). All 76 documents are one A4 page.

## 10. Review round: twenty layouts (final local state)

Twentieth look, `framed`: a hairline rule hung into the page margin so the sheet reads as a boxed CV,
ink name, contacts reversed out of a deep violet strip (`#3F2E56`), colour only on rules and dates.
Photo slot `header-end`, 22mm. Margin 16mm, body 10.5pt, leading 1.5, name 26pt, section 10pt.

Corrections made after measuring the rendered pages:

- **Centred mastheads use a grid column for the photo, never a positioned header.** A positioned
  header paints after the body text, which put the summary before the name in the extracted text
  layer of `academic` and `institutional`. The header now stays in normal flow and the photo is a
  grid item, emitted after the text so it lands on the inline-end side in both scripts.
- **Rhythm opened up where a layout read half-empty.** Content bottom as a share of page height was
  sidebar 59.9%, sidebarcolour 62.9%, compact 70.3%, organised 71.0%. Leading, entry gap and section
  gap raised: now 68.5%, 71.6%, 74.1%, 76.6%. The set runs 68.5% to 84.9%.
- **`framed` draws its frame as a bordered block with `margin:-6mm;padding:6mm`**, not a positioned
  box: the negative margin is clamped, so the rule sits at the text block edge with 6mm of air
  between it and every line.
- **A photo must never add a page.** `magazine` shares its masthead row with the name for this reason.

Final measured state: 80 documents (20 layouts x ar/en x plain/photo), all one A4 page; no Type 3
font and nothing unembedded in any of them; name first in the extracted text in all 40 plain
documents; Arabic bidi 36-41 LRE / 32-40 RLE / 68-81 PDF; white on colour 8.43:1 to 15.72:1; colour
as text on paper 8.43:1 to 15.72:1.
