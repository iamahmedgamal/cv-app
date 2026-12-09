# Signing fingerprints: the two places, and the trap

Google sign-in and Firestore both check the certificate that signed the APK.
If the certificate is not registered, the app installs, opens, and then fails at
sign-in or at the first database call. Nothing in the build warns you.

Every signing certificate must be registered in BOTH places:

1. Firebase project settings, General, Your apps, the Android app
   (`app.cvbuilder.local` today): "Add fingerprint", type SHA-1.
   This also auto-creates an Android OAuth client for the package.
2. Google Cloud, APIs & Services, Credentials, the key named
   "Android key (auto created by Firebase)": under Application restrictions,
   Android apps, the row for the package must carry the same fingerprint.
   Add it inside the row editor (Add, fill package and fingerprint, press
   **Done**, then the page-level **Save**). Pressing the page Save without
   Done drops the row silently.

Missing 1 gives a code 10 error at sign-in. Missing 2 gives
API_KEY_ANDROID_APP_BLOCKED on every Firestore read and write, which looks like
"sync is broken" while sign-in itself appears fine.

## Registered today

Debug certificate used by the local build environment:
`1E:8C:02:A4:F8:12:2D:EA:FB:0D:1E:39:91:09:29:07:67:71:BC:90`
- Firebase Android app `app.cvbuilder.local`: registered (6 fingerprints total).
- Android API key restriction: registered (4 rows for the package).

Three older fingerprints were already on both lists before this one.

## Before a release build goes to anyone

- Build with the release keystore and read its fingerprint:
  `keytool -list -v -keystore <keystore> -alias <alias> | grep SHA1`
  or `apksigner verify --print-certs <apk> | grep SHA-1`.
- Register that SHA-1 in both places above. Do it before the first install, not
  after the first support message.
- When the package id changes (it is a placeholder now), the Firebase Android
  app and the API key row are both new: a fingerprint on the old package does
  nothing for the new one. Redo both.
- Debug and release builds cannot install over each other; a different
  certificate means uninstall first, which erases the local copy of the CVs.
