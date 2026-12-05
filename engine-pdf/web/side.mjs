import fs from 'node:fs'; import { execSync } from 'node:child_process'; import { renderPdf } from './engine.mjs';
for (const [f,d] of [['01-ar-experienced','/downloads/cvapp/contracts/corpus/expected/'],['02-en-experienced','/downloads/cvapp/contracts/corpus/expected/'],['H06-en-three-pages','/tmp/adv2/']]) for (const t of ['clean-1','compact-1']) for (const m of ['compact','normal']) {
  const r=JSON.parse(fs.readFileSync(d+f+'.resolved.json','utf8')); r.templateId=t; r.style.margins=m;
  fs.writeFileSync('/tmp/s.pdf',(await renderPdf(r,{})).pdf);
  execSync('rm -f /tmp/s-*.png; pdftoppm -r 300 -png -f 1 -l 1 /tmp/s.pdf /tmp/s');
  const py=`
from PIL import Image;import glob
f=sorted(glob.glob('/tmp/s-*.png'))[0];im=Image.open(f).convert('L');w,h=im.size;px=im.load()
xs=[x for x in range(w) if any(px[x,y]<235 for y in range(0,h,3))]
print('left',round(min(xs)/300*25.4,2),'right',round((w-max(xs))/300*25.4,2))`;
  console.log(f,m,execSync("python3 -c \""+py.replace(/"/g,'\\"')+"\"").toString().trim());
}
