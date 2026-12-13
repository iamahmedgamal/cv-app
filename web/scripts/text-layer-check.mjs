// Does our own export put every letter into the text layer? This takes a case that went INTO the engine and the PDF the
// engine produced, pulls the text back out, and for every Arabic field reports the letters that are in the source and
// not in the extracted text. A letter that is drawn but missing here is a letter an employer's system cannot read.
//   node scripts/text-layer-check.mjs <case.json> <pdf>
import fs from 'node:fs';
import { pdfLines } from '../src/import/pdftext.js';
const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
const [caseFile, pdfFile] = process.argv.slice(2);

const strings = [];
const walk = (v, path) => {
  if (typeof v === 'string') { if (/[\u0600-\u06FF]/.test(v)) strings.push([path, v]); return; }
  if (Array.isArray(v)) { v.forEach((x, i) => walk(x, `${path}[${i}]`)); return; }
  if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) walk(x, path ? `${path}.${k}` : k);
};
const cs = JSON.parse(fs.readFileSync(caseFile, 'utf8'));
walk(cs.profile || cs, '');

// The raw stream stores a right-to-left line in visual order, so it is read through the same assembler the importer
// uses: this asks whether the letters are there, not how a particular tool orders them.
const lines = await pdfLines(pdfjs, new Uint8Array(fs.readFileSync(pdfFile)));
const text = lines.map(l => l.text).join('\n');
const norm = (s) => s.replace(/[\s\u0640]/g, '');
const have = norm(text);
const count = (s, ch) => [...s].filter(c => c === ch).length;

// The whole document holds the same letters many times, so a document-wide count hides a loss. Each field is compared
// against its own window of the extracted text: find where the field starts, take a window a little longer than the
// field, and align the two. Whatever is left unmatched in the field is a letter that did not reach the text layer.
const lcsMissing = (want, got) => {
  const n = want.length; const m = got.length;
  const dp = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) {
    dp[i][j] = want[i] === got[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
  }
  const missing = [];
  let i = 0; let j = 0;
  while (i < n && j < m) {
    if (want[i] === got[j]) { i++; j++; }
    else if (dp[i + 1][j] >= dp[i][j + 1]) { missing.push(want[i]); i++; }
    else j++;
  }
  while (i < n) { missing.push(want[i]); i++; }
  return missing;
};

let bad = 0; let checked = 0;
for (const [path, value] of strings) {
  const want = norm(value);
  if (want.length < 4) continue;
  checked++;
  const at = have.indexOf(want.slice(0, Math.min(10, want.length)));
  if (at < 0) { bad++; console.log(`ABSENT ${path.padEnd(32)} not found in the text layer :: ${value.slice(0, 70)}`); continue; }
  const window = have.slice(at, at + Math.ceil(want.length * 1.3) + 10);
  const missing = lcsMissing(want, window);
  if (missing.length) { bad++; console.log(`LOSS   ${path.padEnd(32)} missing ${missing.map(c => `"${c}"`).join(' ')} :: ${value.slice(0, 70)}`); }
}
console.log(`\n${checked - bad}/${checked} Arabic fields have every letter of their text in the exported text layer.`);
console.log(`document text layer: ${text.length} characters.`);
