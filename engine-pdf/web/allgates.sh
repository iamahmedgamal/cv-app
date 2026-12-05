#!/bin/sh
# Runs every gate and propagates each one's status. Three rules, all learned from a sweep that reported green over zero
# renders: a missing case directory is a hard failure with the path named (cases.mjs), a gate that examined nothing
# fails (every gate has its own zero-render guard), and no output is truncated - a crash prints its own error instead of
# the last three lines of a stack trace.
#   ALLGATES_GATES="a.mjs b.mjs" limits the gate list (for a quick proof run); default is every gate.
#   SKIP_MARGIN=1 skips the per-case margin sweep.
cd "$(dirname "$0")" || exit 1
export TEMPLATE_ALLOW_UNLOCKED=1
fail=0
out=$(mktemp)
node cases.mjs > "$out" 2>&1 || { echo "FAILED: cases.mjs preflight"; cat "$out"; rm -f "$out"; echo "ALLGATES FAILED"; exit 1; }
tail -1 "$out"
gates=${ALLGATES_GATES:-"headcheck.mjs groupcheck.mjs casecheck.mjs rawcheck.mjs datecheck.mjs pagecheck.mjs framecheck.mjs inkcheck.mjs textcontrast.mjs photogate.mjs railcheck.mjs panelcheck.mjs font-guard-test.mjs"}
for g in $gates; do
  printf '== %s: ' "$g"
  if node "$g" > "$out" 2>&1; then tail -1 "$out"; else echo "FAILED"; cat "$out"; fail=1; fi
done
if [ "${SKIP_MARGIN:-0}" != "1" ]; then
  printf '== margin-all.sh: '
  if ./margin-all.sh > "$out" 2>&1; then tail -2 "$out"; else echo "FAILED"; cat "$out"; fail=1; fi
fi
rm -f "$out"
if [ $fail -eq 0 ]; then echo ALLDONE; exit 0; fi
echo "ALLGATES FAILED"; exit 1
