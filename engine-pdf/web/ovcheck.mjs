import fs from 'node:fs'; import { execFileSync } from 'node:child_process'; import { renderLevel } from './engine.mjs';
const base = JSON.parse(fs.readFileSync('/tmp/adv2/06-ar-multi-page.resolved.json', 'utf8'));
const long = 'مدير حساب بخبرة ٥ سنوات في إدارة العملاء لدى Orange Egypt وVodafone، حققت زيادة 25% في الإيرادات باستخدام SQL وC++ وCRM، وخدمت أكثر من ٤٠ حسابًا رئيسيًا بقيمة 3.5 مليون جنيه، وخفضت معدل فقدان العملاء بنسبة 12% خلال عام واحد، وقدت فريقًا من ٨ أشخاص في أربع محافظات.';
function variant(mode) {
  const r = JSON.parse(JSON.stringify(base)); r.templateId = 'twotone-1'; r.style.accent = '#5B2333';
  if (mode === 'long') { const it = r.sections[0].items[0]; const l = it.lines[0];
    l.runs = l.runs.slice(0, 1).map(x => ({ ...x, text: long })); it.lines = [l]; }
  return r;
}
for (const mode of ['base', 'long']) for (const lvl of [0, 1, 2, 3]) {
  const r = variant(mode);
  const o = await renderLevel(r, lvl);
  fs.writeFileSync('/tmp/ov.pdf', o.pdf);
  execFileSync('pdftoppm', ['-png','-r','200','-f','1','-l','1','/tmp/ov.pdf','/tmp/ov']);
  execFileSync('pdftotext', ['-f','1','-l','1','-bbox','/tmp/ov.pdf','/tmp/ov.xhtml']);
  const out = execFileSync('python3', ['overflow.py','/tmp/ov-1.png','/tmp/ov.xhtml'], { encoding: 'utf8' }).trim();
  console.log(mode, 'lvl', lvl, 'pages', o.pageCount, out);
}
