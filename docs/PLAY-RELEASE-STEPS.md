# Release steps that do not depend on the product name

Everything here is prepared so that the day the name arrives the only work left is a rename plus the console clicks below.
Nothing in this file has been done against the Firebase or Play consoles; those need the owner's account and his word.

## What is already prepared in the repo

- The package id lives in one place: `android/gradle.properties` (`cvPackageId`). `android/app/build.gradle.kts` reads it.
- The release keystore and its password are in the vault (`CV app release keystore`, `CV app release keystore password`).
- Firestore rules are in the repo (`firestore.rules`, `firebase.json`) and match what is deployed on `rafeeq-cv`.
- The sync path, its ownership gate and the shape the web writes are covered by tests (`SyncCallSiteTest`,
  `SyncOwnershipTest`, `TwoDeviceSyncTest`, `WebShapeTest`, `web/scripts/test-shape.mjs`).

## Steps the moment the name and package id are chosen

1. Set `cvPackageId` in `android/gradle.properties` to the final id (for example `com.<name>.cv`). Nothing else in the
   build refers to the id.
2. Firebase console, project `rafeeq-cv`: add an **Android** app with that package id and the app's display name. Download
   the new `google-services.json` and replace `android/app/google-services.json`. The old file is tied to
   `app.cvbuilder.local` and the build fails without this.
3. Firebase console, same Android app: add the **SHA-1 of the release keystore** under App check / SHA certificate
   fingerprints. Also add the debug keystore's SHA-1 if debug builds need sign-in.
4. Google Cloud console, project `rafeeq-cv`, APIs & Services → Credentials → the Android API key: add the same SHA-1s to
   the key's **Application restrictions** (Android apps → package name + SHA-1). Both places are required; with only one,
   Firebase calls fail while the app looks correctly configured.
5. Play Console: create the app with that package id (irreversible), then upload the signed AAB/APK. Data safety form:
   the app collects the account's email and stores CVs in the account; photos are not uploaded (the sync strips the photo
   reference before it leaves the device).
6. Build the release artifact with the release keystore from the vault; keep `versionName`/`versionCode` under our control
   and never bump them without the owner's word.

## Ordering that matters

- Do not create the Play app before the id is final: the id is permanent.
- Do not enable sign-in for the public before the OAuth consent screen is published and the owner's `OWNER_EMAIL` check is
  removed; today the site refuses any account but his.
- Do not upload anything to `rafeeq-cv` from a build that still has `app.cvbuilder.local` registered: the client id in
  `google-services.json` would not match the package.
