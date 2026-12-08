#!/bin/sh
# Fails when an artifact's signing certificate is not the one android/release-signer.sha256 records.
# Usage: scripts/check-signer.sh <apk | keystore> [storePassword]
# An APK is read with keytool -printcert -jarfile; a keystore with keytool -list -v (password required).
set -e
cd "$(dirname "$0")/.."
TARGET="${1:?usage: check-signer.sh <apk|keystore> [storePassword]}"
RECORD="release-signer.sha256"
[ -f "$RECORD" ] || { echo "check-signer: $RECORD is missing: nothing records what the identity is"; exit 1; }
# keytool prints a digest colon-separated (0F:76:26:...); the record stores it plain. Normalise both sides,
# or the comparison can never pass and the gate refuses every honest build.
EXPECTED=$(sed -n 's/^sha256[[:space:]]\+//p' "$RECORD" | tr -d '[:space:]:' | tr 'A-F' 'a-f')
[ -n "$EXPECTED" ] || { echo "check-signer: $RECORD has no sha256 line"; exit 1; }
KEYTOOL="${JAVA_HOME:+$JAVA_HOME/bin/}keytool"
case "$TARGET" in
  *.jks|*.keystore)
    PASS="${2:?a keystore needs its store password: check-signer.sh <keystore> <password>}"
    ACTUAL=$("$KEYTOOL" -list -v -keystore "$TARGET" -storepass "$PASS" 2>/dev/null \
      | sed -n 's/^[[:space:]]*SHA256:[[:space:]]*//p' | head -1 | tr -d '[:space:]:' | tr 'A-F' 'a-f') ;;
  *)
    ACTUAL=$("$KEYTOOL" -printcert -jarfile "$TARGET" 2>/dev/null \
      | sed -n 's/^[[:space:]]*SHA256:[[:space:]]*//p' | head -1 | tr -d '[:space:]:' | tr 'A-F' 'a-f') ;;
esac
[ -n "$ACTUAL" ] || { echo "check-signer: could not read a certificate from $TARGET"; exit 1; }
if [ "$ACTUAL" != "$EXPECTED" ]; then
  echo "check-signer: REFUSING: $TARGET is signed by $ACTUAL"
  echo "check-signer: the identity recorded in $RECORD is $EXPECTED"
  echo "check-signer: a build signed with another key will not install over one signed with this, so it must not ship"
  exit 1
fi
echo "check-signer: ok, $TARGET carries the recorded identity $EXPECTED"
