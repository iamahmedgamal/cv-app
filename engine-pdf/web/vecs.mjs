import fs from 'node:fs'; import { probeFit, renderPdf } from './engine.mjs';
const C='/downloads/cvapp/contracts/corpus/expected/', A='/tmp/adv2/';
const cases=[[C+'06-ar-multi-page.resolved.json'],[A+'H06-en-three-pages.resolved.json'],[A+'H06-ar-three-pages.resolved.json'],[A+'H02-ar-60-word-bullets.resolved.json']];
for (const t of ['minimal-1','executive-1','boldheaders-1','magazine-1','cards-1','marker-1','framed-1'])
  for (const [f] of cases) {
    const cv=JSON.parse(fs.readFileSync(f,'utf8')); cv.templateId=t;
    const p=await probeFit(cv,{target:2}); const r=await renderPdf(cv,{fit:'auto',target:2});
    console.log(t.padEnd(13), f.split('/').pop().replace('.resolved.json','').padEnd(26), 'levels', p.levels.map(l=>l.pageCount).join(','), '| target2 ship', r.pageCount, 'level', r.fitLevel, 'reached', r.fitReached);
  }
