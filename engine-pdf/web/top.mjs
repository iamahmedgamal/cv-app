import fs from 'node:fs'; import { execSync } from 'node:child_process'; import { renderPdf } from './engine.mjs';
const B='/downloads/cvapp/contracts/corpus/expected/';
for (const f of ['02-en-experienced','09-fr-ltr-latin-accents','01-ar-experienced']) for (const t of ['clean-1','compact-1']) for (const m of ['compact','normal','relaxed']) {
  const r=JSON.parse(fs.readFileSync(B+f+'.resolved.json','utf8')); r.templateId=t; r.style.margins=m;
  fs.writeFileSync('/tmp/t.pdf',(await renderPdf(r,{})).pdf); execSync('rm -f /tmp/t-*.png; pdftoppm -r 300 -png -f 1 -l 1 /tmp/t.pdf /tmp/t');
  const py=`
from PIL import Image;import glob
im=Image.open(sorted(glob.glob('/tmp/t-*.png'))[0]).convert('L');w,h=im.size;px=im.load()
for y in range(h):
  if any(px[x,y]<200 for x in range(0,w,2)): print(round(y/300*25.4,2));break`;
  console.log(f,t,m,execSync("python3 -c \""+py.replace(/"/g,'\\"')+"\"").toString().trim());
}
