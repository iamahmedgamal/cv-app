# WIP family 2 (not delivered, not the working default)

New gates in this round:
- textcontrast.mjs: every word in the PDF text layer must clear 4.5:1 against the background of its own row.
  The sampling box is inset 22% top and bottom, because a heading's word box contains the rule drawn under it
  and decoration must not stand in for glyphs. Proven able to fail: with the Arabic headings painted #F7F7F7 it
  reports 11 failures in 11 renders and names the heading word; on the clean template 44 renders pass.
- bandcontrast.mjs is RETIRED. It reported false failures on Arabic words whose word box straddles the panel
  edge (nothing painted inside the clipped box). textcontrast.mjs covers the same ground and more: it measures
  every word against the modal colour of its own row, so panel rows are measured against the panel fill and
  paper rows against paper, with the box inset so edge decoration cannot count.

Gap after the panel, measured ink to ink on bandcolour-1 06-ar (panel bottom to the first heading glyph):
11.0mm -> 9.5mm (gap block removed, panel bottom inset 5pt) -> 5.7mm (first section's above-gap halved for the band looks).
06-ar still 4 pages on both band looks.

Gates green at this hash, band looks only: textcontrast 44 renders, bandcontrast 44, inkcheck 10 (sides 12.8/13.0, top 12.8, bottom 10.0),
rawcheck 102 renders / 676 bullets, framecheck 30 renders spread 0.00mm, pagecheck 20 renders, photogate 2 pairs.

twotone-1 built: tall colour panel (#5B2333 via style.accent) with name 28pt, role, contacts and the summary
led under it at body+1pt, all white; the summary section is consumed by the panel and skipped in the loop.
Gates at this hash, twotone-1 only: textcontrast 22 renders, inkcheck 5 (sides 12.8/13.0, top 12.8, bottom 10.0),
framecheck 15 (0.00mm), rawcheck 51 renders / 338 bullets, pagecheck 10, photogate 1 pair (no page added).
06-ar is 4 pages, 02-en is 1 page.

creative-1 built: neutral #EDEDED header block, 8pt inset AND 8pt outset so the text column does not move,
name 23pt, photo at the header-start side. 06-ar 4 pages, 02-en 1 page. GATES NOT RUN YET.

OPEN, blocking contracts 1.0.56: prove the Arabic summary inside the twotone panel never overflows it at
levels 0-3 and with a 5-line summary. Two measures so far are both wrong: word boxes from the text layer
extend up to 8.6pt past the fill but an Arabic box carries descender space; the white-pixel scan reads a
constant 0.1mm at every level and both summary lengths, so it is hitting the panel's own edge. Correct
approach next run: render the same page twice, once with the summary text and once with it emptied, and diff
the rasters - any differing pixel below the panel's fill boundary is a real overflow.

Remaining: organised-1, then the family-2 tar with a full sweep on all five.

template-wip-family2.typ  hash 2edd026b7db622fcf874ce1d1e74eeeaadbec6d98c2277832272924042eea11f
Built on the delivered 3fcb72d428d0 (family 1 + cards frame fix). Supersedes 74d93925d5e1.

Done:
- band-1: #F2F2F2 tinted header panel, ink name, contacts inside the panel, photo at the inline-start side (grid, mirrors in Arabic).
- bandcolour-1: panel in the template colour, name, role AND contacts reversed out white, 0.8pt accent rule under every heading.
- Defect fixed in 9f72d33b52f2: the role line was drawn with ink and the contacts with c333 on the colour panel, so only the name was legible. Both are white now in Arabic and English.
- mx floor 14.5mm for the band looks: the panel outsets 6pt each side, so the panel edge lands at 12.4mm and the text column at 15mm. Main's decision: keep the outset, no ink-gate exemption.
- Colour looks take their fill from style.accent only; contracts 1.0.55 carries the look to accent mapping so the app sends #1F3A5F for bandcolour-1.

Gates at 9f72d33b52f2, all passing:
- bandcontrast.mjs (new): 44 renders = 2 band looks x 11 accents x 2 cases (en + ar). Every panel text line >= 4.5:1. Proven able to fail: on the pre-fix template it reports 11 failures in 11 renders as "text not painted".
  python3 bandcontrast.py <png> <xhtml> <accent> does the measuring: word boxes from the PDF text layer, colours from the 200dpi raster.
- inkcheck 10 renders: sides >= 12.8/13.0, top 12.7, bottom 10.0 mm.
- rawcheck 102 renders / 676 bullets; framecheck 30 renders spread 0.00mm; pagecheck 20 renders, 20 multi-page.
- photogate 2 pairs: photo shown 22mm, no page added, name still first in extraction.
- contrast.mjs unchanged (all 20 accents).

Open items:
- photo inside the band panel is gated but not visually inspected (band-inline-start, 24mm; the engine still uses the constant 22mm default).
- band panel height with a photo is unchecked visually.
- twotone-1, creative-1, organised-1 still to build.

Next: twotone-1 (tall colour panel, summary inside at +1pt, name 28pt), creative-1 (neutral header block, circle photo header-start 24mm), organised-1 (34mm section gutter, hairline between sections, 0.02em Latin heading tracking), then the full gate sweep on all five.
