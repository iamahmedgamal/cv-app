import fs from 'node:fs'; import { execFileSync } from 'node:child_process'; import { renderPdf } from './engine.mjs';
const jobs = [['/tmp/adv2/06-ar-multi-page.resolved.json','#5B2333','ta'],['/tmp/adv2/02-en-experienced.resolved.json','#5B2333','te']];
for (const [f, acc, out] of jobs) {
  const r = JSON.parse(fs.readFileSync(f, 'utf8'));
  r.templateId = 'twotone-1'; r.style.accent = acc;
  const o = await renderPdf(r, { fit: 'none' });
  fs.writeFileSync('/tmp/' + out + '.pdf', o.pdf);
  execFileSync('pdftoppm', ['-png','-r','150','-f','1','-l','1','/tmp/' + out + '.pdf','/tmp/' + out]);
  console.log(out, 'pages', o.pageCount);
}
