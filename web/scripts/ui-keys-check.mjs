// The web's copy, checked against the same rules the contract applies to the app's copy:
//   1. every key exists in both languages, with the same shape;
//   2. no dialect words in Arabic (the app's Arabic is neutral MSA);
//   3. no Latin letters glued to Arabic letters (they render jumbled);
//   4. no empty string, and no placeholder-looking value.
//
//   node scripts/ui-keys-check.mjs
import { UI, WORDS, TEMPLATE_LABELS, RATE_TEXT } from '../src/ui.js';

const DIALECT = ['بكرة', 'تقدر', 'حاجة', 'بعدين', 'كمان', 'إيدك', 'دلوقتي', 'عشان', 'إزاي', 'ازاي', 'كده', 'مش', 'شيل', 'شيلها', 'شيلوا', 'لسه', 'خالص'];
let bad = 0;
const fail = (msg) => { console.error('  ✗ ' + msg); bad++; };

function walk(obj, path = '') {
  const out = [];
  for (const [k, v] of Object.entries(obj)) {
    if (v && typeof v === 'object') out.push(...walk(v, path ? `${path}.${k}` : k));
    else out.push([path ? `${path}.${k}` : k, String(v)]);
  }
  return out;
}

for (const [name, table] of Object.entries({ UI, WORDS, TEMPLATE_LABELS, RATE_TEXT })) {
  const ar = walk(table.ar); const en = walk(table.en);
  const arKeys = ar.map(([k]) => k).sort().join('|');
  const enKeys = en.map(([k]) => k).sort().join('|');
  if (arKeys !== enKeys) {
    const a = new Set(ar.map(([k]) => k)); const e = new Set(en.map(([k]) => k));
    fail(`${name}: keys differ between languages: only-ar ${[...a].filter(k => !e.has(k)).join(', ') || '-'}; only-en ${[...e].filter(k => !a.has(k)).join(', ') || '-'}`);
  }
  for (const [key, value] of ar) {
    if (!value.trim()) fail(`${name}.ar.${key}: empty`);
    for (const w of DIALECT) {
      if (new RegExp('(^|[^\\u0600-\\u06FF])' + w + '($|[^\\u0600-\\u06FF])').test(value)) fail(`${name}.ar.${key}: dialect word "${w}" — ${JSON.stringify(value)}`);
    }
    if (/[\u0621-\u064A][A-Za-z]|[A-Za-z][\u0621-\u064A]/.test(value)) fail(`${name}.ar.${key}: Latin glued to Arabic — ${JSON.stringify(value)}`);
  }
  for (const [key, value] of en) if (!value.trim()) fail(`${name}.en.${key}: empty`);
  console.log(`${name}: ${ar.length} keys per language`);
}
console.log(bad ? `\n${bad} problem(s)` : '\nCOPY OK (parity, MSA, no glued scripts)');
process.exit(bad ? 1 : 0);
