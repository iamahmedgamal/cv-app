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

## Rebuilding the toolchain after a sandbox restart (2026-12-06)

A sandbox restart restores tracked files and nothing else. The JDK, the Android SDK and the Gradle cache live
outside the repo, so they come back missing and every gradle task fails at `sdkmanager` or `java`. What was in place
before the restart, and is enough again:

- JDK: Temurin 17.0.21.1+2 from `api.adoptium.net/v3/binary/latest/17/ga/linux/x64/jdk/hotspot/normal/eclipse`,
  unpacked to `~/dl/jdk-17.0.21.1+2`.
- Gradle 7.6.4 (`services.gradle.org/distributions/gradle-7.6.4-bin.zip`). The repo has no wrapper, so this is the
  only gradle there is. AGP is 7.4.2.
- Android SDK: `commandlinetools-linux-11076708_latest.zip` into `~/sdk/cmdline-tools/latest`, then
  `sdkmanager --sdk_root=$HOME/sdk 'platforms;android-33' 'build-tools;33.0.1' 'platform-tools'`. AGP also pulls
  build-tools 30.0.3 on its own at first build.
- `ANDROID_HOME=$HOME/sdk` is enough; no `local.properties` is needed, and writing one would dirty the tree for the
  frame stamp.

`google-services.json` is gitignored and does not survive either, and the build fails at
`:app:processDebugGoogleServices` without it. For host tests a placeholder is enough as long as it names the real
application id `app.cvbuilder.local` and carries one `client_type: 3` oauth client, because the code reads
`R.string.default_web_client_id`. A placeholder config makes the frames valid as UI evidence and invalid as evidence
about Firebase: re-download the real file from the console before any APK, signed build or Firebase behaviour test.

## Stamping frames

The harness refuses a frame that does not name its build. The stamp must be exactly `build=<short sha>` for the
commit the tree is on, with `buildDirty=0` and a clean `git status --porcelain --untracked-files=all`:

    gradle :app:testDebugUnitTest -PbuildStamp=build=$(git rev-parse --short HEAD) -PbuildDirty=0 --tests '...'

The full sha fails, and so does a bare sha. A one-minute gradle slice that times out is not a failed build: the next
invocation resumes from the tasks already done, so a first build takes several slices rather than one long one.
