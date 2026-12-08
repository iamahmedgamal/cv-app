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

The release APK is `app-release-signed.apk`, signed by `scripts/sign-apk.sh` with the identity in
`release-signer.sha256` (`0f7626f2...`), and `scripts/check-signer.sh` refuses to let anything else out.
The keystore and its password are in the vault, not here.

## Still open on this line

- Firestore security rules for `rafeeq-cv` are not written down in this repo. No real CV should be uploaded
  until owner-only rules exist.
- Sign-in, sync and the PDF export have not been exercised on a phone in this tree. A release build that
  installs is not the same claim as a sign-in that works.
