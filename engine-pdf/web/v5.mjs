import fs from 'node:fs'; import { execFileSync } from 'node:child_process'; import { renderLevel } from './engine.mjs';
const base = JSON.parse(fs.readFileSync('/tmp/adv2/06-ar-multi-page.resolved.json', 'utf8'));
const pieces = ['مدير حساب بخبرة ٥ سنوات في إدارة العملاء لدى Orange Egypt وVodafone،','حققت زيادة 25% في الإيرادات باستخدام SQL وC++ وCRM،','وخدمت أكثر من ٤٠ حسابًا رئيسيًا بقيمة 3.5 مليون جنيه،','وخفضت معدل فقدان العملاء بنسبة 12% خلال عام واحد،','وقدت فريقًا من ٨ أشخاص في أربع محافظات.'];
const r = JSON.parse(JSON.stringify(base)); r.templateId = 'twotone-1'; r.style.accent = '#5B2333';
const it = r.sections[0].items[0]; const l0 = it.lines[0];
it.lines = pieces.map(t => ({ ...l0, runs: l0.runs.slice(0, 1).map(x => ({ ...x, text: t })) }));
const o = await renderLevel(r, 0); fs.writeFileSync('/tmp/five.pdf', o.pdf);
execFileSync('pdftoppm', ['-png','-r','200','-f','1','-l','1','/tmp/five.pdf','/tmp/five']);
console.log('pages', o.pageCount);
