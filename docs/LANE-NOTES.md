# Lane notes

Working notes from the CV engine lane: traps that cost real time, recorded where the next person will hit them.

## A bidi isolation mark inside a measured box changes the box's own layout

Measured on institutional-1, case `H01-ar-very-long-names`, the header's LinkedIn URL, one render, three probes of
the same characters:

| probe | measured width | height when laid out in a 493.23 pt block |
|---|---|---|
| box with the isolation marks inside it (`runstr` inside the box) | 473.23 pt | 21.10 pt (3.3 lines) |
| the same string in a plain LTR box | 478.85 pt | 6.43 pt (one line) |
| one line at this size (`oneH`) | — | 6.43 pt |

A box carrying the marks measures *narrower* than the row and still wraps. So a width probe and the layout can
disagree about the same characters, and every width test built on the marked-up box says "fits" while the page
breaks the token. The difference was exactly 20.00 pt, which is why it looked like a padding constant.

Rule: measure what is laid out. For a single Latin token, set it in its own LTR box and put the isolation marks
outside the box, where they order the surrounding row and not the box's own layout. `measure()` on a link reports no
usable width either, so measure the boxed content, never the link.

## Gate design that caught these

- assert on the rendered page (pixels or text lines), not on the numbers a probe returns;
- a token whose tail appears on no line at all is split, not "not found";
- separator checks must be blunt and direction-agnostic: first and last non-space character of a line;
- red on the previous template before green on the new one, or the gate has not been shown to work.
