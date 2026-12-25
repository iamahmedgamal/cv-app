#!/usr/bin/env bash
# Requires compiled host libcvtypst.so, Java17, Poppler. No app/sign-in or production data.
set -euo pipefail
cd "$(dirname "$0")/.."
lib=${1:?absolute directory containing host libcvtypst.so}
[[ -f "$lib/libcvtypst.so" ]] || { echo 'host .so missing' >&2; exit 1; }
out=$(mktemp -d)
trap 'rm -rf "$out"' EXIT
javac -encoding UTF-8 -d "$out/classes" tests/jni-host/com/cvapp/pdf/*.java
java -Djava.library.path="$lib" -cp "$out/classes" com.cvapp.pdf.HostSmoke "$(realpath ../contracts/fonts-pdf)" "$out/pdf"
for i in legacy foot0 foot1; do
  # Raw JNI output may carry /Suspects false; same-length patch matches existing NativePost before Poppler.
  python3 - "$out/pdf/$i.pdf" <<'PY'
import sys,pathlib
p=pathlib.Path(sys.argv[1]);b=p.read_bytes();assert b.count(b'/Suspects false')<=1;p.write_bytes(b.replace(b'/Suspects false',b' '*15))
PY
  pdftotext "$out/pdf/$i.pdf" "$out/$i.txt"
done
cmp "$out/legacy.txt" "$out/foot0.txt"
grep -q 'Footer flag: 0' "$out/foot0.txt"
grep -q 'Footer flag: 1' "$out/foot1.txt"
echo 'PASS real JNI footer input changes extracted PDF; legacy matches explicit foot=0. Not Android device proof.'
