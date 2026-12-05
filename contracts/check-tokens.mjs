// tokens contract checks. v1.1.0. Merge of lane G's checks plus reference resolution.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const here = dirname(fileURLToPath(import.meta.url));
const t = JSON.parse(readFileSync(join(here, 'tokens.json'), 'utf8'));
const v10 = JSON.parse(readFileSync(join(here, 'tokens.v1.0.0.json'), 'utf8'));
let fail = 0; const bad = m => { fail++; console.log('FAIL', m); };
const L = h => { const c = [1,3,5].map(i => parseInt(h.slice(i,i+2),16)/255).map(v => v<=0.03928 ? v/12.92 : ((v+0.055)/1.055)**2.4); return .2126*c[0]+.7152*c[1]+.0722*c[2]; };
const cr = (x,y) => { const [p,q] = [L(x),L(y)].sort((m,n)=>n-m); return (p+.05)/(q+.05); };
const leaves = (o,p='') => { const out=[]; if (o && typeof o === 'object') { for (const [k,v] of Object.entries(o)) out.push(...leaves(v, p?p+'.'+k:k)); } else out.push([p,o]); return out; };
const all = Object.fromEntries(leaves(t));
const get = path => path.split('.').reduce((o,k) => (o==null?undefined:o[k]), t);

// version
if (t.contractVersion !== '1.1.0') bad(`contractVersion is ${t.contractVersion}, expected 1.1.0`);

// (a) contrast
let n = 0;
for (const th of ['light','dark']) for (const [fg,bg] of t.theme.pairs) {
  if (!t.theme[th][fg] || !t.theme[th][bg]) { bad(`(a) ${th} missing ${!t.theme[th][fg]?fg:bg} for pair ${fg}/${bg}`); continue; }
  const v = cr(t.theme[th][fg], t.theme[th][bg]); n++;
  if (v < t.theme.minContrast) bad(`(a) AA ${th} ${fg} on ${bg} = ${v.toFixed(2)} < ${t.theme.minContrast}`);
}
for (const [i,ac] of v10.color.accents.entries()) { n++; const v = cr(ac,'#FFFFFF'); if (v < 4.5) bad(`(a) AA doc accent${i+1} on paper = ${v.toFixed(2)}`); }
for (const k of ['ink','muted']) { n++; const v = cr(t.color[k], '#FFFFFF'); if (v < 4.5) bad(`(a) AA doc ${k} on paper = ${v.toFixed(2)}`); }
console.log(`(a) ${n} contrast pairs checked`);

// (b) theme parity
const lk = Object.keys(t.theme.light).sort(), dk = Object.keys(t.theme.dark).sort();
if (lk.join() !== dk.join()) bad(`(b) theme key mismatch light=[${lk}] dark=[${dk}]`); else console.log(`(b) light/dark parity ok (${lk.length} keys)`);
for (const [fg,bg] of t.theme.pairs) for (const k of [fg,bg]) if (!(k in t.theme.light)) bad(`(b) pair uses unknown key ${k}`);

// (c) doc.* is never themed
const walkDoc = (o,p) => { if (typeof o === 'string') {
    if (/\{(theme|ui|space|elevation|motion)\./.test(o)) bad(`(c) ${p} references themed/ui value: ${o}`);
    const hv = o.match(/^#[0-9A-Fa-f]{6}$/);
    if (hv && p !== 'doc.color.paper') { const th = [...Object.values(t.theme.light),...Object.values(t.theme.dark)].map(x=>x.toLowerCase()); if (th.includes(o.toLowerCase())) bad(`(c) ${p} literal equals a themed colour ${o}`); }
  } else if (o && typeof o === 'object') for (const [k,v] of Object.entries(o)) walkDoc(v, p+'.'+k); };
walkDoc(t.doc, 'doc');
console.log('(c) doc.* scanned: no theme/ui reference, no themed colour literal');

// (d) every {reference} resolves to an existing node (a leaf or a whole v1.0.0 group)
let refs = 0;
for (const [path,val] of Object.entries(all)) {
  if (typeof val !== 'string') continue;
  for (const m of val.matchAll(/\{([a-zA-Z][\w.]*)\}/g)) {
    refs++; const target = m[1];
    if (get(target) === undefined) bad(`(d) ${path} references {${target}} which does not exist`);
  }
}
console.log(`(d) ${refs} references resolved`);

// (e) ui.* must not depend on doc.* (one-way)
for (const [path,val] of Object.entries(all)) {
  if (!path.startsWith('ui.') || typeof val !== 'string') continue;
  if (/\{doc\./.test(val)) bad(`(e) ${path} references doc.* (ui must not depend on the document tree)`);
}

// (f) additive only vs v1.0.0
const same = (a,b) => JSON.stringify(a) === JSON.stringify(b);
for (const k of Object.keys(v10)) {
  if (k === 'contractVersion') continue;
  if (k === 'ui') { for (const kk of Object.keys(v10.ui)) if (!same(v10.ui[kk], t.ui[kk])) bad(`(f) additive: ui.${kk} changed`); }
  else if (k === 'font') { const strip = ({ stacks, stacksNote, ...r }) => r; if (!same(strip(v10.font), strip(t.font))) bad('(f) additive: font changed (stacks are governed by check-fonts.mjs)'); }
  else if (!same(v10[k], t[k])) bad(`(f) additive: ${k} changed`);
}
if (t.font.sizesPt.name !== 22 || t.font.sizesPt.body !== 10.5 || t.font.sizesPt.meta !== 9.5) bad('(f) frozen role sizes changed');
for (const sc of ['ar','latn']) for (const r of t.type.optical.roles) {
  if (t.type.optical[sc][r].size !== 1) bad(`(f) type.optical.${sc}.${r}.size != 1 (frozen sizes must not scale)`);
  if (sc === 'ar' && t.type.optical.ar[r].letterSpacingEm !== 0) bad(`(f) type.optical.ar.${r} has letter-spacing (breaks Arabic joining)`);
}
if (!t.changelog) bad('(f) changelog missing');
console.log(fail ? `${fail} FAIL` : 'CHECK-TOKENS PASS');
process.exit(fail ? 1 : 0);
