import fs from 'node:fs'; import { execFileSync } from 'node:child_process'; import { renderPdf, probeFit } from './engine.mjs';
const pgm = buf => { let i=0; const next=()=>{while([32,10,13,9].includes(buf[i]))i++; let s=i; while(i<buf.length&&![32,10,13,9].includes(buf[i]))i++; return buf.toString('latin1',s,i);};
  if(next()!=='P5') throw new Error('not P5'); const w=+next(), h=+next(); next(); i++; return {w,h,d:buf.subarray(i)}; };
const DPI=300, PX=DPI/25.4;
const bounds = f => { const {w,h,d}=pgm(fs.readFileSync(f)); let x0=w,x1=-1,y0=h,y1=-1;
  for(let y=0;y<h;y++) for(let x=0;x<w;x++) if(d[y*w+x]<235){ if(x<x0)x0=x; if(x>x1)x1=x; if(y<y0)y0=y; if(y>y1)y1=y; }
  return {left:+(x0/PX).toFixed(1), right:+((w-1-x1)/PX).toFixed(1), top:+(y0/PX).toFixed(1), bottom:+((h-1-y1)/PX).toFixed(1)}; };
// 1) cards-1 page 1 vs page 2 ink
const cv=JSON.parse(fs.readFileSync('/downloads/cvapp/contracts/corpus/expected/06-ar-multi-page.resolved.json','utf8')); cv.templateId='cards-1';
const o=await renderPdf(cv,{fit:'none'}); fs.writeFileSync('/tmp/d1.pdf',o.pdf);
execFileSync('pdftoppm',['-gray','-r','300','/tmp/d1.pdf','/tmp/d1']);
for (const p of fs.readdirSync('/tmp').filter(x=>/^d1-\d+\.pgm$/.test(x)).sort())
  console.log('cards-1 06-ar page', p.match(/-(\d+)\.pgm/)[1], JSON.stringify(bounds('/tmp/'+p)));
for (const p of fs.readdirSync('/tmp').filter(x=>/^d1-\d+\.pgm$/.test(x))) fs.unlinkSync('/tmp/'+p);
// 2) H09-ar fit levels per look
const f2='/tmp/adv2/H09-ar-personal-details.resolved.json';
for (const t of ['clean-1','classic-1','compact-1','minimal-1','executive-1','boldheaders-1','magazine-1','cards-1','marker-1','framed-1']) {
  const c=JSON.parse(fs.readFileSync(f2,'utf8')); c.templateId=t; const p=await probeFit(c,{target:1});
  console.log('H09-ar', t.padEnd(13), 'levels', p.levels.map(l=>l.pageCount).join(','), 'chosen', p.chosen, 'reached', p.fitReached);
}
