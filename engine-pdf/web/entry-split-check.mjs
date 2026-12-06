// Entry-split gate (v1.0.66): an entry head must be followed by at least two of its own bullets on the page where it
// starts, so a page break can never orphan a head with one bullet. Remaining bullets may continue overleaf.
import fs from 'node:fs';
import {execFileSync} from 'node:child_process';
import {renderPdf} from './engine.mjs';
import {CASES, requireCases} from './cases.mjs';
requireCases();
const BIDI=/[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g;
const norm=s=>s.replace(BIDI,'').replace(/[\u064B-\u065F\u0670]/g,'').replace(/[\s\u00a0]+/g,' ').trim(); // Arabic diacritics: pdftotext reorders alef+tanween
const flat=s=>norm(s).replace(/\s+/g,'');
const rawPage=s=>s.replace(BIDI,''); // keeps line breaks so a title can be matched as its own line
const key=s=>flat(s).slice(0,20); // whitespace-free prefix: a bullet may wrap across lines
const dirs=(process.env.CASE_DIRS||CASES+'/').split(',').filter(d=>fs.existsSync(d));
const TPLS=(process.env.TPLS||'clean-1,institutional-1,timeline-1').split(',');
let renders=0, entries=0, bad=0;
for(const d of dirs) for(const f of fs.readdirSync(d).filter(x=>x.endsWith('.resolved.json')&&new RegExp(process.env.PFX||'.').test(x))) for(const t of TPLS){
  const r=JSON.parse(fs.readFileSync(d+f)); r.templateId=t;
  const o=await renderPdf(r,{fit:'none'}); renders++;
  fs.writeFileSync('/tmp/es.pdf',o.pdf);
  const pages=[]; for(let p=1;p<=o.pageCount;p++) pages.push(rawPage(execFileSync('pdftotext',['-f',String(p),'-l',String(p),'/tmp/es.pdf','-'],{encoding:'utf8'})));
  const titles=new Set(); for(const sec of r.sections) for(const it of sec.items||[]) { const t=(it.lines.find(l=>l.role==='title')||{}).runs?.map(x=>x.text).join(''); if(t) titles.add(flat(t)); }
  for(const s of r.sections) for(const it of s.items||[]){
    const title=(it.lines.find(l=>l.role==='title')||{}).runs?.map(x=>x.text).join(''); if(!title) continue;
    const nb=it.lines.filter(l=>l.role==='bullet').length; if(!nb) continue;
    const want=Math.min(2,nb), tl=flat(title);
    let found=false;
    for(let p=0;p<pages.length && !found;p++){
      const lines=pages[p].split('\n').map(l=>l.trim()).filter(Boolean);
      const i=lines.findIndex(l=>flat(l)===tl);
      if(i<0) continue;
      // a masthead role line can read exactly like an entry title; only a match below the first section heading is a head
      const secTitles=new Set((r.sections||[]).map(sec=>flat((sec.title||{}).text||'')));
      const firstSec=lines.findIndex(l=>secTitles.has(flat(l)));
      if(firstSec>=0 && i<firstSec) continue;
      found=true; entries++;
      let seen=0;
      for(let k=i+1;k<lines.length;k++){ const f=flat(lines[k]); if(titles.has(f)) break; if(lines[k].includes('\u2022')) seen++; }
      if(seen<want){ bad++; if(bad<6) console.error('ORPHANED HEAD',f,t,JSON.stringify(title),'bullets on its page:',seen,'need',want); }
    }
  }
}
if(!entries){ console.error('ZERO ENTRIES: gate examined nothing'); process.exit(1); }
if(bad){ console.error(bad+' of '+entries+' entries orphaned in '+renders+' renders'); process.exit(1); }
console.log('ENTRY SPLIT OK ('+renders+' renders, '+entries+' entry heads each followed by at least two of their bullets on the same page)');
