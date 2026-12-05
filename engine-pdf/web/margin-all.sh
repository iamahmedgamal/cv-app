#!/bin/sh
# usage: margin-all.sh [regex]   runs margincheck once per case, one case at a time.
# The case directory comes from cases.mjs (CASES env, default /tmp/adv2). Results are collected in a temporary
# directory this script owns; no gate reads that directory, so it is not a build input. Zero cases is a failure:
# the old version printed "margin cases done: 0" and passed, which is how a sweep over nothing reported green.
cd "$(dirname "$0")" || exit 1
CASES=${CASES:-/tmp/adv2}; export CASES
if [ ! -d "$CASES" ]; then echo "margin-all: case directory missing: $CASES"; exit 1; fi
cases=$(ls "$CASES" | grep -c 'resolved\.json$')
if [ "$cases" -eq 0 ]; then echo "margin-all: no resolved cases in $CASES"; exit 1; fi
out=$(mktemp -d); trap 'rm -rf "$out"' EXIT
n=0
for f in $(ls "$CASES" | grep 'resolved\.json$' | sed 's/\.resolved\.json//' | grep -E "${1:-.}"); do
  n=$((n+1)); ONLY=$f node margincheck.mjs > "$out/$f.txt" 2>&1 || true
done
bad=$(grep -L 'MARGINS OK' "$out"/*.txt 2>/dev/null | wc -l)
if [ "$bad" -ne 0 ]; then cat "$out"/*.txt | grep -v '^MARGINS OK' | head -20; echo "margin-all: $bad of $n cases failed"; exit 1; fi
cat "$out"/*.txt | sort -u | grep -o 'body min bottom [0-9.]* mm\|footer min bottom [0-9.]* mm\|top ink min [0-9.]* mm' | sort -u
echo "margin cases done: $n"
