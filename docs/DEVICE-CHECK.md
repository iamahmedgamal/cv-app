# What only a real phone can prove

Everything below is unverified: there is no emulator, no system image and no
device in the build environment, so no run of the app has ever touched real
Android. The APK installs and the core tests pass; that is all that is proved.

Build under test: `cv-app-debug-6d5ed0b.apk` (debug-signed, versionName
`0.1.0-local`, package `app.cvbuilder.local`).

1. Install and cold start. Allow "install unknown apps", install the APK, open
   it, confirm no crash on first launch and that Settings shows version
   `0.1.0-local`.
2. Google sign-in. Tap sign in, pick the account, the consent screen should say
   "Rafeeq CV" (the registered provider label until the owner changes it to CVLineo) and ask only for name, email and profile. A screen saying
   "Access blocked" means the account is not a test user or the app is still in
   Testing. A code 10 at the end means the signing SHA-1 is not registered.
3. Web to phone. Edit a CV at https://cv-studio-0i4.pages.dev with the same
   account, then open the app: the same CV should appear with no action.
4. Phone to web. Edit on the phone, reload the web page, confirm the change.
5. Photo. Pick a photo from the gallery, check the face is cropped sensibly in
   the 22 mm box (cover crop), save, then confirm the web shows the same photo
   and that it appears in the exported PDF.
6. PDF on the device. Export, open the file in a viewer, confirm real text (can
   select it), Arabic letters joined correctly, nothing clipped at the margins.
7. Fonts and shaping. Arabic in the editor and in the PDF: no empty boxes, no
   disconnected letters, numbers in the right order.
8. Layout stress. Rotate to landscape and set the system font size to the
   largest, confirm no control is cut off or pushed off screen.
9. Offline. Airplane mode, open the app: the last CV should still show instead
   of an empty screen. Turn the network back on and confirm it syncs.
10. Sign out and switch account. Sign out, confirm the previous account's CVs
    are no longer visible, then sign in with a second account and confirm it
    starts empty.
