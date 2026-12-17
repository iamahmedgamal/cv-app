# First run on a device: what to look at, and what is proven

Written the evening the tree first compiled. The APK exists and is **not in this box**: it was produced by the lane that
has the Android toolchain (`app-debug.apk`, 41,351,938 bytes, package `app.cvbuilder.local`, versionCode 2, debug-signed,
arm64 only). Nothing in this file was seen on a device. It is the checklist and the map, not the evidence.

## What is proven

- The tree compiles and packages at commit 3574773: `:core` and `:app`, resources, manifest, google-services and dex
  merge all succeed.
- The APK carries the 51 MB arm64 engine (`libcvtypst.so`).
- The web app is proven end to end by committed scripts: import, preview, PDF export, tracker, letter, rating.

## What is not proven, and cannot be from here

- That the app installs and opens. Nobody has run it.
- That the engine renders a page on a phone. The only engine binary in the tree is arm64, so a render is a device check
  and nothing else.
- That Google sign-in works. The client config is correct and carries no certificate hashes; four SHA-1s are registered
  in the console and it is not confirmed that the key signing this build is one of them.
- Anything about layout at a real font scale on a real screen.

## Screen one: Home

The app opens on Home. From the source (`HomeScreen.kt`, `MainActivity.kt` starts the stack at `Screen.Home`):

- The app bar carries the screen title, a save-state badge, and a settings icon.
- If there are no CVs yet, a card is the first thing: the profile block with an "edit profile" action, then two rows,
  cover letters and the website. That ordering is deliberate: with nothing to show, the profile is the next step.
- Each CV is one row: its name as the title (or the role it targets, when the name is just the CV's language), a
  subtitle of language and template in the UI language, a chevron, and an overflow menu holding duplicate and delete.
  Tapping anywhere on the row opens the CV.
- At the bottom, one primary action (new CV) and one quiet action beside it (import).

## Screen two: the CV editor

Opening a CV lands on the editor (`CvEditor.kt`) with three tabs: write, design, check. The first tab is where a person
starts:

- A preview chip toggles the live page beside the fields.
- The field groups follow the CV's own sections, in the CV's language, right to left for Arabic.
- The bar carries the page count when the engine has produced a page, and an overflow with export, versions and
  snapshots.

## The checklist for whoever holds the phone

1. Install. It is debug-signed and arm64: an arm64 phone or emulator, and uninstall any earlier build signed with a
   different key first.
2. Open. Home appears with the empty-state profile card if there are no CVs, or the CV list if there are.
3. New CV. A name prompt, then the editor on the write tab.
4. Type one line in the summary. The preview chip should show the page with that line within a second or two. If the
   preview stays blank, the engine did not render and that is the finding, not a layout bug.
5. Export. The PDF should open in a viewer. This is the first real test of the arm64 engine.
6. Rotate, and raise the system font to its largest. The tab row and the field cards are the places that broke before.

Anything that fails in 3, 4 or 5 is an engine or packaging problem and comes back to this lane. Anything that fails in
6 is layout and also comes back here. Anything that fails in 1 or 2 is the build, and goes back to the toolchain lane
with the log.

## What runs without a phone

The shared logic has a real test suite, and it runs on a machine with no Android SDK and no device:

```bash
cd android
./gradlew :core:test          # Gradle 8.5 wrapper is committed; needs a JDK 11, nothing else
```

Measured on 14 December 2026, on one CPU and no emulator: **44 test classes, 193 tests, 0 failures, 0 errors,
0 skipped**. `:app` is only included when `ANDROID_HOME` (or `local.properties`) points at an SDK, so the test run
never needs one.

Five suites are held back unless a property points at the binary or the tree they read, and the build prints their
names instead of hiding them:

- `cv.core.PdfWrapperTest`, `cv.core.MarksProjectionTest`, `cv.core.ArDatesHostTest` — need `-PcvrenderBin=<the renderer>`.
- `cv.core.ImporterTest`, `cv.core.ImportPipelineTest` — need `-PimporterDir=<the importer fixture tree>`, which is not
  in this repository. Pointing it at the importer's source directory makes all five cases throw `NullPointerException`;
  that is a missing fixture, not a passing run.

What this does not prove: nothing about the APK, the screens, Compose, Firebase, or `pdfbox-android` on a phone. Those
still need a device or an emulator, and this machine has neither.
