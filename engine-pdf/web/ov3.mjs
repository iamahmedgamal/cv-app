import fs from 'node:fs'; import { execFileSync } from 'node:child_process'; import { renderLevel } from './engine.mjs';
const base = JSON.parse(fs.readFileSync('/tmp/adv2/06-ar-multi-page.resolved.json', 'utf8'));
const pieces = ['مدير حساب بخبرة ٥ سنوات في إدارة العملاء لدى Orange Egypt وVodafone،','حققت زيادة 25% في الإيرادات باستخدام SQL وC++ وCRM،','وخدمت أكثر من ٤٠ حسابًا رئيسيًا بقيمة 3.5 مليون جنيه،','وخفضت معدل فقدان العملاء بنسبة 12% خلال عام واحد،','وقدت فريقًا من ٨ أشخاص في أربع محافظات.'];
function variant(mode) {
  const r = JSON.parse(JSON.stringify(base)); r.templateId = 'twotone-1'; r.style.accent = '#5B2333';
  if (mode === 'five') { const it = r.sections[0].items[0]; const l0 = it.lines[0];
    it.lines = pieces.map(t => ({ ...l0, runs: l0.runs.slice(0, 1).map(x => ({ ...x, text: t })) })); }
  return r;
}
for (const mode of ['base','five']) {
  const r = variant(mode);
  const txt = execFileSync('node', ['-e', 'process.stdout.write(JSON.stringify(JSON.parse(require("fs").readFileSync(0,"utf8")).sections[0].items[0].lines.map(l=>l.runs.map(r=>r.text).join("")).join(" ")))'], { input: JSON.stringify(r), encoding: 'utf8' });
  const o = await renderLevel(r, 0);
  fs.writeFileSync('/tmp/ov_' + mode + '.pdf', o.pdf);
  const page1 = execFileSync('pdftotext', ['-f','1','-l','1','/tmp/ov_' + mode + '.pdf','-'], { encoding: 'utf8' });
  console.log(mode, 'pages', o.pageCount, 'summary in model chars', txt.length, 'page1 words', page1.split(/\s+/).filter(Boolean).length);
}
