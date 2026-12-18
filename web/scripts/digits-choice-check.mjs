// A document prints its own digit system by default, and a person's explicit choice wins over that default.
//   node scripts/digits-choice-check.mjs
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { docxBytes } from '../src/studio.js';
import { blankDoc, normalizeDoc } from '../src/doc.js';

// The web resolver is written for the bundler, which reads JSON imports without attributes; Node needs them, so the
// check loads the same file with the paths made absolute and the attribute added. Same source, no copy to maintain.
const here = path.dirname(fileURLToPath(import.meta.url));
const srcDir = path.join(here, '..', 'src');
const resolverSrc = fs.readFileSync(path.join(srcDir, 'resolve.generated.js'), 'utf8')
  .replace(/from '(\.[^']*\.json)'/g, (m, rel) => `from '${pathToFileURL(path.resolve(srcDir, rel)).href}' with { type: 'json' }`);
const tmp = path.join('/tmp', `resolve-check-${process.pid}.mjs`);
fs.writeFileSync(tmp, resolverSrc);
const { resolve } = await import(pathToFileURL(tmp).href);

const profile = {
  personal: { fullName: { en: 'Samira Hassan', ar: 'سميرة حسن' }, email: 'samira@example.com', phone: '+20 100 000 0000' },
  experience: [{ title: { en: 'Senior Accountant', ar: 'محاسبة أولى' }, company: { en: 'Delta', ar: 'دلتا' }, start: '2019-01', end: 'present',
    bullets: [{ text: { en: 'Closed the books.', ar: 'أغلقت الدفاتر.' } }] }],
};
const sections = [{ id: 'experience', kind: 'experience', visible: true, order: 0 }];
const AR = /[٠-٩]/, LAT = /[0-9]/;

const doc = (style) => ({ profile, cvs: [{ id: 'cv1', locale: 'ar', name: 'سيرتي', sections, profile, style }] });
const dateText = (style) => {
  const r = resolve(doc(style), 'cv1');
  const exp = r.sections.find(s => s.kind === 'experience');
  return JSON.stringify(exp.items[0].lines.map(l => l.runs.map(x => x.text).join('')));
};
const wordText = (style) => {
  const bytes = Buffer.from(docxBytes(doc(style), doc(style).cvs[0]));
  let at = 0, xml = '';
  while (at < bytes.length - 4) {
    if (bytes.readUInt32LE(at) !== 0x04034b50) { at++; continue; }
    const method = bytes.readUInt16LE(at + 8), size = bytes.readUInt32LE(at + 18), nameLen = bytes.readUInt16LE(at + 26), extra = bytes.readUInt16LE(at + 28);
    const name = bytes.subarray(at + 30, at + 30 + nameLen).toString('utf8');
    const data = bytes.subarray(at + 30 + nameLen + extra, at + 30 + nameLen + extra + size);
    if (name === 'word/document.xml') { xml = method === 0 ? data.toString('utf8') : zlib.inflateRawSync(data).toString('utf8'); break; }
    at += 30 + nameLen + extra + size;
  }
  return [...xml.matchAll(/<w:t[^>]*>([\s\S]*?)<\/w:t>/g)].map(m => m[1]).join(' ');
};

const fails = [];
const check = (name, ok, got) => { if (!ok) fails.push(`${name}${got ? ' — got: ' + got : ''}`); };

const dflt = dateText({});
check('PDF: an Arabic CV defaults to Arabic-Indic digits', AR.test(dflt) && !LAT.test(dflt.replace(/[٠-٩]/g, '')), dflt);
const legacy = dateText({ digits: 'latin' });
check('PDF: a stored latin value with no explicit choice still follows the language', AR.test(legacy), legacy);
const chosen = dateText({ digits: 'latin', digitsChosen: true });
check('PDF: an explicit latin choice wins', !AR.test(chosen) && LAT.test(chosen), chosen);

// What the settings picker shows has to be what the page prints: a control reading "0123456789" over a page of
// Arabic numerals is the mismatch this rule exists to prevent.
const normLegacy = normalizeDoc({ cvs: [{ id: 'cv1', locale: 'ar', sections, style: { digits: 'latin' } }], profile: {} });
check('settings: an Arabic CV with the old latin default shows arabic-indic', normLegacy.cvs[0].style.digits === 'arabic-indic', normLegacy.cvs[0].style.digits);
const normChosen = normalizeDoc({ cvs: [{ id: 'cv1', locale: 'ar', sections, style: { digits: 'latin', digitsChosen: true } }], profile: {} });
check('settings: an explicit latin choice survives normalisation', normChosen.cvs[0].style.digits === 'latin', normChosen.cvs[0].style.digits);

const wDflt = wordText({});
check('Word: an Arabic CV defaults to Arabic-Indic digits', AR.test(wDflt), wDflt.slice(0, 120));
const wChosen = wordText({ digits: 'latin', digitsChosen: true });
check('Word: an explicit latin choice wins', !AR.test(wChosen) && LAT.test(wChosen), wChosen.slice(0, 120));

if (fails.length) { console.error(`FAIL ${fails.length} rule(s):`); for (const f of fails) console.error('  - ' + f); process.exit(1); }
console.log('PASS: digits follow the document language by default, and an explicit choice wins in both the PDF and the Word file');
