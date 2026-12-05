# android/parity: the native renders the web side cannot produce

The web-vs-Android compare needs PDFs from the **native engine**. The web lane can render anything the web engine can, so
the only thing this directory adds is native output. Three PDFs were asked for, at template hash `44cfd87af537`.

**Status: not produced.** Nothing on the machine that prepared this directory can render them. See "Why they are not
here" below, and do not put a PDF in this directory that did not come out of `cvrender` or a device build.

## The inputs (committed, ready to render)

| Input | Look | Case | Direction | Pages |
| --- | --- | --- | --- | --- |
| `inputs/02-en-experienced.clean-1.json` | `clean-1` | `02-en-experienced` | LTR | 1 |
| `inputs/02-en-experienced.sidebar-1.json` | `sidebar-1` | `02-en-experienced` | LTR | 1 |
| `inputs/02-en-experienced.band-1.json` | `band-1` | `02-en-experienced` | LTR | 1 |
| `inputs/06-ar-multi-page.band-1.json` | `band-1` | `06-ar-multi-page` | RTL | 2+ |

Each is the shipped case with `templateId` set to the look and **no `render` key**: the Android baseline is the template's
own path, so the comparison is block-free on both sides. They are derived from `engine-pdf/web/cases/` and contain nothing
else; regenerate with `jq 'del(.render) | .templateId="clean-1"' <case> > <input>`.

## What each PDF is evidence of

- **`02-en-experienced.clean-1.L0.pdf`** - the plainest look: no rail, no band, one page. The baseline every other
  comparison is anchored to. After `normalise-pdf.mjs` masks the `tpl-` tag it must match the web render byte for byte.
- **`02-en-experienced.sidebar-1.L0.pdf`** - the rail family: the only looks with an asymmetric start margin
  (start = end + rail width + gap) and a second reading column. It is where `rail-w`, `rail-gap`, `rail-pad` and the rail
  contact sizing either agree with the web or do not.
- **`02-en-experienced.band-1.L0.pdf`** - the band family: band fill, padding, outset, panel insets and the 0.5 section-gap
  multiplier on the first section. One page, so the footer strip is not in play.
- **`06-ar-multi-page.band-1.L0.pdf`** - the footer fix, and this is the one that matters most. It is the only one of the
  four where the engine's second pass fires: `foot=0`, count, `foot=1` for two pages or more. Its footer must sit 4 mm
  higher than the same case rendered with `foot=0`, and its page count must equal the web's. **This one cannot be produced
  by the current binary**: `libcvtypst.so` in this tree has no footer argument at all (see below), so a PDF from it would
  show the gap, not the fix.

## How to render them, once a binary exists

```sh
cvrender --template android/app/src/main/assets/pdf/template.typ \
         --data android/parity/inputs/02-en-experienced.clean-1.json \
         --level 0 \
         --fonts android/app/src/main/assets/pdf \
         --tplhash 44cfd87af537 \
         --out android/parity/02-en-experienced.clean-1.L0.pdf
```

`cvrender` prints one JSON line with `pageCount`; keep it. Repeat for the four inputs. The binary must be built from the
same Rust crate as the `.so`, and for the multi-page one it must be a build that accepts `--foot` (docs/OPEN-FOOTER-TWO-PASS.md).

## Why they are not here

The only native engine in this tree is `android/app/src/main/jniLibs/arm64-v8a/libcvtypst.so`: ELF aarch64, 51 MB, and it
exports exactly one JNI symbol, `Java_com_cvapp_pdf_TypstNative_renderLevel`. There is no `--foot`, no `renderLevelFoot`,
no host binary, no Rust crate in this repository, no `typst`, no Gradle, no Android SDK and no qemu on this machine. An
arm64 Android shared object cannot be executed here, and building either the host binary or a device APK is what Ahmed
stopped.

A PDF rendered by anything else - upstream `typst`, the web engine's WASM build - would look like parity evidence and be
none: it would not be the engine the app ships.
