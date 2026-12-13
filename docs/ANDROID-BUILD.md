# Building the Android app from a clean checkout

The web half is proven in this repo by scripts that print what they did. The Android half is not: no machine this lane
ran on has had the Android SDK, so `android/` has been read but never compiled here. This page is what a lane with the
toolchain needs to produce the first real APK, and it is written so that lane does not have to read the tree to find out.

## The one command

```bash
GRADLE=/path/to/gradle-7.6.4/bin/gradle python3 scripts/local-build.py :app:assembleRelease
```

For a debug APK (no keystore needed):

```bash
GRADLE=/path/to/gradle-7.6.4/bin/gradle python3 scripts/local-build.py :app:assembleDebug
```

`scripts/local-build.py` is the entry point, not a convenience wrapper: it runs the Firebase preflight first and refuses
to start Gradle when the client configuration is missing or does not match the project. It then resolves Gradle in this
order — `$GRADLE`, then `gradle` on `PATH`, then the two paths earlier lanes used — and prints which one it picked, so
a build log always says what ran.

## What the machine needs

| Requirement | Why | How to check |
|---|---|---|
| JDK 17 | AGP 7.4 / Kotlin in this tree | `java -version` |
| Android SDK, platform 33 + build-tools | `compileSdk = 33`, `targetSdk = 33` | `sdkmanager --list_installed` |
| `ANDROID_HOME` (or `sdk.dir` in `android/local.properties`) | without it `settings.gradle.kts` leaves `:app` out and only `:core` builds | `echo $ANDROID_HOME` |
| Gradle 7.6.4 | there is no wrapper in the tree and Gradle is not vendored | `gradle --version` |
| `android/app/google-services.json` for project `rafeeq-cv` | the Google-services plugin reads it; it is gitignored and must not be committed | the preflight |
| release keystore + `android/signing.properties` | only for `assembleRelease`; `assembleDebug` needs neither | `android/scripts/check-signer.sh` |

The preflight checks, in order: the file exists, it is valid JSON, `project_info.project_id` is `rafeeq-cv` with project
number `32466981374`, exactly one Android client for `app.cvbuilder.local`, the web token audience is present, and git
still ignores the file. It never prints a key.

## What was verified here, and what was not

Verified in this box, without an SDK:

- The preflight runs and refuses cleanly when the configuration is absent:
  `Build preflight refused: download google-services.json for rafeeq-cv / app.cvbuilder.local into android/app`.
- With a structurally valid configuration present the preflight passes and the script resolves Gradle from `$GRADLE`
  (proved with `GRADLE=/bin/echo`, which printed `Using gradle: /bin/echo` and then the task name).
- `settings.gradle.kts` includes `:app` only when an SDK or `includeApp` is present, so a machine without the SDK builds
  `:core` alone instead of failing at configuration.

Not verified anywhere yet:

- That `:app` compiles. Nothing in this lane has run `kotlinc`, `aapt2` or the Android Gradle Plugin.
- That the shipped arm64 `libcvtypst.so` renders on a device. The only engine binary in the tree is
  `android/app/src/main/jniLibs/arm64-v8a/libcvtypst.so`; there is no x86_64 or host build, so a PDF render is a device
  check and nothing else.
- That the release keystore in the vault still matches `android/release-signer.sha256`.

## What to send back

The full build log, and on failure the first error, not the summary. If the failure is in this tree rather than the
machine (a missing resource, a Kotlin error, a Gradle DSL mismatch), it comes back here and gets fixed here.
