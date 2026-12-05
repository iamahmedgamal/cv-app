import fs from 'node:fs'; import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
const doc = await pdfjs.getDocument({ data: new Uint8Array(fs.readFileSync(process.argv[2])), useSystemFonts: true }).promise; let s='';
for (let p=1;p<=doc.numPages;p++){ const tc=await (await doc.getPage(p)).getTextContent(); s+=tc.items.map(i=>i.str).join('\n'); }
const c={}; for (const ch of s) if (/[\u200e\u200f\u202a-\u202e\u2066-\u2069]/.test(ch)) c[ch.codePointAt(0).toString(16)]=(c[ch.codePointAt(0).toString(16)]||0)+1; console.log(JSON.stringify(c), s.length);
