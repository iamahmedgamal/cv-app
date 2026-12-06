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

## The app suite does not fit in one slice, and what that cost (2026-12-06)

`:app:testDebugUnitTest` cannot complete inside a ~110-second execution slice on this box: `ScreenHarnessTest`
alone is 37 shot tests and takes about 100 seconds, so every retry restarts the class from the beginning and the
task never reports. A red test can therefore sit unrun for hours and nobody notices, which is exactly what happened
to `PickerShotTest.drawsThePickerAt320dp` after `institutional-1` entered the tokens registry: the picker draws the
looks the engine template declares (19) and the test expected the whole registry (20), and the failure went unseen
because the suite was never run to completion.

Workaround, in use now: split by class.

    gradle :app:testDebugUnitTest -PbuildStamp=build=$(git rev-parse --short HEAD) -PbuildDirty=0 \
      --tests 'cv.app.ScreenHarnessTest'                        # 37 tests, ~100 s, one slice
    gradle :app:testDebugUnitTest -PbuildStamp=build=... -PbuildDirty=0 \
      --tests cv.app.AppBarShotTest --tests cv.app.AppViewModelSessionTest ...   # the other 18 classes, 42 tests, ~65 s

`:core:test` fits in one slice (37 classes). The real fix is a shorter harness - fewer full-screen shots per test,
or one shared composition instead of a fresh activity per shot - and it is a later item, not a today item. Until
then, a suite claim must name which halves ran and at which sha.

## Cross-device sync: what already exists (so the next lane does not rebuild it)

The local half is mostly written and provider-agnostic, in `android/core/src/main/kotlin/cv/core/`:

- `Sync.merge(local, remote, maxVersions)` returns a `SyncPlan` of a merged state plus concrete actions
  (`PushCv`, `PullCv`, `DeleteRemote`, `DeleteLocal`, `PushVersion`, `PullVersion`).
- `SyncEngine.tick(local, remote: RemoteStore)` applies that plan to a `RemoteStore`.
- `DocumentRemoteStore(uid, transport)` implements `RemoteStore` over a `DocumentTransport`
  (`get`/`list`/`put`), and `FirestoreTransport` is one implementation of that - the only Firebase-aware file.
- `SyncOwnership.permitsUpload(authenticatedUid)` is the guard that keeps a signed-out device from uploading, and
  `claim(uid, consent)` is the explicit, consent-carrying ownership hand-off.
- `SyncTest` covers 8 cases at that level: reinstall pulls everything back, one-sided changes cross over, newer
  wins on either side, versions union and cap at ten per CV, identical state writes nothing, a deleted CV does not
  come back, an edit after a deletion does, and only the changed CV is stamped.

Missing, and it is the piece that decides whether sync is correct: a two-device scenario driven through
`SyncEngine.tick` with an in-memory `DocumentTransport` - device A edits and syncs, device B syncs and sees it, both
edit the same CV and the newer one wins without either losing the other's other CVs, and a signed-out device never
writes. That test needs no Firebase and no network, so it is buildable while the Firestore rules gate is closed.
