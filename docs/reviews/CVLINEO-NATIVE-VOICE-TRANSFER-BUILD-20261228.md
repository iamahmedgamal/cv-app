# Subsequent native voice transfer build evidence — 2026-12-28

Supersedes the earlier cloud-only compiler limitation in the accompanying source handoff. Exact checked-out source: `0ab93fe18d83f1b0f11525b6f4399741a08a96f0`; previous actual native template source `29c8f2c46116a70b456a4386edbf6ec9b3e7027e`. Windows isolated checked-out worktree, existing portable JDK, Gradle 8.11.1 and Android SDK36, existing verified offline renderer SHA-256 `e168baa299c6204870a5a0163c7d1a5435d9857eb97f8f03d810428706b67ba6`. No real Firebase config or account: initial ordinary debug test stopped missing Google Services config; the subsequent successful build uses a fictional local-only placeholder in the private untracked checkout and explicitly isolated lab flags. Nothing uploaded to a service.

Focused command (substitute the existing verified offline renderer directory):
```
gradle --offline --no-daemon --console=plain -PcvOfflineLab=true -PcvVoiceLab=true -PcvLabNativeDir=<verified-offline-native-dir> :app:testDebugUnitTest --tests cv.app.VoiceDraftRulesTest
```

Actual observed result: **BUILD SUCCESSFUL in 1m 2s**; 32 actionable tasks, 29 executed, 3 up to date. Full app `:app:compileDebugKotlin` and `:app:compileDebugUnitTestKotlin` succeeded. Test XML `cv.app.VoiceDraftRulesTest`: **8 tests, 0 skipped, 0 failures, 0 errors**:
- multilineTranscriptAppendPreservesEarlierDraftAndRequiresValidCombinedLimits
- explicitReviewIsRequiredAndMissingFactsAreNotInvented
- educationAndLanguageValidationAndExplicitBulletLines
- transcriptTransferRejectsUnknownFieldDatesAndInvalidLengthWithoutGuessing
- profileOnlyNeverAutomaticallyAddsExistingCvAndInvalidTargetAbstains
- transcriptCannotOverwriteAnAlreadyFilledSingleField
- selectedCvOnlyAndExistingFactsPreserved
- exactDatesOnlyArabicDigitsAndPresentWithoutGuessing

The actual merged manifest package `app.cvbuilder.local.lab.voice` has no INTERNET permission. Test focus intentionally limited; unrelated renderer/device test suites not run. No APK produced or installed, no microphone recognition/device screen QA performed, no release, endpoint, billing, or production change. Source code identical to the tested commit; this added evidence note is documentation only.
