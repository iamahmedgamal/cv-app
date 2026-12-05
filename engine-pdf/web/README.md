
### panelcheck, second change of shape (twotone-1 miss, found by an independent ink measurement)

The first rewrite made the gate find the fill first, but its row test counted differing pixels every other pixel
and needed 6 hits per row. An Arabic descender is only a few pixels wide at 200 dpi, so the last line's tail was
skipped and the gate measured the row above it: it read 1.8 mm on twotone-1 level 3 long summary where QA's
independent ink instrument read 1.1 mm. The row test now scans every pixel, needs 2 hits, and uses a summed
channel distance. The pass line is 1.7 mm *measured*, which is the 1.5 mm contract floor plus 0.2 mm for the
gate's own optimism (it reads the last pure-fill row and the last pure-ink row), and the OK line prints the count
and the worst case instead of the bar: "64 of 64 renders clear 1.7 mm measured; worst 2 mm at ...". A gate that
prints only its own threshold cannot be checked by anyone else.
