# Release line: what a real CV build needs, and what is already true (2026-12-08)

## Firebase

Project `rafeeq-cv` (number 32466981374) already existed; the app record `app.cvbuilder.local` is
`1:32466981374:android:ac993f32b1aba3c2d830af`.

The release certificate's SHA-1 `72:D2:13:55:9B:B3:BE:07:B3:92:7D:65:05:E2:AC:CB:64:5B:A8:F3` is registered
in two places, and both are needed:

1. Firebase -> Project settings -> the Android app's SHA certificate fingerprints.
2. Google Cloud -> APIs & Services -> Credentials -> the "Android key (auto created by Firebase)" API key ->
   Android restrictions. A fingerprint missing here makes every Firebase call from that build fail with
   API-key errors even though the app id is right.

`android/app/google-services.json` holds the real project values and is gitignored. The build proves it was
read: `aapt2 dump resources app-release-signed.apk` shows

- `string/default_web_client_id` = the project's Web client (client_type 3), which is the server client id
  Google sign-in needs;
- `string/google_api_key` and `string/google_app_id` = the project's key and the app id above.

Without a Web client there is nothing for `requestIdToken` to ask for; one exists in this project
("Web client (auto created by Google Service)").

## Who can sign in

Google Auth Platform -> Audience is set to **Testing**, with `ahmedgamalhq@gmail.com` as the only test user.
That is what makes "only his account can sign in" true at the provider, rather than only in app code.
Publishing the app later means switching this to In production, and nothing else in the app has to change.

## Signing

The release APK is signed by `android/scripts/sign-apk.sh` with the identity recorded in
`android/release-signer.sha256` (SHA-256 `0f7626f2...`, SHA-1 `72:d2:13:55...`, `CN=CV App, O=iJimmy, C=EG`), and
`android/scripts/check-signer.sh` refuses to let any other identity out. Verified 2026-12-09: both
`android/keystore/local-release.jks` and `android/keystore/cv-app-release.jks` hold that same certificate under the
alias `cvapp` (both 4278 bytes, dated 2026-12-08 02:13), and the store password is in
`android/keystore/signing.properties`, which is gitignored.

`android/app/build.gradle.kts` has no `signingConfig` on purpose: Gradle builds `app-release-unsigned.apk` and the
script signs it afterwards, so the signing step is visible instead of implicit. A debug build is signed by the debug
key instead (SHA-1 `1e:8c:02:a4...`, the fingerprint registered in Firebase), which is why a debug APK signs in but is
not a release artifact.

## Still open on this line

- ~~Firestore security rules for `rafeeq-cv` are not written down in this repo.~~ Written, deployed to `rafeeq-cv` and
  re-read from the server after publishing (`firestore.rules` at `e3701e6`), with 7/7 emulator tests in `rules-tests/`.
  A deleted account's marker cannot be deleted or nulled and only the wipe may delete documents.
- Sign-in, sync and the PDF export have not been exercised on a phone in this tree. A release build that
  installs is not the same claim as a sign-in that works.
