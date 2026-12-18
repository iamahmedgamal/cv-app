// Two rules. (1) No catalog value may name a third-party menu item (it expires). (2) Known Arabic typo classes that change meaning.
import fs from 'node:fs'; let bad = 0;
const menu = [/settings (and|&) privacy/i, /data privacy/i, /get a copy of your data/i, /الإعدادات والخصوصية/, /خصوصية البيانات/, /الحصول على نسخة من بياناتك/];
// Egyptian dialect words that reached the web catalog once (the tracker notes, the import hint). The list is not a
// grammar of the dialect; it is the words that actually slipped through, kept so they cannot slip through again.
const colloquial = ['بكرة','تقدر','حاجة','بعدين','كمان','إيدك','دلوقتي','عشان','إزاي','ازاي','كده','مش','شيل','شيلها','شيلوا',
  'اللي','اختار','اتقري','مفيهوش','بيقرا','بيتقرا','بيجهّز','بيتعرض','بيحدد','بيتشطب','بيتبعت','عايز','عاوز','خلي','من غير',
  // A second slip-through (2026-12-18 review): words the first list did not name, in template literals and in the
  // Android catalogs this script never opened. Same rule: each word that shipped is kept so it cannot ship again.
  'لسه','استنى','ده','دي','تاني','متظبطة','بيحفظ','بيزامن','اتقفلت','اتعدّلت','اتحذف','اتمسحت','محتاج','لازم','مفيش','هيتحذف','كملش','التاني','هيكمل','اتأكد'];
const typos = [[/تزيل/, 'تزيل (remove) where تنزيل (download) is meant'], [/\bتحمل بياناتك/, 'تحمل (bear) where تحميل/تنزيل is meant']];
for (const f of ['i18n/ar.json', 'i18n/en.json', 'i18n/ui.ar.json', 'i18n/ui.en.json']) {
  const d = JSON.parse(fs.readFileSync(f, 'utf8'));
  for (const [k, v] of Object.entries(d)) { if (typeof v !== 'string') continue;
    for (const r of menu) if (r.test(v)) { console.error(f, k, 'names a third-party menu item'); bad++; }
    if (f.includes('ar.json')) for (const w of colloquial) if (new RegExp('(^|[^\\u0600-\\u06FF])' + w + '($|[^\\u0600-\\u06FF])').test(v)) { console.error(f, k, 'colloquial word', w, '(app Arabic is neutral MSA)'); bad++; }
    if (/\blanes?\s+[A-K]\b|another lane|\bworkstream\b/i.test(v) || /مسار\s+[A-K]\b|فريق آخر/.test(v)) { console.error(f, k, 'internal project wording (lane, team) in user-facing copy'); bad++; }
    if (f.includes('ar.json') && /[\u0621-\u064A][A-Za-z]|[A-Za-z][\u0621-\u064A]/.test(v.replace(/\{[^}]*\}/g, ''))) { console.error(f, k, 'Latin letters glued to Arabic letters (renders jumbled): separate them'); bad++; }
    if (f.startsWith('i18n/ui.')) { const nAr = (v.match(/[\u0600-\u06FF]/g) || []).length, nLa = (v.replace(/\{[^}]*\}/g, '').match(/[A-Za-z]/g) || []).length;
      if (f.includes('ar.json') && nAr === 0 && nLa >= 20) { console.error(f, k, 'Arabic catalog holds English prose (swapped with ui.en.json?)'); bad++; }
      if (f.includes('en.json') && nAr > nLa && k !== 'ui.ed.ar.sample') { console.error(f, k, 'English catalog holds Arabic prose (swapped with ui.ar.json?)'); bad++; } }
    for (const [r, why] of typos) if (r.test(v)) { console.error(f, k, why); bad++; } }
}
// Some of the web app's Arabic is inline rather than in the catalog (the landing page carries all of its copy, the
// rating panel has a fallback line), and that is exactly where the dialect shipped. Every quoted Arabic string in
// web/src goes through the same list, so inline copy cannot drift into a register the catalog forbids.
for (const file of fs.readdirSync('../web/src').filter(f => f.endsWith('.js'))) {
  const src = fs.readFileSync('../web/src/' + file, 'utf8');
  for (const m of src.matchAll(/'([^'\\\n]*[\u0600-\u06FF][^'\\\n]*)'|`([^`\\]*[\u0600-\u06FF][^`\\]*)`/g)) {
    m[1] = m[1] ?? m[2];
    for (const w of colloquial) if (new RegExp('(^|[^\\u0600-\\u06FF])' + w + '($|[^\\u0600-\\u06FF])').test(m[1])) {
      console.error('web/src/' + file, 'colloquial word', w, '(app Arabic is neutral MSA)'); bad++;
    }
  }
}
// The Android app carries its own Arabic catalogs and a few inline strings; neither was scanned, and both held
// dialect the web catalog forbids. Same list, same rule.
for (const f of ['../android/app/src/main/assets/ui/ar.json', '../android/app/src/main/assets/contract/i18n/ui.ar.json']) {
  const d = JSON.parse(fs.readFileSync(f, 'utf8'));
  for (const [k, v] of Object.entries(d)) { if (typeof v !== 'string') continue;
    for (const w of colloquial) if (new RegExp('(^|[^\\u0600-\\u06FF])' + w + '($|[^\\u0600-\\u06FF])').test(v)) { console.error(f, k, 'colloquial word', w, '(app Arabic is neutral MSA)'); bad++; } }
}
for (const file of fs.readdirSync('../android/app/src/main/kotlin/cv/app').filter(f => f.endsWith('.kt'))) {
  const src = fs.readFileSync('../android/app/src/main/kotlin/cv/app/' + file, 'utf8');
  for (const m of src.matchAll(/"([^"\\\n]*[\u0600-\u06FF][^"\\\n]*)"/g)) {
    for (const w of colloquial) if (new RegExp('(^|[^\\u0600-\\u06FF])' + w + '($|[^\\u0600-\\u06FF])').test(m[1])) {
      console.error('android/' + file, 'colloquial word', w, '(app Arabic is neutral MSA)'); bad++;
    }
  }
}
if (bad) process.exit(1); console.log('STRING RULES OK (no third-party menu names, no dialect words, typo list clean)');
