# Steps that need the owner's hand

Written 2026-12-09. English only, because every button below is labelled in English on the screen.
Nothing here has been done: no consent screen published, no Play app created.

## A. Open sign-in to any Google account (project rafeeq-cv)

1. Open https://console.cloud.google.com and pick the project `rafeeq-cv` in the project selector at the top.
2. In the left menu open `APIs & Services`, then `OAuth consent screen` (this page is now titled `Google Auth Platform`).
3. Open `Branding`. Fill `App name`, `User support email`, `Developer contact information` → click `Save`.
4. Open `Audience`. Check `User type` is `External`, then click `Publish app` → `Confirm`.
5. Open `Data Access`. Confirm the only scopes listed are `openid`, `.../auth/userinfo.email`, `.../auth/userinfo.profile`. Click `Cancel` if a wizard offers more scopes.
6. Open `Clients`. Open the Web client and confirm `Authorized JavaScript origins` contains `https://cv-studio-0i4.pages.dev`.
7. Tell me it is published. My step after that: remove the `OWNER_EMAIL` line from `web/src/firebase.js` and deploy.

## B. Package id and Play (only after the name is chosen)

1. Firebase console → project `rafeeq-cv` → `Project settings` → `Your apps` → `Add app` → Android.
2. Enter the final `Android package name` (for example `com.<name>.cv`) → `Register app`.
3. Download `google-services.json` and give it to me; it replaces `android/app/google-services.json`.
4. Firebase → `Project settings` → the new Android app → `Add fingerprint`: the SHA-1 of the release keystore (I have it in the vault) and the debug keystore's SHA-1.
5. Google Cloud console → `APIs & Services` → `Credentials` → the key named `Android key (auto created by Firebase)` → `Application restrictions` → `Android apps` → add the package name with both SHA-1s → `Save`.
6. Play Console → `Create app`: `App name`, `Default language`, `App or game`, `Free or paid`, accept the declarations → `Create app`.
7. Upload the signed AAB, then complete `Data safety` (account email collected, CVs stored in the account, photos not uploaded).

## The first step, and what breaks in the wrong order

First step: A4, `Audience` → `Publish app`. That single click is what lets any Google account sign in.
Wrong order costs:
- Creating the Play app (B6) before the name is final locks the package id permanently.
- Publishing (A4) before I remove `OWNER_EMAIL` lets a stranger sign in and then be signed straight back out with an error, which reads as a broken app.
- Adding the SHA-1 to Firebase (B4) but not to the API key (B5) leaves Firebase calls failing while the app looks correctly configured.
