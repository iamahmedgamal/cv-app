# android/ — the native CV app (lane B)

Kotlin core resolver + Compose app, one ABI (arm64-v8a), native Typst engine over JNI.

## Building

```sh
export ANDROID_HOME=$HOME/android-sdk JAVA_HOME=$HOME/jdk17
~/gradle-7.6.4/bin/gradle :app:assembleRelease \
  -PcontractsDir=$HOME/work/contracts \
  -PnativeSoDir=/tmp/nativeso
```

The two properties below are **required** for the unit suite, not optional. Without them three
PDF-import tests fail because they cannot find lane D's test data — that is an invocation fault,
not a regression:

```sh
~/gradle-7.6.4/bin/gradle :app:testDebugUnitTest \
  -PcontractsDir=$HOME/work/contracts \
  -PimporterDir=$HOME/work/laned62g/kotlin/tests \
  -PimportFixturesDir=$HOME/work/laned62g/fixtures-lane-a \
  -PnativeSoDir=/tmp/nativeso
```

## Signing

**No keystore and no signing.properties are in this repository, on purpose.** A release build
therefore needs a keystore supplied from outside: put `local-release.jks` and `signing.properties`
(a `storePassword=` line) in `keystore/` and run `scripts/sign-apk.sh`, or sign with whatever key
the release line uses. The published APK is signed by certificate
`e4282569a15673d62c570b054c43c4a9bfe0ce099bece926f8d5973615d17684`; a different key breaks
updates over an installed copy.

## Template and fonts

`app/src/main/assets/pdf/template.typ` must match the engine's template byte for byte, and its
sha256 must equal `Engine.kt`'s `TEMPLATE_SHA_PREFIX` (first 12 chars). A template change is **two
files**: `template.typ` and the engine's `template.typ.sha256` lock, or every engine render
hard-fails with "refusing to render a stale or edited template".

## Third-party notice

`THIRD-PARTY-NOTICES.md` says what ships from other projects: the native engine's provenance (Typst 0.14.2, Apache-2.0
reproduced in full) pinned to the sha256 of the `.so` that is actually in the tree, plus the path of each font's licence
text. CI's `notice` job recomputes that hash and fails when the binary on disk no longer matches it, so a rebuilt `.so`
cannot ship under an old notice.

## The biggest open item: the footer strip is never reserved on Android

The web engine typesets a document twice: `foot=0`, count the pages, and `foot=1` only when it came out at two pages or
more, because reserving the 4 mm footer strip can change the page count. Android cannot do this at all today:
`TypstNative.renderLevel` takes no footer argument and `renderPdf` makes one render call per level.

So a multi-page CV can have a different page count on Android than on the web render of the same document, and its footer
draws 4 mm lower. The same CV coming out the same on both platforms is the requirement this project exists for, and this
is the largest known thing standing in the way of it.

The Kotlin half is written and unexecuted: the footer argument on `TypstBackend`, the second pass in
`TypstPdfEngine.compileWithFooter`, and `TypstNative.renderLevelFoot`. With today's `.so` every render behaves exactly as
before, because the backend reports that it cannot reserve the strip and the engine falls back.

**docs/OPEN-FOOTER-TWO-PASS.md** has the whole thing: what the web does, what Android does, what the native crate has to
add (`--foot` on `cvrender`, the `renderLevelFoot` JNI symbol, a new `.so`), and how to prove parity once it is built.

## Device checklist: what only a phone can settle

These are the things no test on either machine can close. Each one is a check on a real device with the real `.so`.

1. **The same CV at the same fit level has the same page count on web and Android.** Take a CV that overflows one page
   at level 0, render it on the web with fit on, and render the same document on the phone. Same chosen level, same page
   count. The rule is now one rule in both trees (`chooseFit`, called from `renderCore` and from `TypstPdfEngine.renderPdf`),
   but a rule that agrees on paper has never seen a real page box, and the two renderers are still different programs.
2. **Footer strip parity**, once a native build exists: the two-pass `foot=0` / `foot=1` render and the 4 mm it moves. This
   is the open item above, and it stays open until the crate exports `renderLevelFoot`; see **docs/OPEN-FOOTER-TWO-PASS.md**.
3. **A photo in the header** never adds a page (docs/AUDIT-BLOCK-COMPOSITION.md, F2).
4. **The band family's fill, padding and outset** draw at the stored values (same audit, F4).

## What is not proved here

Nothing in this tree has run on a device. The arm64 library has never executed; JNI is proved only
on an x86_64 host build of the same library. PDF import and picker feel are unproven on a phone.
