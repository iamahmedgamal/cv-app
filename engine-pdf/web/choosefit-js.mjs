// Fit-selection parity, JavaScript side.
//
// Runs engine.mjs's OWN chooseFit over fit-cases.json and prints one line per case: "<level> <reached 0|1>".
// The function is extracted from engine.mjs by text, never retyped here: engine.mjs loads the typst package at import
// time, so it cannot be imported in a bare node process, and a retyped copy would prove nothing about the file that
// actually renders. If the regex stops matching, this script exits 2 instead of silently comparing nothing.
//
// The Kotlin port writes the same lines (android/core FitParityTest), and CI diffs the two.

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const src = readFileSync(join(here, 'engine.mjs'), 'utf8');

const match = src.match(/export function chooseFit\(pagesByLevel, target\) \{[\s\S]*?\n\}/);
if (!match) {
  console.error('chooseFit not found in engine.mjs: the parity harness cannot run');
  process.exit(2);
}
const chooseFit = new Function(match[0].replace(/^export /, '') + '\nreturn chooseFit;')();

const cases = JSON.parse(readFileSync(join(here, 'fit-cases.json'), 'utf8')).cases;
const lines = cases.map((c) => {
  const pick = chooseFit(c.pages, c.target);
  return `${pick.level} ${pick.reached ? 1 : 0}`;
});
process.stdout.write(lines.join('\n') + '\n');
