import fs from 'node:fs'; import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs'; import { renderPdf } from './engine.mjs';
const base = JSON.parse(fs.readFileSync('/downloads/cvapp/contracts/corpus/expected/01-ar-experienced.resolved.json', 'utf8'));
const variants = { current: r => r, 'rtl-noisolate': r => { r.dir = r.dir; return r; } };
async function tx(pdf){ const doc = await pdfjs.getDocument({ data: new Uint8Array(pdf), useSystemFonts: false, verbosity: 0 }).promise; const tc = await (await doc.getPage(1)).getTextContent(); return tc.items.map(i=>i.str); }
const mut = (f) => { const r = JSON.parse(JSON.stringify(base)); for (const s of r.sections) for (const it of s.items) for (const l of it.lines) if (l.role==='date') l.runs = f(l.runs); return r; };
const V = { current: x=>x, rtlNoIso: runs=>runs.map(r=>({...r,isolate:false})), ltrIso: runs=>runs.map(r=>({...r,dir:'ltr'})), ltrNoIso: runs=>runs.map(r=>({...r,dir:'ltr',isolate:false})) };
for (const [k,f] of Object.entries(V)) { const o = await renderPdf(mut(f), {fit:'none'}); const items = await tx(o.pdf); const i = items.findIndex(x=>x.includes('2022')); console.log(k, JSON.stringify(items.slice(Math.max(0,i-3), i+9))); }
