import fs from 'node:fs';
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
const BIDI=/[\u200e\u200f\u202a-\u202e\u2066-\u2069\u200c\u200d]/g;
const clean = s => s.normalize('NFC').replace(BIDI,'').replace(/[\u064b-\u0652\u0670]/g,'').replace(/[\s\u00a0]+/g,' ').trim();
for (const dir of ['out','out-fix']) {
  let lines=0, hitL=0, words=0, hitW=0;
  for (const f of fs.readdirSync(dir).filter(x=>x.endsWith('.pdf')).sort()) {
    const id=f.replace('.pdf','');
    const exp=JSON.parse(fs.readFileSync(`/downloads/cvapp/contracts/corpus/expected/${id}.lines.json`,'utf8')).lines;
    const doc=await pdfjs.getDocument({data:new Uint8Array(fs.readFileSync(dir+'/'+f))}).promise;
    let txt='';
    for(let i=1;i<=doc.numPages;i++){ const tc=await (await doc.getPage(i)).getTextContent(); txt+=tc.items.map(x=>x.str).join(''); }
    txt=clean(txt);
    for(const l of exp){ lines++; if(txt.includes(clean(l))) hitL++; }
    const ws=[...new Set(exp.flatMap(l=>clean(l).split(' ')).filter(w=>w.length>1))];
    for(const w of ws){ words++; if(txt.includes(w)) hitW++; }
  }
  console.log(`pdfjs ${dir.padEnd(8)} lines ${hitL}/${lines} (${(100*hitL/lines).toFixed(0)}%) | words ${hitW}/${words} (${(100*hitW/words).toFixed(1)}%)`);
}
