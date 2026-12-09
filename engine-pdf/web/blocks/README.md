# Render blocks for the template parity runs

The unchanged `render` object that `RenderSnapshot.build` returns, one file per look and per fit level, so the template's
block branches can be measured instead of assumed. Each file is the object alone, not wrapped in a case.

## The sets

| Directory | Files | Inputs |
| --- | --- | --- |
| `.` | `<look>.L<level>.json`, 19 looks x levels 0-3 = 76 | case `02-en-experienced`, A4, LTR, margins `normal`, `fontSizeScale` 1.0, accent `#141414` |
| `tokens/` | `<look>.L<level>.json`, 10 looks x 4 = 40 | the same, with `accent` set to that look's `templates.items.<look>.colour` in `contracts/tokens.json` |
| `stress/` | 6 | case `06-ar-multi-page`, A4, **RTL**, margins `normal`, accent `#141414`; looks `sidebar-1`, `band-1`, `creative-1` at levels 0 and 3, and `band-1` at level 0 with `fontSizeScale` 1.4 |
| `letter/` | 38 | the base inputs on **Letter** (215.9 x 279.4), 19 looks at levels 0 and 3. Only the page differs from the base set |
| `rtl/` | 38 | the base inputs in **RTL**, 19 looks at levels 0 and 3. Only `inputs.dir` differs from the base set |

The last two exist because the base set holds page size and direction fixed, and both are things the block stores. They
cover levels 0 and 3 rather than all four: the level axis is already covered 4-deep in the base set, and each of these
files differs from its base counterpart in exactly one field, so the full grid would be 152 copies of a one-field delta.

`MANIFEST.json` lists every file with its sha256, its inputs and the template sha256 the blocks were built against
(`b6ae604db388`). `gen.py` wrote all of it.

## Footer, and why every block says false

`inputs.footer` is `false` in every block, because that is what the app writes: `AppViewModel.snapshotFor` passes
`footer = false` unconditionally, since a document does not decide whether it prints page numbers.

The footer strip is a render-time input, not a stored one. `engine.mjs` compiles a case with `foot=0`, counts the pages,
and recompiles with `foot=1` only when there is more than one page. The template adds the 4 mm footer allowance from that
input (`mbot = block + 4mm if foot == 1`), and the block stores the bottom margin without it (`13.2mm` for clean-1). So a
block is correct for both passes and neither pass needs a different block.

This is what the fork lane caught on 2026-12-05: the first block-reading template took `foot` from `rb.inputs.footer`
instead of the engine input, so 6 of 6 stress renders (case 06-ar-multi-page) kept the one-page bottom margin and drew
the footer 11.3pt lower on every page. Fixed in the template at `b6ae604db388`: `foot` now always comes from
`sys.inputs`, and `inputs.footer` is a record of what the document was when it was stored, read by nothing.

## Accent, and why the base set is #141414 everywhere

`snapshotFor` reads the document's own `style.accent` first and falls back to the look's colour in `tokens.json`. Case
`02-en-experienced` sets `style.accent: "#141414"`, so the block that case would actually carry is `#141414` for every
look, and that is what the base set holds. A block that carried a colour the case does not have would fail a
block-vs-no-block comparison for a reason that is not a template defect.

`tokens/` exists for the colour paths: those blocks carry the look's signature colour, which is what a document with no
accent of its own would store.

## Putting one into a case

The block is the top-level `render` key, and the case's own `templateId`, `page`, `dir` and `style` must agree with it:
the template panics when `render.templateId` names a different look than `data.templateId`.

```sh
node -e '
const fs=require("fs");
const c=JSON.parse(fs.readFileSync("engine-pdf/web/cases/02-en-experienced.resolved.json","utf8"));
const b=JSON.parse(fs.readFileSync("engine-pdf/web/blocks/clean-1.L0.json","utf8"));
c.templateId=b.templateId; c.render=b; fs.writeFileSync("/tmp/with-block.json", JSON.stringify(c));
'
```

Two ways to make the measurement say nothing:

- **A direction that does not match.** `inputs.dir` must be the case's own direction. The base set is `ltr`; merging an
  `ltr` block into an `rtl` case flips the layout silently, because the template takes `isr` from the block.
- **A level that does not match.** `fitLevel` must be the level the render is asked for. At any other level the template
  ignores the block and derives from its table (that is the fit sweep's behaviour by design), so a level-2 block rendered
  with `level=0` measures the no-block path and proves nothing.

The expected result for a block fixture is equality with the same case rendered without a block, at the same level, with
the same `foot`. Anything else is a divergence between what the block stores and what the template derives.

## Provenance

`gen.py` is a line-for-line transcription of `cv.core.RenderSnapshot.build`, not a second implementation. The machine
that wrote these files has no JVM, Gradle or Android SDK, so the function could not be called. `gen.py` refuses to write
anything unless it reproduces the 20 values the Kotlin tests assert.

The settling check is committed and unrun: `RenderBlockFixturesTest` (android/core/src/test) rebuilds every file here with
the shipped `RenderSnapshot.build` and fails with the path that differs. So the first Gradle run either confirms these
fixtures or names the exact value the transcription got wrong. A failure there is not a reason to edit the fixture: it
means `gen.py` and `RenderSnapshot` disagree, and `RenderSnapshot` wins.
