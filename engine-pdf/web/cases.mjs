// The case directory every gate reads. A gate that examines nothing must fail, not report green: this module is the
// single place that decides where the resolved cases come from, and requireCases() exits non-zero with the named path
// when the directory is missing or empty. Set CASES=<dir> to point at another corpus.
import fs from 'node:fs'; import path from 'node:path';
// Default: the case set that ships with this tree (web/cases, 36 resolved cases). It used to default to /tmp/adv2,
// which is a working directory on one machine and is not in the tarball - that is how a sweep over zero renders
// reported green. CASES=<dir> still overrides.
const here = path.dirname(new URL(import.meta.url).pathname);
export const CASES = process.env.CASES || path.join(here, 'cases');
export function requireCases(min = 1) {
  if (!fs.existsSync(CASES)) {
    console.error(`CASES DIRECTORY MISSING: ${CASES}\n  Every gate reads resolved cases from it. Without it each check examines nothing and would print a green summary over zero renders.\n  Create it, or set CASES=<dir> to the corpus (one *.resolved.json per case).`);
    process.exit(1);
  }
  const n = fs.readdirSync(CASES).filter(f => f.endsWith('.resolved.json')).length;
  if (n < min) { console.error(`CASES DIRECTORY EMPTY: ${CASES} holds ${n} resolved cases, need at least ${min}.`); process.exit(1); }
  return n;
}
if (process.argv[1] && path.basename(process.argv[1]) === 'cases.mjs') console.log(`CASES OK (${requireCases()} resolved cases in ${CASES})`);
