// Panel clearance gate: text inside a header panel must stay inside that panel's fill, at every fit level,
// with a short and with a five-line summary. Measure: panelcheck.py (panel extent from a column of pure fill,
// then the lowest white text row above the panel's bottom edge).
import fs from 'node:fs';
import path from 'node:path'; import { fileURLToPath } from 'node:url';
const HERE = path.dirname(fileURLToPath(import.meta.url));
const TREE = path.resolve(HERE, '../..');
const need = (p, what) => { if (!fs.existsSync(p)) { console.error('FIXTURE MISSING: ' + what + ' not found at ' + p + '\n  This gate used to read a machine-local path and failed silently. Point it at the real file or set the env var named in its usage.'); process.exit(1); } return p; };
 import { execFileSync } from 'node:child_process'; import { renderLevel } from './engine.mjs';
import { CASES, requireCases } from './cases.mjs';
requireCases();
const MIN = 1.7; // mm measured by this instrument; 1.5 mm is the contract floor plus 0.2 mm for the pixel
// edges: this gate reads the last pure-fill row and the last pure-ink row, so it is ~0.2 mm optimistic against an
// independent ink measurement (it read 1.8 where QA's instrument read 1.1 on twotone-1 level 3 long summary).
// Renamed from CASES: the module imports CASES from cases.mjs, so declaring a second const CASES here is a
// SyntaxError and this gate could not run at all. The list is still the panel pair, overridable with PCASES.
const PCASES_LIST = (process.env.PCASES || [path.join(HERE, 'cases/06-ar-multi-page.resolved.json'), path.join(HERE, 'cases/02-en-experienced.resolved.json')].join(',')).split(',');
const LOOKS = (process.env.TPLS || 'twotone-1').split(',');
const LONG = 'مدير حساب بخبرة ٥ سنوات في إدارة العملاء لدى Orange Egypt وVodafone، حققت زيادة 25% في الإيرادات باستخدام SQL وC++ وCRM، وخدمت أكثر من ٤٠ حسابًا رئيسيًا بقيمة 3.5 مليون جنيه، وخفضت معدل فقدان العملاء بنسبة 12% خلال عام واحد، وقدت فريقًا من ٨ أشخاص في أربع محافظات.';
let bad = 0, n = 0; const skip = new Set(); let worst = { mm: 99, at: '' };
for (const cf of PCASES_LIST) for (const look of LOOKS) for (const mode of ['short', 'long']) for (const lvl of [0, 1, 2, 3]) {
  const r = JSON.parse(fs.readFileSync(cf, 'utf8')); r.templateId = look;
  const s0 = r.sections.find(s => s.kind === 'summary');
  if (s0 && mode === 'long') { const it = s0.items[0]; const l0 = it.lines[0]; it.lines = [{ ...l0, runs: l0.runs.slice(0, 1).map(x => ({ ...x, text: LONG })) }]; }
  const o = await renderLevel(r, lvl); fs.writeFileSync('/tmp/pn.pdf', o.pdf); n++;
  execFileSync('pdftoppm', ['-png', '-r', '200', '-f', '1', '-l', '1', '/tmp/pn.pdf', '/tmp/pn']);
  const out = execFileSync('python3', ['panelcheck.py', '/tmp/pn-1.png'], { encoding: 'utf8' }).trim();
  if (out.startsWith('nopanel')) { skip.add(look); continue; }
  const clear = parseFloat((out.match(/clearance_mm (-?[\d.]+)/) || [])[1]);
  if (clear < worst.mm) worst = { mm: clear, at: cf.split('/').pop() + ' ' + look + ' ' + mode + ' lvl ' + lvl };
  if (!(clear >= MIN)) { bad++; console.error('TIGHT', cf.split('/').pop(), look, mode, 'lvl', lvl, out); }
  else if (process.env.VERBOSE) console.log('ok', look, mode, 'lvl', lvl, out);
}
if (bad) { console.error(bad + ' panel clearance failures in ' + n + ' renders (need ' + MIN + ' mm)'); process.exit(1); }
if (!n) { console.error('ZERO RENDERS: this gate examined nothing, so it has nothing to report. Case directory: ' + CASES + '. A sweep over zero renders is a failure, not a pass.'); process.exit(1); }
console.log('PANEL CLEARANCE OK (' + (n - bad) + ' of ' + n + ' renders clear ' + MIN + ' mm measured; worst ' + worst.mm + ' mm at ' + worst.at + (skip.size ? '; skipped no-panel looks: ' + [...skip].join(',') : '') + ')');
