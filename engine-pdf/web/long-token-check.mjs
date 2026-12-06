// Regression: oversized Latin prose must remain complete and inside the page margins.
import fs from 'node:fs';
import {execFileSync} from 'node:child_process';
import {renderPdf} from './engine.mjs';
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
const src=JSON.parse(fs.readFileSync(new URL('./cases/H12-ar-long-latin-prose.resolved.json',import.meta.url)));
const expected=src.sections[0].items[0].lines[0].runs.filter(r=>r.isolate).map(r=>r.text).join('')+'.';
let n=0;
for(const tpl of ['clean-1','institutional-1','sidebar-1','timeline-1','tabular-1'])for(const margins of ['normal','compact','relaxed']){
 const r=structuredClone(src);r.templateId=tpl;r.style.margins=margins;
 const o=await renderPdf(r);const doc=await pdfjs.getDocument({data:new Uint8Array(o.pdf),useSystemFonts:false,verbosity:0}).promise;let raw='';
 for(let i=1;i<=doc.numPages;i++){const page=await doc.getPage(i);const tc=await page.getTextContent();raw+=tc.items.map(it=>it.str).join('');}
 const normalized=raw.replace(/[\p{Cf}\s]/gu,'');if(!normalized.includes(expected))throw Error(`extraction changed ${tpl} ${margins}`);
 fs.writeFileSync('/tmp/lc.pdf',o.pdf);
 const boxes=execFileSync('pdftotext',['-bbox','/tmp/lc.pdf','-'],{encoding:'utf8'});
 for(const p of boxes.split('<page').slice(1)){const width=+p.match(/width="([\d.]+)"/)[1];for(const w of p.matchAll(/<word xMin="([\d.]+)" yMin="[\d.]+" xMax="([\d.]+)"/g))if(+w[1]<12*72/25.4-1||+w[2]>width-12*72/25.4+1)throw Error(`word outside 12mm ${tpl} ${margins}`);}
 n++;
}
console.log(`LONG TOKEN OK ${n}/15 renders, exact Latin characters and punctuation retained, all word boxes inside 12 mm`);
