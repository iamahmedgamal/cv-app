import fs from 'node:fs'; import { execFileSync } from 'node:child_process';
const dir = process.argv[2] || 'out';
const BIDI=/[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g;
const AR=/[\u0600-\u06ff\u0750-\u077f\ufb50-\ufdff\ufe70-\ufeff]/;
const clean = s => s.normalize('NFC').replace(BIDI,'').replace(/[\u064b-\u0652\u0670]/g,'').replace(/[\s\u00a0]+/g,' ').trim();
function unvisual(line){
  const toks = line.split(' ');
  const runs=[]; for(const t of toks){ const rtl = AR.test(t); if(runs.length && runs.at(-1).rtl===rtl) runs.at(-1).t.push(t); else runs.push({rtl,t:[t]}); }
  if(runs.length<2) return line;
  const out=[]; for(const r of [...runs].reverse()) out.push(...(r.rtl? [...r.t].reverse() : r.t));
  return out.join(' ');
}
const tot={raw:0,layout:0,norm:0,lines:0};
for (const f of fs.readdirSync(dir).filter(x=>x.endsWith('.pdf')).sort()) {
  const id=f.replace('.pdf','');
  const exp=JSON.parse(fs.readFileSync(`/downloads/cvapp/contracts/corpus/expected/${id}.lines.json`,'utf8')).lines.map(clean);
  const rawTxt=clean(execFileSync('pdftotext',['-raw',dir+'/'+f,'-'],{encoding:'utf8'}).replace(/\n/g,' '));
  const layTxt=clean(execFileSync('pdftotext',['-layout',dir+'/'+f,'-'],{encoding:'utf8'}).replace(/\n/g,' '));
  const hit=(h,n)=>h.includes(n), hitU=(h,n)=>h.includes(n)||h.includes(unvisual(n));
  let r=0,l=0,u=0,missU=[];
  for(const line of exp){
    if(hit(rawTxt,line)) r++;
    if(hit(layTxt,line)) l++;
    if(hitU(rawTxt,line)||hitU(layTxt,line)) u++; else missU.push(line.slice(0,40));
  }
  tot.raw+=r; tot.layout+=l; tot.norm+=u; tot.lines+=exp.length;
  console.log(id.padEnd(24), `lines ${exp.length}`.padEnd(10), `raw ${r}`.padEnd(7), `layout ${l}`.padEnd(10), `norm ${u}`, missU.length?'MISS '+JSON.stringify(missU.slice(0,2)):'');
}
console.log(`TOTAL lines ${tot.lines} | raw ${tot.raw} (${(100*tot.raw/tot.lines).toFixed(0)}%) | layout ${tot.layout} (${(100*tot.layout/tot.lines).toFixed(0)}%) | normalised ${tot.norm} (${(100*tot.norm/tot.lines).toFixed(0)}%)`);
