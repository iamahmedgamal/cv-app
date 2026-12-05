import fs from 'node:fs'; import { renderLevel } from './engine.mjs';
const cv=JSON.parse(fs.readFileSync('/tmp/adv2/H09-ar-personal-details.resolved.json','utf8')); cv.templateId='cards-1';
const o=await renderLevel(cv,0); fs.writeFileSync('/tmp/vb.pdf',o.pdf);
