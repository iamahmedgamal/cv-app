import fs from 'node:fs'; import { execFileSync } from 'node:child_process';
const dir = process.argv[2] || 'out';
const BIDI=/[\u200e\u200f\u202a-\u202e\u2066-\u2069\u200c\u200d]/g;
const clean = s => s.normalize('NFC').replace(BIDI,'').replace(/[\u064b-\u0652\u0670]/g,'').replace(/[\s\u00a0]+/g,' ').trim();
let tw=0, tl=0, tr=0;
for (const f of fs.readdirSync(dir).filter(x=>x.endsWith('.pdf')).sort()) {
  const id=f.replace('.pdf','');
  const exp=JSON.parse(fs.readFileSync(`/downloads/cvapp/contracts/corpus/expected/${id}.lines.json`,'utf8')).lines;
  const words=[...new Set(exp.flatMap(l=>clean(l).split(' ')).filter(w=>w.length>1))];
  const lay=clean(execFileSync('pdftotext',['-layout',dir+'/'+f,'-'],{encoding:'utf8'}));
  const raw=clean(execFileSync('pdftotext',['-raw',dir+'/'+f,'-'],{encoding:'utf8'}));
  const mL=words.filter(w=>!lay.includes(w)), mR=words.filter(w=>!raw.includes(w));
  tw+=words.length; tl+=words.length-mL.length; tr+=words.length-mR.length;
  console.log(id.padEnd(24), `words ${words.length}`.padEnd(11), `layout ${words.length-mL.length}`.padEnd(9), `raw ${words.length-mR.length}`, mL.length?('missing '+JSON.stringify(mL.slice(0,3))):'');
}
console.log(`TOTAL words ${tw} | layout ${tl} (${(100*tl/tw).toFixed(1)}%) | raw ${tr} (${(100*tr/tw).toFixed(1)}%)`);
