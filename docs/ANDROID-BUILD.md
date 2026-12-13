# Building the Android app from a clean checkout

The web half is proven in this repo by scripts that print what they did. The Android half is not: no machine this lane
ran on has had the Android SDK, so `android/` has been read but never compiled here. This page is what a lane with the
toolchain needs to produce the first real APK, and it is written so that lane does not have to read the tree to find out.

## The one command

```bash
GRADLE=$HOME/dl/gradle-7.6.4/bin/gradle python3 scripts/local-build.py :app:assembleRelease
```

`$HOME/dl/gradle-7.6.4/bin/gradle` is the layout earlier lanes used; substitute wherever the distribution was unpacked.
If `gradle` is on `PATH`, `GRADLE` can be left off entirely and the script will find it.

For a debug APK:

```bash
GRADLE=$HOME/dl/gradle-7.6.4/bin/gradle python3 scripts/local-build.py :app:assembleDebug
```

Either task produces an unsigned APK. Signing is a separate step with the keystore, which is not in the repo:
`android/scripts/sign-apk.sh` takes `app/build/outputs/apk/release/app-release-unsigned.apk` and writes a signed copy.

`scripts/local-build.py` is the entry point, not a convenience wrapper: it runs the Firebase preflight first and refuses
to start Gradle when the client configuration is missing or does not match the project. It then resolves Gradle in this
order — `$GRADLE`, then `gradle` on `PATH`, then the two paths earlier lanes used — and prints which one it picked, so
a build log always says what ran.

## What the machine needs

| Requirement | Why | How to check |
|---|---|---|
| JDK 11 or newer (17 is what earlier lanes used) | AGP 7.4.2 and Kotlin 1.9.22 target Java 11 | `java -version` |
| Android SDK, platform 33 + build-tools | `compileSdk = 33`, `targetSdk = 33` | `sdkmanager --list_installed` |
| `ANDROID_HOME` (or `sdk.dir` in `android/local.properties`) | without it `settings.gradle.kts` leaves `:app` out and only `:core` builds | `echo $ANDROID_HOME` |
| Gradle 7.6.4 | there is no wrapper in the tree and Gradle is not vendored | `gradle --version` |
| `android/app/google-services.json` for project `rafeeq-cv` | the Google-services plugin reads it; it is gitignored and must not be committed | the preflight |
| release keystore + `android/keystore/signing.properties` | only to turn the unsigned release APK into an installable one; the build itself needs neither, because the tree has no `signingConfig` | `android/scripts/check-signer.sh` |

The preflight checks the *shape* of `google-services.json`, not that Firebase issued it: a hand-written file with the
right fields passes it, and that is what happened in this box. A green preflight means the build will configure, not that
sign-in will work.

The preflight checks, in order: the file exists, it is valid JSON, `project_info.project_id` is `rafeeq-cv` with project
number `32466981374`, exactly one Android client for `app.cvbuilder.local`, the web token audience is present, and git
still ignores the file. It never prints a key.

## What was verified here, and what was not

Everything in that table except `google-services.json` is a free download or an environment variable, and none of the
downloads needs an account. The one thing that is not a download is
`android/app/google-services.json`: it belongs to the Firebase project and git ignores it. **This box does not have it**,
so a lane that builds needs it supplied from the Firebase console for `rafeeq-cv` / `app.cvbuilder.local`, or the copy
reconstructed from the December 8 release APK. Without it the preflight refuses before Gradle starts.

Verified in this box, without an SDK:

- The preflight runs and refuses cleanly when the configuration is absent:
  `Build preflight refused: download google-services.json for rafeeq-cv / app.cvbuilder.local into android/app`.
- With a structurally valid configuration present the preflight passes and the script resolves Gradle from `$GRADLE`
  (proved with `GRADLE=/bin/echo`, which printed `Using gradle: /bin/echo` and then the task name). That configuration
  was hand-written to the same shape as the real one, and it passed: the preflight checks the shape of the file, not
  that Firebase issued it. It cannot tell a reconstructed config from a real one, so a passing preflight is not evidence
  that the app will sign in.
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
