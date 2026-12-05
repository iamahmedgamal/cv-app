import fs from 'node:fs'; import { renderLevel } from './engine.mjs';
const looks=['clean-1','classic-1','compact-1','minimal-1','executive-1','boldheaders-1','magazine-1','cards-1','marker-1','framed-1'];
const f='/tmp/adv2/H09-ar-personal-details.resolved.json';
for (const t of looks) { const cv=JSON.parse(fs.readFileSync(f,'utf8')); cv.templateId=t; const out=[];
  for (const l of [0,1,2,3]) out.push((await renderLevel(cv,l)).pageCount);
  console.log('H09-ar', t.padEnd(13), out.join(',')); }
