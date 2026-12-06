# android/ — the native CV app (lane B)

Kotlin core resolver + Compose app, one ABI (arm64-v8a), native Typst engine over JNI.

## Building

```sh
export ANDROID_HOME=$HOME/android-sdk JAVA_HOME=$HOME/jdk17
~/gradle-7.6.4/bin/gradle :app:assembleRelease \
  -PcontractsDir=$HOME/work/contracts \
  -PnativeSoDir=/tmp/nativeso
```

None of the directories or binaries below is in this repository, and none is present on the box this queue was
checked on. Five tests read the two lane D properties: `PdfImportHostTest`, `PdfImportSweepTest` and
`WarningBreakdownTest` (app) need `importFixturesDir`; `ImporterTest` and `ImportPipelineTest` (core) need
`importerDir`. `nativeSoDir` gates three more, `TypstNativeSmokeTest`, `LongTokenRenderTest` and
`AllCasesRenderTest`, which load `libcvtypst.so` through JNI and throw `UnsatisfiedLinkError` without it.

The rule in both modules is the same: **a missing directory or binary is excluded by name and the run prints
`EXCLUDED, not run ...`**, so it can never look like a failure and never like a pass. A green suite is not a
claim about an excluded test. **None of those eleven has run** in the tree these patches were checked on.
Pass the properties and they run as before:

```sh
~/gradle-7.6.4/bin/gradle :app:testDebugUnitTest \
  -PcontractsDir=$HOME/work/contracts \
  -PimporterDir=$HOME/work/laned62g/kotlin/tests \
  -PimportFixturesDir=$HOME/work/laned62g/fixtures-lane-a \
  -PnativeSoDir=/tmp/nativeso
```

## Signing

**The app's release identity is the certificate with SHA-256
`11c8c454a89d61671a8528f7a73a24e8af786beeddb39a247dff0f625a6787b6`** (SHA-1
`C0:B5:E2:8C:F6:93:06:EF:A4:DC:6E:2F:55:E7:DD:3A:92:AB:26:D4`), created 2026-12-06 in
`cv-app-release.jks`, alias `cvapp`, RSA 4096, self-signed, valid 30 years to 2056-11-28. The keystore is not in
this repository and must not be: it lives outside the repo, and its password is in the vault item "cv-app release
keystore password (app.cvbuilder.local)". `android/release-signer.sha256` records the certificate.

**No keystore and no signing.properties are in this repository, on purpose.** A release build therefore needs a
keystore supplied from outside: put `local-release.jks` and `signing.properties` (a `storePassword=` line) in
`keystore/` and run `scripts/sign-apk.sh`, or sign with whatever key the release line uses.

No earlier signing key was recoverable. The first commit of this repo carried a note citing certificate
`e4282569a15673d62c570b054c43c4a9bfe0ce099bece926f8d5973615d17684`; the private key behind it was not on the
build machine, not in Drive, not in the vault and not in this repo's history, and a certificate without its key can
never sign again. So the 2026-12-06 key is the identity, not a fallback.

Consequence, stated rather than discovered later: any cv-app installed before 2026-12-06 was signed with something
else and will not install over a build signed with this key, so it has to be uninstalled once. Nothing is lost by
doing that - the app keeps its documents in private local storage and has no server-side copy. The sync transport
exists in the tree but has no call site yet.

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

## The ATS frame gate, restated

The old rule was "the queue frame is identical to the base frame except for the skill join". It stopped being true the
moment the queue changed the same screen twice, and a rule that fails on intended work gets widened quietly by the next
person or blames the wrong patch. The rule is now about attribution, not identity:

> A frame is accepted when every difference from its base frame is named here, attributed to a patch, and visible in the
> frame. An unexplained difference is a failure; an explained one is not.

The ATS screen, base 39b7dc6 to the queue, has exactly three:

| difference | patch | what it is |
|---|---|---|
| the skills print as one line, «Excel · التفاوض · C++» | 15 | the skill join this gate exists to check |
| the explanatory paragraph is longer | 12 | the AtsView the plain-text export added rewrote that copy |
| «٥ سنوات» prints as «5 سنوات» | 17 | the one-digit-system rule applied to the ATS text |

The third is a copy rule, not an accident: an Arabic CV prints Latin digits under patch 17, on this screen as everywhere
else. It should be read that way and not "fixed" back to Arabic-Indic digits.

Evidence that 15 stays inside that scope: a tree at all thirty patches with 15 reverted, shot with the same test, differs
from the thirty-patch frame only in the skills block and the reflow below it (rows 2135 to 2780 of 2800; everything above
the skills is byte-identical). The paragraph and the digits are the same in both, so they are 12's and 17's and not 15's.

## Running the tests on a 2 GB box

The screenshot harness and the shot classes each compile and run alone; two of them in one Gradle invocation
kill the daemon. Measured on the build box: `:app:testDebugUnitTest --tests "cv.app.ScreenHarnessTest"` alone
completes, `--tests "cv.app.EditorPagesShotTest"` alone completes in about 2m16s, and asking for both in one run
dies with "Gradle build daemon disappeared unexpectedly" after the first few frames, because the two test JVMs
plus the Kotlin daemon exceed the 1.9 GB the box has.

Run them one at a time, with the heaps pinned:

    gradle --daemon -Dorg.gradle.jvmargs=-Xmx700m -Dkotlin.daemon.jvmargs=-Xmx500m \
      :app:testDebugUnitTest -PcontractsDir=<tree>/contracts --tests "cv.app.EditorPagesShotTest" --console=plain

The harness writes `app/build/harness/<lang><tag>/<screen>.png`; the shot classes write
`app/build/harness/overflow/<tag>.png`. A frame from either is a Compose render on the host JVM, not a device
screenshot, and every report of one says so.

## Open copy dependencies

**`ui.versions.hint` says "The last 10 versions of this CV are kept on this phone."** That sentence is true today,
because versions live in the app's private files and nothing leaves the device. It stops being true the moment
versions follow the account rather than the device, which is what cross-device sync and Google sign-in in flight
would do. Whoever lands sync changes this string in the same patch, or the app tells the user their data is local
while it is not. Recorded here rather than changed now, because the sync design is not settled.

Where a UI string lives, since it surprised the build lane: `UiStrings` layers three sources, later winning, in this
order: `assets/contract/i18n/<code>.json`, then `assets/ui/<code>.json`, then `assets/contract/i18n/ui.<code>.json`.
A new key goes in the contracts set (`contracts/i18n/ui.<code>.json`, copied to the assets path), and `npm run check`
enforces ar/en parity there. The versions hint is in the older `assets/ui/<code>.json` layer, which is generated by
`android/scripts/gen_ui_strings.py`; changing it means changing the generator, not the JSON.
