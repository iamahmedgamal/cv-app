# Engine build: contracts 1.0.63 / template 44cfd87af537
Template: engine-pdf/web/template.typ
Hash:     44cfd87af537b316dc320356b250cee8ce53924f87ac93d21e3615cf729c8443 (see web/template.typ.sha256)
Contracts: 1.0.63 (see CONTRACTS_VERSION)

This header is the only statement about this build and readmecheck.mjs enforces it against template.typ.sha256
and CONTRACTS_VERSION. Sections below that name an older template or contracts version are the record of the
sweep done at that build, not a description of this one.

## What changed since the 3fcb72d428d0 build

Nothing here invalidates a result taken at 3fcb72d428d0. That build is still correct for the three shipped looks
and for the seven family-1 looks. This build adds looks and gates on top:

1. New paint gate textcontrast.mjs (+ textcontrast.py). Every word in the PDF text layer must be painted at
   4.5:1 or better against the background of its own row: panel rows against the panel fill, paper rows against
   paper. The sampling box is inset 22% top and bottom so a rule drawn under a heading cannot stand in for
   glyphs. Proven able to fail: Arabic headings painted #F7F7F7 fail 11 of 11 renders, and a summary painted ink
   on the twotone panel fails 11 of 11. bandcontrast.mjs is retired: it reported false failures on Arabic words
   whose word box straddles a panel edge.
2. New panel gate panelcheck.mjs (+ panelcheck.py). Text inside a header panel must stay inside that panel's
   fill at every fit level, with a one-line and a five-line summary. It finds the panel from a column of pure
   fill 2px inside its left edge, then measures the lowest white text row above the panel's bottom edge.
   16 renders, worst clearance 1.5mm or better. The twotone panel insets keep an 8pt bottom floor at level 3,
   where decorative padding otherwise scales to 0.3.
3. New looks: band-1, bandcolour-1 (tinted and colour header panels, text reversed out white on the colour one),
   twotone-1 (tall colour panel with the summary led under it at body+1pt), creative-1 (neutral block header,
   fill 8pt past the text column, header text on the column), organised-1 (34mm section-name gutter, hairline
   between sections, each entry its own grid row so a page break lands between entries).
4. twotone-1 keeps its summary section title inside the panel. Without it the casecheck gate reported the
   summary title missing in 41 of 255 renders, because the panel consumed the section and printed only its text.
   The title now prints in white above the summary, so a reader and an ATS both see the section name.
5. The cards-1 frame fix from the previous build is unchanged.

## Gates

  TEMPLATE_ALLOW_UNLOCKED=1 [TPLS=<looks>] [PFX=<case regex>] node <gate>.mjs

  rawcheck, casecheck, datecheck, headcheck, groupcheck, pagecheck, framecheck, inkcheck, textcontrast,
  panelcheck, photogate, contrast, fit-rule-test. Each prints a count and OK, or the failing case.
  Gates write fixed /tmp files (pc.pdf, hc.pdf, rc.pdf, pn.pdf); run them one at a time.

## Looks

Looks in this build (readmecheck.mjs keeps this line equal to the template registry): band-1, bandcolour-1, boldheaders-1, cards-1, classic-1, clean-1, compact-1, creative-1, executive-1, framed-1, magazine-1, marker-1, minimal-1, organised-1, sidebar-1, sidebarcolour-1, tabular-1, timeline-1, twotone-1

The registry in web/template.typ is the list; this line is a copy of it and the gate fails if the two disagree, so a
look added or dropped from the template cannot leave a stale claim here. The contracts side is checked too when the
contracts tree sits beside the engine: every look the engine carries must be named in contracts/tokens.json and every
look the contract names must be in the registry.

institutional-1 is not in the contract and does not render: Typst fails it with "cannot access fields on type none"
on every case. It is not part of this build, no gate covers it, and it returns to the contract with its first render.
organised-1 passes every gate above, but its Arabic page has been looked at once, so treat its RTL spacing as
unconfirmed until the next build.

## Gate sweep at template a08d2750 (full corpus, five family-2 looks)

  casecheck     255 renders OK
  rawcheck      255 renders / 1690 bullets OK
  groupcheck     45 renders OK (46 page breaks checked)
  datecheck     255 renders / 1580 date lines contiguous in the pdf.js text layer
  headcheck     630 entries / 68 renders per look, OK on all five looks (340 renders):
                title, employer line, date and first bullet on one page
  textcontrast   22 renders per look OK (110 total), every word >=4.5:1 against its own row background
  panelcheck     16 renders OK (one-line and five-line summary at fit levels 0-3)
  framecheck, inkcheck, pagecheck, photogate: green on each look
                (ink: sides 12.8 / 13.0mm, top 12.8mm, bottom 10.0mm against the 12mm floor,
                 the footer exempt by name and still >=8mm from the bottom)

## Build 702fbc2c1abc: sidebar family

Adds sidebar-1 and sidebarcolour-1 (contracts 1.0.58 section 16) and the rail gate.

  railcheck.mjs + railcheck.py   every word on page 1 wholly inside its own block, the rail carries the contacts/skills/
                                 languages it was given, nothing from the main column painted in the rail, lowest rail
                                 word above the bottom margin, the colour fill covers the rail band and stops above it,
                                 and the name is the first word of the text layer.
                                 TEMPLATE_ALLOW_UNLOCKED=1 TPLS=sidebar-1 BCASES=<csv> node railcheck.mjs

  engine.mjs now returns railOverflow and railLines for the sidebar looks (same 29 characters per line and 48 line
  budget as the template); past the budget the skills and languages print in the main column and nothing is dropped.

  framecheck now measures the main column's own start edge for a look that carries a rail on the start side.
  headcheck matches a wrapped line word by word on the same page (a 26 mm date rail wraps a date range).

Gate sweep at 702fbc2c1abc, both sidebar looks, 34 cases: casecheck 51, rawcheck 51/338 bullets, datecheck 51/316 date
lines, groupcheck 9/9, headcheck 630 entries/68 renders, textcontrast 22, inkcheck 34, pagecheck 76/30 multi-page,
framecheck 102, photogate 2, railcheck 34. All OK.

## Build 5f29f8619ed3: band panel padding, timeline-1

- Band header panel (band-1, bandcolour-1, creative-1): the panel's own bottom inset now keeps at least 7 pt (about 1.8 mm
  painted) of fill under the last line at every fit level, so a contact line can never touch the panel's bottom edge.
  Decorative padding still scales with the fit level; this floor does not.
- panelcheck measures the panel fill first and then any row inside the panel that differs from it, so a light fill is not
  read as text, and a look with no panel fill is skipped instead of raising IndexError. 64 renders over band-1,
  bandcolour-1, creative-1 and twotone-1, short and five-line summary, levels 0-3: worst clearance >= 1.5 mm.
- timeline-1: 26 mm date rail with a hairline, dates in the rail as real grid cells so a break can never separate a date
  from its entry, role text in the main column, header full width above the rail.
- headcheck now matches a wrapped line word by word on the same page (a date range wraps inside the rail).









