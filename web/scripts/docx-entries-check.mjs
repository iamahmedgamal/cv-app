// A .docx keeps its list bullets as formatting, not as characters, so an imported Word CV arrives with no bullet
// glyph at all. Read as headers, its duties became jobs: "Created an earthquake preparedness protocol for the
// facility…" was the job title and the next line was the employer. This measures that instead of describing it.
//
//   node scripts/docx-entries-check.mjs        (run from web/)
//
// The fixture is contracts/corpus/docx/entries-without-bullet-glyphs.docx: three jobs, three duties under the first
// (one of them wrapping onto a second line, one of them naming a year range), a stray graduation date above the first
// range, and a page footer between two entries. Every expectation below is what the file says, not what the parser
// happened to do.
import fs from 'node:fs';
import { docxLines } from '../src/import/docxtext.js';
import { parseCv } from '../src/import/parse.js';

const FIXTURE = new URL('../../contracts/corpus/docx/entries-without-bullet-glyphs.docx', import.meta.url).pathname;
// A CV prints the word "LinkedIn"; the address lives in the file's .rels, beside the paragraph. Read as text alone the
// address was lost and the import kept a link whose value was the word.
const LINK_FIXTURE = new URL('../../contracts/corpus/docx/hyperlink-text-only.docx', import.meta.url).pathname;

const expected = [
  {
    title: 'Operations Intern - Nursing Unit',
    company: 'General Hospital, Cairo',
    start: '2022-03',
    end: 'present',
    bullets: [
      'Tracked supply orders for 7 wards and cut stock-outs by 20 percent.',
      'Wrote the handover checklist the unit still uses, and trained two new interns on it.',
      'Audited the 2019 -2020 purchasing records for the department.',
    ],
  },
  {
    title: 'Patient Services Assistant',
    company: 'Riverside Clinic, Giza',
    start: '2021-06',
    end: '2021-08',
    bullets: ['Booked 40 appointments a week and answered patient calls.'],
  },
  {
    title: 'Community Volunteer',
    company: 'Local Food Bank, Giza',
    start: '2021-01',
    end: '2021-05',
    bullets: ['Packed 200 food parcels a month for families in need.'],
  },
];

const buf = fs.readFileSync(FIXTURE);
const bytes = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
const lines = await docxLines(bytes);
const profile = parseCv(lines).profile;

const fails = [];
const text = (v) => (v && typeof v === 'object' ? v.en || v.und || v.ar || '' : v || '');

if (profile.experience.length !== expected.length) {
  fails.push(`entries: ${profile.experience.length} read, ${expected.length} in the file`);
}
expected.forEach((want, i) => {
  const got = profile.experience[i];
  if (!got) { fails.push(`entry ${i + 1}: missing`); return; }
  const where = `entry ${i + 1} "${want.title}"`;
  if (text(got.title) !== want.title) fails.push(`${where}: title read as ${JSON.stringify(text(got.title))}`);
  if (text(got.company) !== want.company) fails.push(`${where}: employer read as ${JSON.stringify(text(got.company))}`);
  if (got.start !== want.start || got.end !== want.end) fails.push(`${where}: dates read as ${got.start || '-'} to ${got.end || '-'}`);
  const gotBullets = (got.bullets || []).map(b => text(b.text));
  if (gotBullets.length !== want.bullets.length) {
    fails.push(`${where}: ${gotBullets.length} duties read, ${want.bullets.length} in the file`);
  }
  want.bullets.forEach((b, j) => {
    if (gotBullets[j] !== b) fails.push(`${where} duty ${j + 1}: ${JSON.stringify(gotBullets[j] || '')}`);
  });
});

// A title is a job, not a sentence: anything long, punctuated like prose, or carrying the footer is a duty or a page
// number that landed in the wrong field.
for (const [i, e] of profile.experience.entries()) {
  const t = text(e.title);
  if (!t) fails.push(`entry ${i + 1}: no title`);
  if (t.length > 80) fails.push(`entry ${i + 1}: title is a sentence (${t.length} chars): ${JSON.stringify(t.slice(0, 60))}`);
  if (/[.!?]\s*$/.test(t)) fails.push(`entry ${i + 1}: title ends like a sentence: ${JSON.stringify(t)}`);
  if (/^(?:page|صفحة)\s*\d+/i.test(t)) fails.push(`entry ${i + 1}: page footer read as a title: ${JSON.stringify(t)}`);
}

if (fails.length) {
  console.error('FAILED');
  for (const f of fails) console.error('- ' + f);
  process.exit(1);
}
const duties = expected.reduce((n, e) => n + e.bullets.length, 0);
console.log(`ok: ${expected.length} entries, ${duties} duties, every title a job and every duty a bullet`);

// ---- the hyperlink target
{
  const linkBuf = fs.readFileSync(LINK_FIXTURE);
  const linkLines = await docxLines(linkBuf.buffer.slice(linkBuf.byteOffset, linkBuf.byteOffset + linkBuf.byteLength));
  const linkProfile = parseCv(linkLines).profile;
  const url = (linkProfile.personal.links[0] && linkProfile.personal.links[0].url) || '';
  if (url !== 'https://www.linkedin.com/in/ahmed-example') {
    fails.push(`the hyperlink target behind the word "LinkedIn" was read as ${JSON.stringify(url)}`);
  }
}

if (fails.length) {
  console.error('FAILED');
  for (const f of fails) console.error('- ' + f);
  process.exit(1);
}
console.log('ok: the hyperlink target behind a one-word link is read too');
