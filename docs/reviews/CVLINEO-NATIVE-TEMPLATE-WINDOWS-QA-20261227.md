# Native template chooser — Windows QA follow-up

Exact source d952ed113ba071f103154fe358b3e7c481c26675 (tree 2d962839146ef60360e2da60ce863a23c351def4).

- Official JDK 17, Gradle 8.11.1, SDK 36 and BT35 installed in the existing isolated QA tooling. Offline build only; synthetic compile-only config. Versioned renderer candidate native SHA256 e168baa299c6204870a5a0163c7d1a5435d9857eb97f8f03d810428706b67ba6.
- First build encountered Gradle Metaspace at the configured 320 MiB; isolated retry with 2 GiB JVM heap / 768 MiB metaspace succeeded through app compile and assembleDebug.
- Actual TemplateSampleTest 2/2 passed: exact layout/variant/language/hash route and six tile mappings. Both PickerShotTest captures failed before Compose creation due missing Robolectric Windows DLL (native/windows/x86_64/robolectric-nativeruntime.dll, followed by RenderNodeNatives.nCreate UnsatisfiedLinkError). No screenshots or physical device check claimed. Combined test task failed, despite both focused logic tests passing.
- APK produced: app.cvbuilder.local.lab, ARM64, version 2 / 0.1.1-local. APK signature verification and zipalign -P 16 verification passed; dump permissions did not include INTERNET. 71,581,355 bytes, SHA256 c75346c49092d1146e52962aab947a6711858e56e2096f590a771ad9f976e793. Privately retained; not a production signed or staging-auth build. Not installed over any existing app.
- No user data, real account, actual service calls, Android device interaction or deployment. Next gate: actual native visual proof on a compatible host/emulator at 320dp and wide screenshot, with source already compiled.
