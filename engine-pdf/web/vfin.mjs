import fs from 'node:fs'; import { execFileSync } from 'node:child_process'; import { renderPdf } from './engine.mjs';
const r=JSON.parse(fs.readFileSync('/tmp/adv2/06-ar-multi-page.resolved.json','utf8')); r.templateId='bandcolour-1'; r.style.accent='#1F3A5F';
const o=await renderPdf(r,{fit:'none'}); fs.writeFileSync('/tmp/fin.pdf',o.pdf);
execFileSync('pdftoppm',['-png','-r','200','-f','1','-l','1','/tmp/fin.pdf','/tmp/fin']); console.log('pages',o.pageCount);
