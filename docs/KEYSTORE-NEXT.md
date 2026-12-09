# Release keystore: state and the next step

**Status: not done. Ahmed paused the CV app on 2026-12-09 («خلينا نركز في رفيق والداشبورد 100%»), so no new key
was created and nothing was published.** This file is the plan to pick up first when the pause lifts.

## What happened

The release keystore this lane signed with (`android/keystore/local-release.jks`, certificate
`0f7626f25f47fe6ce57e8da7ddf01879e51cd5860c7e9b4d03a58c1e705c7602`) is gone from the build box. `keystore/` is
gitignored, so the repo never held it, and the vault cannot hold it: vault entries are card, login, address, phone,
ssn or health_insurance, and a login carries only username, password and totp. A 5 KB base64 blob in a password field
is abuse of that field, not a home.

Nothing is lost by a new key: the only signed build, `apk-0.1.0-local-7679850`, is a prerelease that was never
installed. If a device ever turns out to hold it, it gets uninstalled once.

## The plan

The two sandboxes decide the order. The vault's `--password-path` and `write-file` work on files in the tools
sandbox; `keytool`, `openssl` and `gradle` run in the workspace sandbox; only tools → workspace copying exists. So the
passphrase must be made by the vault and copied across, never typed on a command line.

1. `tools vault create --kind login --generate-password --name cv-app-release-keystore` with the alias `cvapp` in the
   username field. The vault makes the passphrase; nobody sees it. The same secret serves as the keystore's store and
   key password, which is what `android/scripts/sign-apk.sh` already expects.
2. `tools vault write-file --key password`. This needs the user to allow sandbox use for the item; without that it
   returns an approval_url, which goes to main and not to anyone else.
3. `tools workspace put` that path, so the file lands where `keytool` and `openssl` can read it.
4. `keytool -genkeypair -keystore android/keystore/local-release.jks -alias cvapp -keyalg RSA -keysize 4096
   -validity 10000`, then
   `openssl enc -aes-256-cbc -pbkdf2 -iter 200000 -in android/keystore/local-release.jks
   -out keystore/local-release.jks.enc -pass file:<the copied file>`.
5. Commit `keystore/local-release.jks.enc` only. Record the certificate SHA-256 in `docs/SIGNING.md`. Delete the
   plaintext `.jks` and the copied password file. `.gitignore` stays as it is.
6. Add a documented script that does steps 2 to 4 and the cleanup, so later builds decrypt, build, sign, remove.

The repo is private and stays private; that is what makes a committed encrypted blob acceptable. **If the repo is ever
made public, `keystore/local-release.jks.enc` comes out the same day.**

## Then

Build the release APK with `versionCode 2` from the commit that carries the preview-language fix, sign it with the new
key, verify the certificate, and publish it as a prerelease. No link goes to Ahmed until the work is finished and
confirmed working.
