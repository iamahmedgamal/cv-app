// The web's copy, checked where it now lives: contracts/i18n/ui.ar.json and ui.en.json, under `ui.web.*`.
//   1. every web key exists in both languages;
//   2. no dialect words in Arabic (the product's Arabic is neutral MSA);
//   3. no Latin letters glued to Arabic letters (they render jumbled);
//   4. no empty value, and every group the screens read is present.
//
//   node scripts/ui-keys-check.mjs
import fs from 'node:fs';

const AR = JSON.parse(fs.readFileSync(new URL('../../contracts/i18n/ui.ar.json', import.meta.url), 'utf8'));
const EN = JSON.parse(fs.readFileSync(new URL('../../contracts/i18n/ui.en.json', import.meta.url), 'utf8'));
const DIALECT = ['بكرة', 'تقدر', 'حاجة', 'بعدين', 'كمان', 'إيدك', 'دلوقتي', 'عشان', 'إزاي', 'ازاي', 'كده', 'مش', 'شيل', 'شيلها', 'شيلوا', 'لسه', 'خالص', 'هيتب', 'هنق'];
const GROUPS = ['ui.web.ui', 'ui.web.words', 'ui.web.template', 'ui.web.rate'];

let bad = 0;
const fail = (m) => { console.error(`  ✗ ${m}`); bad++; };

for (const g of GROUPS) {
  const ar = Object.keys(AR).filter(k => k.startsWith(`${g}.`));
  const en = Object.keys(EN).filter(k => k.startsWith(`${g}.`));
  if (!ar.length) fail(`${g}: no keys`);
  const onlyAr = ar.filter(k => !EN[k]); const onlyEn = en.filter(k => !AR[k]);
  if (onlyAr.length) fail(`${g}: only in Arabic: ${onlyAr.join(', ')}`);
  if (onlyEn.length) fail(`${g}: only in English: ${onlyEn.join(', ')}`);
  console.log(`${g}: ${ar.length} keys in both languages`);
}
for (const [k, v] of Object.entries(AR)) {
  if (!k.startsWith('ui.web.')) continue;
  if (!String(v).trim()) fail(`${k}: empty`);
  if (!EN[k]) continue;
  for (const w of DIALECT) if (new RegExp(`(^|[^\\u0600-\\u06FF])${w}($|[^\\u0600-\\u06FF])`).test(v)) fail(`${k}: dialect word "${w}" — ${JSON.stringify(v)}`);
  if (/[\u0621-\u064A][A-Za-z]|[A-Za-z][\u0621-\u064A]/.test(v)) fail(`${k}: Latin glued to Arabic — ${JSON.stringify(v)}`);
}
console.log(bad ? `\n${bad} problem(s)` : '\nCOPY OK (parity, MSA, no glued scripts, every group present)');
process.exit(bad ? 1 : 0);
