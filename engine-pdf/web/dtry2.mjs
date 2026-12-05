import fs from 'node:fs'; import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs'; import { renderPdf } from './engine.mjs';
const base = JSON.parse(fs.readFileSync('/downloads/cvapp/contracts/corpus/expected/01-ar-experienced.resolved.json', 'utf8'));
const mut = (f) => { const r = JSON.parse(JSON.stringify(base)); for (const s of r.sections) for (const it of s.items) for (const l of it.lines) if (l.role==='date') l.runs = l.runs.map(x=>({...x, ...f(x)})); return r; };
const V = {
 cur: x=>({}),
 hyphen: x=>({text:x.text.replace('–','-')}),
 rlm: x=>({text:x.text.replace('–','\u200f–\u200f')}),
 alm: x=>({text:x.text.replace('–','\u061c–\u061c')}),
 nbsp: x=>({text:x.text.replace(/ – /,'\u00a0–\u00a0')}),
 slash: x=>({text:x.text.replace('–','/')}),
 ltr: x=>({dir:'ltr', isolate:false}),
};
for (const [k,f] of Object.entries(V)) { const o = await renderPdf(mut(f), {fit:'none'}); const doc = await pdfjs.getDocument({ data: new Uint8Array(o.pdf), useSystemFonts: false, verbosity: 0 }).promise; const tc = await (await doc.getPage(1)).getTextContent(); let s=''; for (const it of tc.items) s += it.str + (it.hasEOL ? '\n' : ' ');
 const m = s.match(/يناير[^O]*?2024/); console.log(k, JSON.stringify(m && m[0])); }
console.log('--- word');
{ const o = await renderPdf(mut(x=>({text:x.text.replace('–','إلى')})), {fit:'none'}); const doc = await pdfjs.getDocument({ data: new Uint8Array(o.pdf), useSystemFonts: false, verbosity: 0 }).promise; const tc = await (await doc.getPage(1)).getTextContent(); let s=''; for (const it of tc.items) s += it.str + (it.hasEOL ? '\n' : ' '); console.log(JSON.stringify(s.match(/يناير[^O]*?2024/)?.[0])); }
