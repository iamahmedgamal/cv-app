#!/bin/sh
# Signs the lane-B release APK with the local project keystore (not a Play key). Usage: scripts/sign-apk.sh [in.apk] [out.apk]
set -e
cd "$(dirname "$0")/.."
IN="${1:-app/build/outputs/apk/release/app-release-unsigned.apk}"
OUT="${2:-app/build/outputs/apk/release/app-release-signed.apk}"
KS=keystore/local-release.jks
PROPS=keystore/signing.properties
[ -f "$KS" ] || { echo "missing $KS"; exit 1; }
[ -f "$IN" ] || { echo "missing $IN"; exit 1; }
PASS=$(sed -n 's/^storePassword=//p' "$PROPS")
# apksigner comes from whichever build-tools this box actually has (the sandbox rebuild installs 33.0.1).
APK="${APKSIGNER:-$(ls -d "${ANDROID_HOME:-$HOME/sdk}"/build-tools/*/apksigner 2>/dev/null | sort -V | tail -1)}"
[ -x "$APK" ] || { echo "no apksigner under ${ANDROID_HOME:-$HOME/sdk}/build-tools"; exit 1; }
"$APK" sign --ks "$KS" --ks-key-alias cvapp --ks-pass "pass:$PASS" --key-pass "pass:$PASS" --min-sdk-version 24 --out "$OUT" "$IN"
"$APK" verify --print-certs "$OUT" | head -6
# A signed APK that carries another identity must not leave this script: it would install over nothing and break
# updates for anyone on the recorded key.
"$(dirname "$0")/check-signer.sh" "$OUT"
echo "signed: $OUT"
