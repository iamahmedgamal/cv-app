import fs from 'node:fs'; import { execFileSync } from 'node:child_process'; import { renderPdf } from './engine.mjs';
const cv=JSON.parse(fs.readFileSync('/tmp/adv2/H09-ar-personal-details.resolved.json','utf8')); cv.templateId='cards-1';
const o=await renderPdf(cv,{fit:'none'}); fs.writeFileSync('/tmp/cardsnew.pdf',o.pdf);
execFileSync('pdftoppm',['-png','-r','110','-f','1','-l','1','/tmp/cardsnew.pdf','/tmp/cardsnew']);
console.log('pages',o.pageCount);
