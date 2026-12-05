# Audit: every place a stored render value composes with a derived adjustment

Why this exists: the multi-page footer bug (commit `f9eccbf`) was found by accident, by the template fork lane's parity
run. It was not a typo; it was a class - a value the block stores, combined at render time with an adjustment the block
already contains. A bug of that class produces a document that looks right, exports without an error, and is quietly
wrong. This is the systematic pass over that class, worst first.

Author: the Android/core lane. Date: 2026-12-05. Template: `44cfd87af537`. Generator: `RenderSnapshot.build`.

## Method, and why the list can be complete

The template can only reach a stored value through an `rb.` expression. `grep -c 'rb\.' template.typ` returns 39 lines;
one of them is a comment explaining why `inputs.footer` is not read, so 38 lines carry real reads. There is no other
path: everything else the template reads is `sys.inputs` (`data`, `level`, `foot`, `tplhash`, `photo`/`psize`/`pshape`)
or the document content inside `data`.

So the audit is an enumeration, not a sample. Every one of the 38 sites is classified in the table below, and every
stored field appears at least once. A stored field the template never reads is called out as such.

One empirical check backs the reading: the fork lane's block-vs-no-block render comparison, run before the footer fix,
found 76 of 76 base and 40 of 40 signature-colour fixtures identical, and 0 of 6 multi-page stress fixtures identical.
So everything except the footer bug was, on that corpus, already producing the same document from both paths. That is
evidence the "legitimate" verdicts below are right, not just plausible.

## The 38 sites

| Line | Stored field | How the template uses it | Verdict |
| --- | --- | --- | --- |
| 27 | whole block | `rb-missing(rb)` -> panic naming missing paths | gate, legitimate |
| 31 | `schema` | must be 1 | gate, legitimate |
| 34 | `fitLevel` | gates `use-rb` | gate, legitimate |
| 40 | `inputs.dir` | `isr`, used at any level | legitimate: direction is level-independent |
| 70-79 | `size.*` | replaces the `P` table | legitimate, no adjustment applied |
| 88 | `rail.dropped` | `side-look`, used at any level | legitimate: structure, level-independent |
| 91-96 | `rail.width/gap/pad/textWidth/body/contact` | direct | legitimate: the rail does not vary by level |
| 99 | `rail.contact` | direct | legitimate |
| 115 | `band.sectionGapMul` | multiplies the first section's gap | **legitimate, composed** - see L1 |
| 116 | `margins.end` | `mx` direct | legitimate |
| 117 | `margins.start` | `mstart` direct (already includes the rail) | legitimate, composed by the builder - see L2 |
| 119 | `margins.top` | `my = stored - allowance` | **legitimate, composed** - see L3 |
| 120 | `margins.top` | `mtop` direct | legitimate |
| 123 | `margins.bottom` | `mbot = stored + 4mm if foot == 1` | **was the bug, now legitimate** - see F1 |
| 125 | `size.body` | `body` direct | legitimate |
| 135 | `accent` | `rgb(rb.accent)` | legitimate |
| 141 | `band.reversed` | direct | legitimate |
| 307 | `band.fill` | direct, when `use-rb` | legitimate today, latent - see L4 |
| 308 | `band.padding` | direct, when `use-rb` | legitimate today, latent - see L4 |
| 309 | `band.outset` | direct, when `use-rb` | legitimate today, latent - see L4 |
| 310-311 | `band.insetTop/insetBottom` | direct, when `use-rb` | legitimate: the builder stores them already scaled by `pad` |
| 422-423 | `page.width/height` | `#set page`, at any level | legitimate: page size is level-independent |

Stored fields the template never reads, on purpose:

- `templateHash` - provenance. A gate would strand every saved document on the next template edit.
- `inputs.footer` - a record of the document at the time it was stored. The footer strip is a render-time decision (F1).
- `inputs.fontSizeScale` - already baked into `size.body` at levels 0-2, and overridden by the level-3 cap at level 3.
  Reading it again would scale twice.

## Findings

### F1 - `margins.bottom` composed with the footer allowance. FIXED

**What:** the block stores the bottom margin with the footer strip unreserved (`my + 1.2mm`); the template adds the 4mm
strip when a footer prints. `6cc0c29` made `foot` come from the block (`rb.inputs.footer`, always false) instead of from
the engine input, so the strip was never reserved.

**Failing case:** `06-ar-multi-page` at `band-1`, level 0, with a render block.

**Wrong output:** every page keeps the one-page bottom margin and the footer draws 4mm too low - measured by the fork
lane as 11.3pt, and 4mm is 11.34pt, which is the strip itself. 0 of 6 stress fixtures matched the no-block render.

**Fix, shipped:** `#let foot = int(sys.inputs.at("foot", default: "0"))`. `inputs.footer` stays in the contract as a
record and nothing reads it. Commit `f9eccbf`, template `44cfd87af537`.

### F2 - a CV photo never prints on Android. NEEDS-A-TOOLCHAIN, and it changes the fit level

**What:** the template draws a photo only when the `photo` input is `1`, from a virtual file `/photo.img`. The web engine
maps the blob and passes `photo`/`psize`/`pshape` (`engine.mjs`). Nothing in the Android tree passes any of them:
`TypstNative.renderLevel` takes template, data, level, fonts and hash, and `TypstPdfEngine.data()` only serialises the
resolved document. The app can and does set `header.photo` (`Resolver.kt`), so this is not a document the app never makes.

**Failing case:** any CV with the photo field visible. `Resolver.kt` sets `Header.photo`; the Android PDF renders without
it, the web PDF renders with it.

