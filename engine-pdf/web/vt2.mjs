import fs from 'node:fs'; import { execFileSync } from 'node:child_process'; import { renderPdf } from './engine.mjs';
const r = JSON.parse(fs.readFileSync('/tmp/adv2/06-ar-multi-page.resolved.json', 'utf8'));
r.templateId = 'twotone-1'; r.style.accent = '#5B2333';
const o = await renderPdf(r, { fit: 'none' }); fs.writeFileSync('/tmp/ta2.pdf', o.pdf);
execFileSync('pdftoppm', ['-png','-r','200','-f','1','-l','1','/tmp/ta2.pdf','/tmp/ta2']);
console.log('pages', o.pageCount);
