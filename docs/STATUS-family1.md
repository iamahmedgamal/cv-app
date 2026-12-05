# Family 1 done, family 2 next

template.typ hash: 3fcb72d428d07af23e2338532e10950a99e94d3885b844185dfcea47a64a4f32
Baseline promoted template: tpl-v21b-promoted.typ, ea19fe3cbef5 (no ordering fix, no new looks).
Contracts that match this build: /downloads/cv-contracts-v1.0.54.tar.gz (skill group order ungrouped-first; level-3 dense floor; margins measured on ink; entry-box frame rule: the frame is outset so the text column never shifts, frame start within 1.0 mm on every page).
Delivered build: /downloads/engine-family1-build.tar.gz (hash 3fcb72d428d0, all gates, README).

Looks ported: minimal-1, executive-1, boldheaders-1, magazine-1, cards-1, marker-1, framed-1.

Gates, all passing on this template:
  TEMPLATE_ALLOW_UNLOCKED=1 TPLS=<looks> node <gate>.mjs
  rawcheck 357 renders / 2366 bullets; casecheck 357 (CASE_DIRS= to point at another dir);
  datecheck 357 / 2212 date lines; headcheck 630 entries per look; groupcheck 63 renders;
  pagecheck 46 renders per look (PFX chunks case names; uses a FIXED /tmp/pc.pdf, so never run two at once);
  inkcheck fit none and FIT=3, 238 renders each (MARGINS=normal,compact,relaxed, DPI=200);
  photogate 35 look/case pairs (PCASE=..., PHOTO=/tmp/ph.png, sets r.header.photo='blob-1');
  framecheck.mjs 7 looks x 105 renders, worst frame-start spread 0.00 mm (word boxes, all pages);
  contrast.mjs all 20 accents.

Geometry decisions that must survive family 2:
- A boxed entry never shifts the text column: cards-1 draws its frame outset 7 pt each side and holds a 15 mm x floor
  (frame ink 14.5 mm, text 15 mm on every page; measured spread 0.00 mm). framecheck.mjs is the gate.
- framed-1 frame clamped to >= 12.2 mm from the edge;
  boldheaders-1, marker-1, magazine-1 hold a 12.3 mm x floor at compact and at levels 2-3.
- Level 3 dense floor (v1.0.52): gaps <= 12pt/7pt, leading <= clean-1, name <= 24pt/23pt, decorative padding x0.3.
  H09-ar reaches 1 page on all ten looks at level 3. Do not weaken this.
- Photo: typeset without the photo first, then with; if the page count would rise the size steps down,
  then the photo is dropped and reported. photoShown / photoSizeMm / photoDropped.

Next: family 2 (band/panel/organised: bandcolour-1, twotone-1, band-1, creative-1, organised-1),
then sidebar (sidebar-1, sidebarcolour-1), timeline/tabular, then the centred mastheads
(classic-1 academic, institutional-1) with the min-height header and the photo as a grid item.
Not done: per-template photo default sizes from tokens.templates (constant 22 mm today), the other photo slots.
