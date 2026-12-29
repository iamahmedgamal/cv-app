// The one-line fix our importer needs from pdf.js, applied to the worker the browser actually runs.
//
// pdf.js classifies a glyph with `getCharUnicodeCategory`, whose format-mark test is anchored at the END of the
// string (`^(\s)|(\p{Mn})|(\p{Cf})$`). A glyph whose ToUnicode mapping is a letter followed by a directional
// isolate ("و\u2066") therefore counts as a format mark, and getTextContent skips the whole glyph, letter included.
// Our exported Arabic CVs carry exactly that: the standalone waw between two Latin runs is drawn as one glyph
// mapping to "و" + U+2066. Upstream: src/core/unicode.js (SpecialCharRegExp) and src/core/evaluator.js (getTextContent).
//
// The fix keeps the letter: strip the format characters out of a multi-character glyph and skip only what is left
// empty. Single-character format marks behave exactly as before.
//
//   node vendor/pdfjs/apply.mjs --refresh     rebuild the vendored worker from node_modules and patch it
//   node vendor/pdfjs/apply.mjs --check       exit 1 unless the vendored worker carries the fix
//   node vendor/pdfjs/apply.mjs <in> <out>    patch any copy
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const MARKER = '/* PDFJS-TEXT-FIX */';
const ANCHOR = /if\s*\(\s*([A-Za-z_$][\w$]*)\.isInvisibleFormatMark\s*\)\s*\{?\s*continue;?\s*\}?/g;
const HERE = path.dirname(fileURLToPath(import.meta.url));
const VENDORED = path.join(HERE, 'pdf.worker.min.mjs');
const SOURCE = path.join(HERE, '..', '..', 'node_modules', 'pdfjs-dist', 'build', 'pdf.worker.min.mjs');

export function patch(src) {
  if (src.includes(MARKER)) return { src, changed: false };
  const matches = [...src.matchAll(ANCHOR)];
  if (matches.length !== 1) throw new Error(`expected exactly one invisible-format-mark skip, found ${matches.length}`);
  const m = matches[0];
  const cat = m[1];
  const before = src.slice(0, m.index);
  const glyphRe = new RegExp(`const\\s*([A-Za-z_$][\\w$]*)\\s*=\\s*[A-Za-z_$][\\w$]*\\s*\\[[^\\]]*\\]\\s*,\\s*\\{\\s*category\\s*:\\s*${cat}\\s*\\}\\s*=\\s*\\1\\s*;`);
  let g = glyphRe.exec(before);
  if (!g) g = new RegExp(`const\\s+([A-Za-z_$][\\w$]*)\\s*=\\s*glyphs\\[i\\];[\\s\\S]{0,120}?const\\s*\\{\\s*category\\s*\\}\\s*=\\s*\\1;`).exec(before);
  if (!g) throw new Error('could not identify the glyph variable next to the skip');
  const glyph = g[1];
  // A format mark that is a glyph of its own is left in the text: it costs one zero-width character and the
  // normalizer removes it, whereas skipping the glyph also skips the cursor advance and shifts every glyph after it.
  const fixed = `if (${cat}.isInvisibleFormatMark && typeof ${glyph}.unicode === "string" && ${glyph}.unicode.length > 1) { ${glyph}.unicode = ${glyph}.unicode.replace(/\\p{Cf}/gu, ""); if (!${glyph}.unicode) { continue; } } ${MARKER}`;
  return { src: src.slice(0, m.index) + fixed + src.slice(m.index + m[0].length), changed: true };
}

const args = process.argv.slice(2);
if (args[0] === '--refresh') {
  const out = patch(fs.readFileSync(SOURCE, 'utf8'));
  fs.writeFileSync(VENDORED, out.src);
  console.log(`wrote ${path.relative(process.cwd(), VENDORED)} from ${path.relative(process.cwd(), SOURCE)} (${out.src.length} bytes)`);
} else if (args[0] === '--check') {
  const src = fs.readFileSync(VENDORED, 'utf8');
  if (!src.includes(MARKER)) {
    console.error(`the vendored worker at ${VENDORED} does not carry the text fix; run: node vendor/pdfjs/apply.mjs --refresh`);
    process.exit(1);
  }
  console.log('vendored pdf.js worker carries the text fix');
} else if (args.length === 2) {
  const out = patch(fs.readFileSync(args[0], 'utf8'));
  fs.writeFileSync(args[1], out.src);
  console.log(`${out.changed ? 'patched' : 'already patched'} -> ${args[1]}`);
} else {
  console.error('usage: apply.mjs --refresh | --check | <in> <out>');
  process.exit(2);
}
