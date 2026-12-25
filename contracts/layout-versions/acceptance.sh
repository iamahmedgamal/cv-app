#!/usr/bin/env bash
# Independent, opt-in candidate acceptance. It never rewrites existing golden or template locks and never publishes.
set -euo pipefail
root=$(cd "$(dirname "$0")/../.." && pwd)
phase=${1:-}
case "$phase" in
  web)
    : "${CHROME:?Set CHROME to a verified local Chromium binary}"
    out=$(realpath -m "${2:?output directory}")
    mkdir -p "$out"
    (cd "$root/contracts"; node layout-versions/route-test.mjs; node layout-versions/schema-check.mjs)
    (cd "$root/web"; npm test; node scripts/layout-route-check.mjs; node scripts/photo-bounds-check.mjs; npm run build
     node scripts/layout-browser-check.mjs "$out/layout"
     node scripts/refresh-browser-check.mjs "$out/smoke")
    echo 'CANDIDATE WEB PASS (not old frozen gate, not release)'
    ;;
  prepare-cross)
    out=$(realpath -m "${2:?synthetic input directory}")
    mkdir -p "$out"
    (cd "$root/web"; node scripts/layout-parity-inputs.mjs "$out")
    echo 'Synthetic web inputs ready; run actual Kotlin LayoutParityDump.kt with the compiled candidate core before cross.'
    ;;
  cross)
    : "${CHROME:?Set CHROME to a verified local Chromium binary}"
    inputs=$(realpath "${2:?input directory with Kotlin and web outputs}")
    cli=$(realpath "${3:?verified native host CLI}")
    sha=${4:?expected full SHA-256 of host CLI}
    out=$(realpath -m "${5:?evidence directory}")
    mkdir -p "$out"
    printf '%s  %s\n' "$sha" "$cli" | sha256sum -c -
    python3 - "$inputs" <<'PY'
import json,pathlib,sys
r=pathlib.Path(sys.argv[1]);files=sorted(r.glob('*.web.json'))
assert len(files)==150, f'Expected 150 resolved input cases, found {len(files)}'
for f in files:
 other=r/f.name.replace('.web.json','.android.json')
 assert json.loads(f.read_text())==json.loads(other.read_text()), f.name
 assert json.loads(f.read_text())['style']['layoutVersion'] in ('native-legacy','web-legacy','ats-v3')
snapshots=list(r.glob('*.snapshot-*.json'))
assert len(snapshots)==160
for f in snapshots:
 j=json.loads(f.read_text());b=j['render'];assert b['templateId']==j['templateId'];assert b['fitLevel'] in (0,3)
print('150/150 actual resolved input parity; 160/160 generated snapshot files have matching template ID and level')
PY
    (cd "$root/web"; node scripts/layout-host-compare.mjs "$inputs" "$cli" "$out/host")
    python3 "$root/contracts/layout-versions/snapshot-fidelity.py" "$inputs" "$out/host" "$cli"
    echo 'CANDIDATE NO-PHOTO CROSS PASS (host/WASM, no device claim)'
    ;;
  photo)
    : "${CHROME:?Set CHROME to verified local Chromium binary}"
    input=$(realpath "${2:?actual NativePhotoLabRenderTest output directory}")
    (cd "$root/web"; node scripts/layout-photo-browser-compare.mjs "$input")
    echo 'CANDIDATE PHOTO CROSS PASS (actual verified host JNI/WASM, not device)'
    ;;
  package)
    : "${ANDROID_HOME:?Android SDK is required}"
    apk=$(realpath "${2:?lab debug APK}"); hash=${3:?ARM64 library expected SHA-256}
    sdk="$ANDROID_HOME/build-tools/35.0.0"
    "$sdk/zipalign" -c -P 16 4 "$apk"
    python3 "$root/contracts/layout-versions/verify-apk.py" "$apk" "$hash"
    badging=$("$sdk/aapt" dump badging "$apk")
    grep -q "package: name='app.cvbuilder.local.lab'" <<< "$badging"
    grep -q "sdkVersion:'24'" <<< "$badging";grep -q "targetSdkVersion:'36'" <<< "$badging"
    grep -q "application-label:'CVLineo Test'" <<< "$badging"
    if "$sdk/aapt" dump permissions "$apk" | grep -q "android.permission.INTERNET"; then echo 'ERROR: offline lab requests INTERNET';exit 1;fi
    xml=$("$sdk/aapt" dump xmltree "$apk" AndroidManifest.xml)
    grep -q 'app.cvbuilder.local.lab.files' <<< "$xml"
    if grep -q 'FirebaseInitProvider' <<< "$xml";then echo 'ERROR: Firebase automatic init present';exit 1;fi
    grep -Eq 'allowBackup.*0x0$' <<< "$xml"
    cert=$("$sdk/apksigner" verify --print-certs "$apk")
    printf '%s\n' "$cert"
    grep -q 'CN=Android Debug' <<< "$cert"
    echo 'CANDIDATE PACKAGE PASS (offline ARM64 debug package, NOT Play/device validation)'
    ;;
  *)
    echo "Use: $0 web OUT | prepare-cross INPUTS | cross INPUTS HOST_CLI HOST_SHA OUT | photo HOST_PHOTO_OUTPUT | package APK ARM_SHA"
    exit 2
    ;;
esac
