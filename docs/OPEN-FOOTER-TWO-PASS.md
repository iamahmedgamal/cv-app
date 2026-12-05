# The biggest open item: the footer strip is never reserved on Android

Status: the Kotlin half is written and **unexecuted** (no JVM, Gradle or Android SDK on the machine that wrote it, and
the app build is stopped). The native half is not written and is not in this repository. Until it lands, an Android
multi-page CV is **not** the same document as the web render of the same CV.

## What the web engine does

`engine-pdf/web/engine.mjs`, `compile`:

```js
const compile1 = (data, level, foot) => typst.pdf({ mainContent: tpl, inputs: { data, level, foot, ... } });
const compile  = (data, level) => { const a = await compile1(data, level, 0); return pages(a) > 1 ? compile1(data, level, 1) : a; };
```

Two passes. The document is typeset with `foot=0`, the pages are counted, and it is typeset again with `foot=1` only when
it came out at two pages or more. `template.typ` turns that into the bottom margin: `mbot = my + (if foot == 1 { 5.2mm }
else { 1.2mm })`, i.e. 4 mm more strip reserved under the body so the footer does not sit on the last line.

It has to be two passes because the strip can change the page count: reserving 4 mm can push the last entry onto a new
page. A single pass cannot know whether it will need the strip before it knows how many pages it produced.

## What Android does today

`TypstNative.renderLevel(template, dataJson, level, fonts, tplHash)` takes no footer argument, `TypstPdfEngine.renderPdf`
makes one render call per fit level, and nothing in the app can set `foot`. So `sys.inputs.at("foot", default: "0")` in
the template resolves to whatever the native library passes, which is not the document's footer state because the
library never receives it.

Consequences, in order of how much they matter:

1. **Page counts can differ from the web render of the same CV.** The strip the web reserves is capacity Android keeps.
   A document near a page boundary typesets as one page on Android and two on the web, or two and three. The one
   requirement Ahmed set for this project is that the same CV comes out the same on both platforms; this is the largest
   known thing standing in the way of it.
2. **The footer draws into the body on multi-page documents.** The footer block is drawn inside the bottom margin. With
   no strip reserved it sits 4 mm lower than on the web, which is what the template-fork lane measured on 2026-12-05
   (footer 11.3pt low on every page of every multi-page case) once a render block was in play.
3. Nothing else moves. The footer's text, the hairline, the digit substitution and the "page k of N" rule are identical
   on both sides; only the reserved strip differs.

## What is staged in Kotlin (unexecuted)

Commit on `main` that carries this: see `git log --grep "footer strip"`.

- `TypstBackend.render(template, data, level, fonts, foot)` — the seam now carries the strip, 0 or 1.
- `TypstPdfEngine.compileWithFooter(d, level)` — the web rule, line for line: compile at 0, and compile at 1 only when
  the first pass came back at two pages or more. `render()` and every fit probe in `renderPdf` go through it, so a sweep
  costs up to eight compiles instead of four, which is what the web engine pays for the same rule.
- `FooterStripUnsupported` — thrown by a backend that cannot reserve the strip. The engine catches it, renders exactly as
  it does today, and stops asking. **This is why the staged code cannot regress anything:** with today's `.so` every
  render behaves as before.
- `TypstNative.renderLevelFoot(..., foot)` — the new JNI entry point. The library does not export it yet, so
  `JniBackend` catches the `UnsatisfiedLinkError`, clears its flag and falls back to `renderLevel`. Nothing else changes.
- The host test backends in `android/core/src/test` declare the same gap explicitly rather than silently typesetting
  without the strip.

## What the native side has to do

The crate is not in this repository (the host binary `cvrender` is built from it, per `PdfWrapperTest` and
`android/scripts/native-parity-masked.mjs`).

1. Accept `--foot 0|1` on `cvrender` and pass it into the Typst inputs as `foot`, exactly as the web engine passes
   `String(foot)`.
2. Export `Java_com_cvapp_pdf_TypstNative_renderLevelFoot` with the `foot: Int` argument, alongside the existing
   `renderLevel`.
3. Build the arm64 `.so` and the host binary.

That is a build, and builds are stopped. Nothing here should be attempted until Ahmed lifts that.

## How to prove it when it is built

1. Web: `renderLevel` a multi-page case (e.g. `06-ar-multi-page`) at level 0 and note the page count.
2. Native: the same case with `--foot 1` at level 0, and compare page count and the footer's bbox on the last page.
3. The parity gate: the two PDFs must agree in page count and in the position of the footer text, not only in text
   content. `engine-pdf/web/normalise-pdf.mjs` already masks the template tag, so a byte comparison is meaningful once
   the strip matches.
4. Repeat for a one-page case: the second pass must not fire, and nothing must change.

## Why this is written down here and not in a commit message

It is a cross-repository gap between two lanes, it silently changes the page count of the document the user sends to an
employer, and it is invisible in every test that renders one page. A commit message scrolls away; this file does not.
