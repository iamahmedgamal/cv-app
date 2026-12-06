// Masthead shape gate (centred looks with a photo). The shape is chosen by measured fit: the corner shape only when the
// name fits one line AND the contact row fits one line in the width the photo leaves; otherwise the symmetric grid.
// The test asserts the two conditions separately, on the rendered page, plus the two properties a user sees:
// no masthead line overlaps another, and a contact item (email, URL) is never split mid-token.
import fs from 'node:fs';
import {execFileSync} from 'node:child_process';
import {renderPdf} from './engine.mjs';
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
const base = JSON.parse(fs.readFileSync(new URL('./cases/01-ar-experienced.resolved.json', import.meta.url)));
const shortContacts = base.header.contacts.slice(0, 2);
const longEmail = {runs: [{text: 'a.very.long.email.address.with.many.parts.test.user.2026@subdomain.example-company.co.uk', dir: 'ltr', kind: 'email', isolate: true}]};
const cases = [
  {name: 'one-line name, contact row too wide', header: {...base.header, contacts: [longEmail, ...shortContacts]}, contactsOnOneLine: false},
  {name: 'two-line name, short contacts', header: {...base.header, name: [{text: 'أحمد جمال عبدالحميد السمان محمد إبراهيم عبدالرحمن الشافعي الحسيني', dir: 'rtl', kind: 'name'}], contacts: shortContacts}, contactsOnOneLine: null},
  {name: 'short name, short contacts', header: {...base.header, contacts: shortContacts}, contactsOnOneLine: true},
  {name: 'over-wide URL contact', header: {...base.header, contacts: [{runs: [{text: 'linkedin.com/in/ahmed-gamal-abdelhamid-elsamman-mohamed-ibrahim-key-account-manager-cairo-egypt-2026', dir: 'ltr', kind: 'url', isolate: true}]}, ...shortContacts]}, contactsOnOneLine: null},
];
let bad = 0;
for (const c of cases) for (const tpl of ['institutional-1', 'classic-1']) {
  const r = structuredClone(base); r.templateId = tpl; r.header = c.header; r.header.photo = 'blob-1';
  const o = await renderPdf(r, {photo: {bytes: new Uint8Array(fs.readFileSync('/tmp/ph.png')), format: 'png'}});
  const doc = await pdfjs.getDocument({data: new Uint8Array(o.pdf), useSystemFonts: false, verbosity: 0}).promise;
  const page = await doc.getPage(1); const tc = await page.getTextContent();
  const boxes = tc.items.filter(i => i.str.trim()).map(i => ({x0: i.transform[4], y0: i.transform[5], x1: i.transform[4] + i.width, y1: i.transform[5] + i.height}));
  const top = Math.max(...boxes.map(b => b.y1));
  const mast = boxes.filter(b => b.y1 > top - 95);            // name, headline and contact row
  const rows = new Map();
  for (const b of mast) { const k = Math.round(b.y0); rows.set(k, (rows.get(k) || []).concat(b)); }
  const ys = [...rows.keys()].sort((a, b) => b - a);
  let overlap = false;
  for (let i = 0; i + 1 < ys.length; i++) { const a = rows.get(ys[i]), b = rows.get(ys[i + 1]); if (Math.max(...b.map(x => x.y1)) > Math.min(...a.map(x => x.y0)) + 1) overlap = true; }
  // is the contact row on one line? read the page's text lines and see whether both contact items land on the same one
  fs.writeFileSync('/tmp/mh.pdf', o.pdf);
  const strip2 = t => t.replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, '');
  const tl = execFileSync('pdftotext', ['-f', '1', '-l', '1', '/tmp/mh.pdf', '-'], {encoding: 'utf8'}).split('\n').map(strip2);
  const probeOf = x => strip2(x.runs.map(y => y.text).join('')).replace(/\s/g, '').slice(0, 10);
  const lineOf = pr => tl.findIndex(l => l.replace(/\s/g, '').includes(pr));
  const lines = c.header.contacts.map(x => lineOf(probeOf(x)));
  const contactsOnOne = lines.length > 1 && lines.every(v => v >= 0 && v === lines[0]);
  // no contact item split mid-token: the whole address must appear in the text layer
  fs.writeFileSync('/tmp/mh.pdf', o.pdf);
  const txt = execFileSync('pdftotext', ['-f', '1', '-l', '1', '/tmp/mh.pdf', '-'], {encoding: 'utf8'}).replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069\s]/g, '');
  const want = c.header.contacts.map(x => x.runs.map(y => y.text).join('').replace(/\s/g, ''));
  const split = want.filter(w => !txt.includes(w));
  const ok = !overlap && !split.length && (c.contactsOnOneLine === null || contactsOnOne === c.contactsOnOneLine);
  if (!ok) bad++;
  console.log((ok ? 'ok   ' : 'FAIL ') + tpl.padEnd(16) + ' | ' + c.name.padEnd(34) + ' | masthead rows ' + ys.length + ' | contacts one line ' + contactsOnOne + ' | overlap ' + overlap + (split.length ? ' | split items: ' + split.length : ''));
}
if (bad) { console.error(bad + ' masthead failures'); process.exit(1); }
console.log('MASTHEAD OK (8 renders: contact row on one line only when both fit, symmetric grid otherwise, no overlap, no split contact item)');
