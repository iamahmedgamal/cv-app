import fs from 'node:fs'; import { execSync } from 'node:child_process'; import { renderPdf } from './engine.mjs';
for (const [f,d] of [['06-ar-multi-page','/downloads/cvapp/contracts/corpus/expected/'],['H06-en-three-pages','/tmp/adv2/'],['H06-ar-three-pages','/tmp/adv2/']]) for (const t of ['classic-1','clean-1']) {
  const r=JSON.parse(fs.readFileSync(d+f+'.resolved.json','utf8')); r.templateId=t;
  const o=await renderPdf(r,{}); fs.writeFileSync('/tmp/ink.pdf',o.pdf);
  execSync('rm -f /tmp/ink-*.png; pdftoppm -r 300 -png /tmp/ink.pdf /tmp/ink');
  const py=`
from PIL import Image;import glob
for f in sorted(glob.glob('/tmp/ink-*.png')):
  im=Image.open(f).convert('L');w,h=im.size;px=im.load();last=0
  for y in range(h-1,-1,-1):
    if any(px[x,y]<200 for x in range(0,w,2)): last=y;break
  print(round((h-last)/300*25.4,1),end=' ')
`;
  console.log(f,t,execSync('python3 -c "'+py.replace(/"/g,'\\"')+'"').toString().trim());
}
