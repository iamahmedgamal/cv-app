# Family 3 look spec: sidebar and coloured sidebar

Design handoff for `sidebar-1` and `sidebarcolour-1`; baseline contracts **1.0.56**. This is a
proposal for the next renderer change, not an amendment to the frozen contract or a report of
measured renders. PDF units are authoritative; the dp/sp equivalents below are nominal preview
coordinates at 96 dp/in and font scale 1.0 (1 pt = 4/3 dp or sp). Scale the whole page to fit
the viewport; do not reflow the exported document to fit a narrow preview.

## Natural geometry

| Look | Margin | Body | Leading | Name | Role | Contact | Section | Entry gap | Section gap | Bullet gap | Photo slot, shape, size |
|---|---|---|---|---|---|---|---|---|---|---|---|
| sidebar-1 | 14 mm / 52.9 dp | 10 pt / 13.3 sp | 1.45x | 21 pt / 28 sp | 9.5 pt / 12.7 sp | 8.5 pt / 11.3 sp | 9.5 pt / 12.7 sp | 9 pt / 12 dp | 10 pt / 13.3 dp | 2.2 pt / 2.9 dp | sidebar-top, circle, 26 mm / 98.3 dp |
| sidebarcolour-1 | 14 mm / 52.9 dp | 10 pt / 13.3 sp | 1.45x | 21 pt / 28 sp | 9.5 pt / 12.7 sp | 8.5 pt / 11.3 sp | 9.5 pt / 12.7 sp | 9 pt / 12 dp | 10 pt / 13.3 dp | 2.2 pt / 2.9 dp | sidebar-top, circle, 26 mm / 98.3 dp |

- **Rail width:** 58 mm / 219.2 dp, including insets. **Gutter:** 8 mm / 30.2 dp.
  **Rail inset:** 4 mm / 15.1 dp on all sides. **Photo-to-first-row gap:** 4 mm / 15.1 dp
  when both are present. A4 at the natural margin leaves a **main width** of
  116 mm / 438.4 dp; Letter leaves 121.9 mm / 460.7 dp. The usable rail text width is
  50 mm / 189.0 dp. Measure from the trimmed page, not the preview frame.
- **Main headline stack:** name Bold, then role Regular, both on paper. Use a
  3 pt / 4 dp gap between name and role, only when both are visible. Section headings are
  Bold, with a 0.6 pt / 0.8 dp rule beneath in English; Arabic is Bold 10.5 pt / 14 sp
  with a 0.8 pt / 1.1 dp rule. Apply no tracking, text transforms, or small caps.
- **Effective gaps and fit:** the table gives the natural look inputs, not a way around
  the frozen spacing floor. Use at least 1 em above a section or entry heading at its
  current body size (10 pt / 13.3 dp at the natural settings); apply the existing fit
  levels, dense-floor rules, and margin logic unchanged. Fill and rules stay inside
  the ink-safe area. Footer follows the existing conditional multi-page rule.

## Silhouette, content and colour

- The **main column** begins with the name and role, and is the only prose column:
  summary, experience, dates, education and other primary sections. The **rail** may
  carry visible contact rows, skills and languages only. Use resolved order within
  each group; do not add empty headings or duplicate a field. Never put dates, job
  titles, employer lines, or experience bullets in the rail.
- `sidebar-1`: paper on both blocks, with a 0.6 pt / 0.8 dp ink rule on the rail's
  inline-end edge (the interface with the gutter). The profile reads as a narrow utility
  rail, unlike single-column looks or full-width masthead bands.
- `sidebarcolour-1`: the same geometry, but a solid rail fill inside the page margin
  behind the inset content; no duplicate edge rule. On an occupied page the fill stops
  4 mm / 15.1 dp after the last rail item, within that page's usable body box. The app
  supplies the default `#1F4D3A` through `style.accent`; never hard-code a second
  renderer colour. Rail text on the fill is white; main prose, dates and contact text
  on paper use document ink. Use the existing accent floors and the actual word-on-fill
  PDF contrast gate; dark app chrome must not recolour the CV. The silhouette remains
  distinct in greyscale.
- The first-page photo is centred within the rail, with the registered `sidebar-top`
  circle as the default. Respect explicit supported photo shape/size/focal settings and
  the existing photo-fit rule: shrink or drop if it would add a page. When absent,
  omit its row, gap and placeholder. Keep rail width unchanged between plain and photo.
  On continuation pages do not repeat the photo, name, role or contacts; the main
  column retains its x-position for that direction. Paint the rail treatment only where
  rail content exists. Follow the existing pagination rules; a long rail must not
  clip, overflow the page, or silently drop fields.
- Names, body, dates and links remain selectable text, not raster decoration. The PDF
  starts with the name and preserves the resolved reading order; visual placement must
  not reorder the reading stream. The frozen spec has a single-column body and resolved-
  order requirement. If the renderer cannot position or tag the separate rail while
  preserving both, stop for lead review rather than editing contracts or loosening a gate.

## Direction mapping

| Element | English LTR | Arabic RTL |
|---|---|---|
| Rail, gutter, main | Rail left, gutter next, main right | Rail right, gutter next, main left |
| Rail edge rule (ink look) | Right edge of rail | Left edge of rail |
| Name, role, section headings and paragraphs | Align left within their own block | Align right within their own block |
| Bullet marker and hanging indent | Marker left, continuation lines align to the text | Marker right, same indent depth; continuation lines align to the text |
| Photo | Centred horizontally at top of left rail | Centred horizontally at top of right rail; same crop, never flip image pixels |
| Date range | One isolate, direction follows its text | One isolate; Arabic month text RTL, numeric-only ranges LTR; never reverse digits |
| Contact runs and icons | If an icon is used, it precedes its label on the left | Icon moves to the right of its label; link, phone and mail symbols never flip; email, phone and URLs remain isolated LTR runs |
| Directional icons, if needed | Inline-forward points right | Inline-forward points left; use supported symbols, no icon-only information |
| Vertical order and reading order | Name first; retain resolved order | Same; never reverse lists, sections, roles, or skill groups |

Use the existing font-by-script rule in both blocks. The user-selected digit style stays the same;
links retain their real destinations. The skill-list direction follows its paragraph, not the
placement of the rail; the ungrouped line still precedes labelled groups. All printed contact
fields have text, and neither an icon nor colour is required to understand the field.

## Review cases for the implementer

- A4 and Letter; English and Arabic; plain and photo for both looks. Check the logical mirror,
  selected digits, Arabic and Latin runs, and no page-count increase from the photo.
- Add a long unbroken LTR URL to the Arabic rail, hide contact and photo fields, and test a
  two-page CV at fit 0 and fit 3. Check text stays in its block, hidden fields leave no labels,
  continuation main alignment holds, and the extracted name and resolved order stay intact.
- No renderer or gate was run for this documentation-only patch. No render output is included.
