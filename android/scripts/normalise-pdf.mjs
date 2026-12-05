// normalise-pdf.mjs - content digest for a rendered PDF, stable across runs of the same build.
//
// Why this exists: this engine stamps the wall clock and a random document id into every
// PDF it writes, so two renders of the same input from the same build are never byte-equal.
// Raw bytes therefore cannot be a comparison basis. This script masks exactly the fields
// that vary run to run and hashes every other byte.
//
// Fields masked (seven values in six places), verified to be the complete volatile set by
// rendering the same inputs twice from the same build and diffing:
//   1. /CreationDate (document info)
//   2. /ModDate (document info)
//   3. /ID [<a><b>] (file identifier array, both entries)
//   4. xmp:CreateDate (XMP packet)
//   5. xmp:ModifyDate (XMP packet)
//   6. xmpMM:InstanceID (XMP packet)
//   7. xmpMM:DocumentID (XMP packet)
// Every other byte, including all page content streams, fonts, and layout, is hashed as is.
//
// Each masked value is replaced by a fixed token, so the normalised stream is NOT the same length as the
// original. A normaliser that replaces in place at the same length is equally correct but produces
// incomparable digests: verdicts (same/different) agree, digests do not. Every digest quoted anywhere must
// name this normaliser, and the pin file carries this file's own sha256 beside the digests for that reason.
//
// usage:
//   node normalise-pdf.mjs <file.pdf> [...]        print "<digest>  <path>" per file
//   node normalise-pdf.mjs --same <a.pdf> <b.pdf>  exit 0 if digests match, 1 if not
//   node normalise-pdf.mjs --selftest <dir>        every pair of same-named files in <dir>/a
//                                                  and <dir>/b must match; prints a count
import { createHash } from 'node:crypto';
import fs from 'node:fs';

const MASKS = [
  ['CreationDate', /\/CreationDate\s*\(D:[^)]*\)/g, '/CreationDate (D:MASKED)'],
  ['ModDate', /\/ModDate\s*\(D:[^)]*\)/g, '/ModDate (D:MASKED)'],
  ['ID', /\/ID\s*\[\s*<[^>]*>\s*<[^>]*>\s*\]/g, '/ID [<MASKED><MASKED>]'],
  ['ID', /\/ID\s*\[\s*\([^)]*\)\s*\([^)]*\)\s*\]/g, '/ID [(MASKED)(MASKED)]'],
  ['xmp:CreateDate', /<xmp:CreateDate>[^<]*<\/xmp:CreateDate>/g, '<xmp:CreateDate>MASKED</xmp:CreateDate>'],
  ['xmp:ModifyDate', /<xmp:ModifyDate>[^<]*<\/xmp:ModifyDate>/g, '<xmp:ModifyDate>MASKED</xmp:ModifyDate>'],
  ['xmpMM:InstanceID', /<xmpMM:InstanceID>[^<]*<\/xmpMM:InstanceID>/g, '<xmpMM:InstanceID>MASKED</xmpMM:InstanceID>'],
  ['xmpMM:DocumentID', /<xmpMM:DocumentID>[^<]*<\/xmpMM:DocumentID>/g, '<xmpMM:DocumentID>MASKED</xmpMM:DocumentID>'],
];

// If a masked field is absent the PDF writer changed shape: refuse rather than hash a file
// whose volatile fields were never found. Every field above must be masked at least once.
const REQUIRED = ['CreationDate', 'ModDate', 'ID', 'xmp:CreateDate', 'xmp:ModifyDate', 'xmpMM:InstanceID', 'xmpMM:DocumentID'];

export function normaliseDigest(file) {
  let s = fs.readFileSync(file).toString('latin1');
  const seen = new Set();
  for (const [name, re, rep] of MASKS) {
    if (re.test(s)) seen.add(name);
    re.lastIndex = 0;
    s = s.replace(re, rep);
  }
  const missing = REQUIRED.filter(k => !seen.has(k));
  if (missing.length) throw new Error(`${file}: volatile field(s) ${missing.join(', ')} not found - the PDF writer changed shape, refusing to digest`);
  return createHash('sha256').update(s, 'latin1').digest('hex');
}

// CLI runs only when this file is the entry point, so the module can be imported and used as a function.
const isCli = process.argv[1] && process.argv[1].endsWith('normalise-pdf.mjs');
const args = isCli ? process.argv.slice(2) : [];
if (isCli && !args.length) {
  console.error('usage: node normalise-pdf.mjs <file.pdf>... | --same a.pdf b.pdf | --selftest <dir>');
  process.exit(2);
}
if (isCli && args[0] === '--same') {
  const [a, b] = args.slice(1);
  const ha = normaliseDigest(a), hb = normaliseDigest(b);
  console.log(ha === hb ? `SAME ${ha}` : `DIFF ${ha} ${hb}`);
  process.exit(ha === hb ? 0 : 1);
}
if (isCli && args[0] === '--selftest') {
  const dir = args[1];
  const A = fs.readdirSync(`${dir}/a`).filter(f => f.endsWith('.pdf')).sort();
  let same = 0, diff = 0;
  for (const f of A) {
    const b = `${dir}/b/${f}`;
    if (!fs.existsSync(b)) continue;
    if (normaliseDigest(`${dir}/a/${f}`) === normaliseDigest(b)) same++; else { diff++; console.log(`DIFF ${f}`); }
  }
  console.log(`normalised across two runs: ${same} identical, ${diff} differing`);
  process.exit(diff ? 1 : 0);
}
if (isCli) for (const f of args) console.log(`${normaliseDigest(f)}  ${f}`);
