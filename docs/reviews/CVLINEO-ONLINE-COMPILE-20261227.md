# Exact integrated strict online debug compile — 27 Dec 2026
Source: integrated candidate 1cc88163d30d4f780d2525182c7da66f9b8bb53b; subsequent docs-only 427da4403b791c8509f3eac54af4590175d2b140 retains the exact Android subtree 6e14c89a0c221488fe200cd35befd1f2b7014f23. No live Firebase, real account, real user CV, signing key, published APK/AAB, production deployment or main modification.

Actual cold-cache official JDK17/Gradle8.11.1/SDK36/BT35 toolchain restored from verified official hashes. Strict versioned renderer candidate extracted privately from authorized prior QA APK; ELF64 AArch64, exact SHA256 e168baa299c6204870a5a0163c7d1a5435d9857eb97f8f03d810428706b67ba6, all three JNI renderLevel, renderLevelFoot, renderLevelPhoto symbols. Compile-only `app.cvbuilder.onlineqa`, ignored synthetic Google Services fixture **never launched**. BUILD SUCCESSFUL in 10m16s, 51 of 51 Gradle tasks executed.

Executed focused tests (not the entire repository test suite):
- LayoutVersionTest 3/3 and VersionedWorkspaceTest 4/4, actual Kotlin core, zero failures/skips.
- AutoSyncQueueTest 5/5 (bounded coalescing, stale UID/epoch exclusion, conflict stop, bounded follow-up, rate budget across reopen).
- PdfExportPreflightTest 2/2 (unknown/unmeasured layout blocked, prepared one-shot PDF stale/non-PDF rejection).
- 14/14 total actual, no failures. External binary-dependent render/import tests explicitly excluded (native JNI runtime, actual PDF text/layout/device, not certified by package build). Prior actual editor/browser evidence and source guards stand independently.

Artifact inspection: generated BuildConfig CV_VERSIONED_EXPORT=true, CV_OFFLINE_LAB=false, synthetic AI flags=false, package app.cvbuilder.onlineqa min24 target36 version 0.1.1-local / 2; merged normal manifest with INTERNET and FirebaseInitProvider (not offline bypass). APK SHA256 c73131071385bc9518f605e40386b7796c018d2abb676007145d7e15ace79bc0. Packaged pinned ARM64 .so 47,048,048 bytes, uncompressed 16KiB aligned at offset 15515648; all four packaged versioned Typst template SHA256 exactly match frozen manifest. No APK or synthetic config committed and no install/run performed. APK is a compile proof only, NOT a user-ready or Play candidate.

Build reproduction (isolated project with ignored synthetic compile-only config, validated private renderer path; avoid real auth):
```sh
gradle --no-daemon --max-workers=2 -PcvPackageId=app.cvbuilder.onlineqa \
  -PcvVersionedExport=true -PcvVersionedNativeDir=/path/to/validated/arm64-parent \
  -PcontractsDir=/path/to/source/contracts \
  :core:test --tests cv.core.VersionedWorkspaceTest --tests cv.core.LayoutVersionTest \
  :app:testDebugUnitTest --tests cv.app.AutoSyncQueueTest --tests cv.app.PdfExportPreflightTest \
  :app:compileDebugKotlin :app:assembleDebug
```

Remaining: actual real-authorized provider sign-in on isolated staging, Google OAuth registration for real test package/cert, LinkedIn provider broker and deliberate account linking, real cross-device sync conflict/offline on native+web, actual Android export/preview/RTL/local font and device screenshots on final branch, release signing/Play policy gates. Keep production untouched and never substitute the synthetic QA fixture into actual deployment.