**Wrong output:** no photo on Android at all, and the header reflows to full width. This is not only cosmetic: the photo
changes the header height, so it can change the page count, and the page count is what chooses `fitLevel` - which is
what the block stores. A photo-bearing CV can therefore be saved with a different level on each platform.

**Fix:** pass `photo=1`, `psize` and `pshape` as Typst inputs, and make `/photo.img` available to the native compiler. The
inputs are one line each; the virtual file is a native change, not a Kotlin one. Not attempted here.

### F3 - Android cannot reserve the footer strip at all. STAGED-UNEXECUTED

**What:** the web typesets twice - `foot=0`, count, `foot=1` for two pages or more - because reserving 4mm can change the
page count. Android typesets once, with no footer argument anywhere in the JNI signature.

**Failing case:** any multi-page CV.

**Wrong output:** Android reserves no strip, so its page count can be lower than the web's for the same document, and its
footer sits 4mm lower. Same consequence as F2: a different page count picks a different fit level.

**Fix, staged:** `TypstBackend.render(..., foot)`, `TypstPdfEngine.compileWithFooter`, `TypstNative.renderLevelFoot`, with
a fallback that keeps today's behaviour when the `.so` has no such symbol. What is missing is the native half
(`--foot` on `cvrender`, the JNI export, a new `.so`). `docs/OPEN-FOOTER-TWO-PASS.md` has the whole item. The shipped
`libcvtypst.so` exports exactly one JNI symbol, `Java_com_cvapp_pdf_TypstNative_renderLevel`, so the gap is in the
binary, not in the reading.

### F4 - at a probe level the band's fill, padding and outset come from the table, not the block. LATENT, no failing case

**What:** `band.fill`, `band.padding` and `band.outset` are read only when `use-rb` (level matches). At any other level
they fall back to `accent` / `0pt` / `8pt or 6pt`, while the block's rail, page, direction and accent still apply.

**Failing case:** none today. The fallbacks produce the same values the builder stores, because the builder derived them
from the same table: `fill` is the accent for `bandcolour-1` and the two constants otherwise, `padding` is always `0pt`,
`outset` is `8pt` for `creative-1` and `6pt` otherwise.

**What would make it fail:** a look whose band fill is neither its accent nor one of the two constants. Then a fit probe
would measure a band the document does not have, and `chooseFit` could pick a level from a document nobody renders.

**Fix, one line each, not applied:** drop `use-rb and` from the three conditions, i.e. `if "band" in rb { rgb(rb.band.fill) }`.
They are level-independent values, so reading them at any level is strictly more correct. I did not apply it because it
is behaviourally a no-op today, and every template edit costs the web lane a byte-for-byte copy, a lock re-bless and a
full re-measure. It should ride along with the next real template change.

## Legitimate compositions, and the proof

Three adjustments are applied at render time on top of stored values. Each is a pure function of the fit level or of the
page count, never of the look, and each is applied identically to the table in the no-block path - which is why it is not
a double count:

- **L1 - the section-gap multiplier.** `band-mul` multiplies the first section's gap by `band.sectionGapMul` (0.5). The
  builder stores 0.5, and the no-block path multiplies the same expression by 0.5. Neither stores a pre-multiplied gap.
- **L2 - the rail's width and gap in the start margin.** The builder adds `rail-w + rail-gap` into `margins.start` and
  the template does not add it again (`mstart` is used directly when `use-rb`). The no-block path does the addition.
- **L3 - the header allowance.** `margins.top` is stored with the header allowance in it (1.0mm, 0.3mm at level 3), and
  the template recovers `my` by subtracting it. `mtop` uses the stored value directly. The no-block path adds it to `my`.
- **The level factors.** `gap` (1.0/0.6) multiplies section, entry and bullet gaps and several fixed spacings; `pad`
  (1.0/0.3) multiplies panel insets and heading insets. Both are functions of `lvl` only, they are never stored, and the
  block path replaces neither. The builder bakes the level-3 *caps* into the stored sizes and leaves the *factors* to the
  template, exactly as the table does.
- **The leading reduction.** `L(P.lead) - 0.08em` at level 1 and above. `P.lead` is the stored lead at the stored level;
  the no-block path subtracts the same amount from the table lead.

## Where the two sides diverge

| | Web (`engine.mjs`) | Android (`TypstPdfEngine` + `TypstNative`) |
| --- | --- | --- |
| footer strip | two passes, `foot=0` then `foot=1` for 2+ pages | no footer argument at all (F3) |
| photo | maps the blob to `/photo.img`, passes `photo`, `psize`, `pshape` | passes nothing; the photo never prints (F2) |
| fit level | renders at the block's `fitLevel` when not auto-fitting | same, since `6cc0c29` |
| template hash | `tplhash` input, `tpl-` keyword | same, through `renderLevel` |
| marks projection | `project.mjs`, combining marks stripped | `projectForRender`, same ranges |
| fonts | the locked pack | the locked pack, sha256-checked per file |

The first two rows are the whole divergence. Both change the page count, and the page count chooses the fit level, so
neither is cosmetic: they can put the same CV at two different levels on two platforms, which is exactly what the block
was supposed to prevent.

## What this audit could not do

No renderer on this machine: no typst, no `cvrender`, no Gradle, no `.so` that executes here. Every verdict above is a
reading of `template.typ` and `RenderSnapshot.kt` against each other, backed by the fork lane's 116-of-122 identical
result and its 0-of-6 failure. The fixes for F1 and F3 are written but unexecuted; F2 is not written at all; F4 is not
applied. The first thing a toolchain should do is re-run the block-vs-no-block comparison on the multi-page set, which is
the only fixture class that has ever caught anything.
