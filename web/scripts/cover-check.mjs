// Measures the cover letter the way the importer is measured: against a known CV and a known posting, so "it works" is
// a printed letter and a list of words it matched, not a claim.
//
//   node scripts/cover-check.mjs
import fs from 'node:fs';
import { buildCoverLetter } from '../src/cover.js';

const arDoc = JSON.parse(fs.readFileSync('/tmp/doc-imported.json', 'utf8'));
const enDoc = JSON.parse(fs.readFileSync('/tmp/doc-en.json', 'utf8'));

const postingAr = `مطلوب مدير حساب لديه خبرة في إدارة العملاء والتفاوض و SQL و CRM، ويفضل من لديه خبرة في تحليل البيانات و Power BI.
المهام: إدارة محفظة عملاء، تحقيق أهداف المبيعات، تقارير شهرية للإدارة.`;
const postingEn = `We are hiring a Key Account Manager. You will own a portfolio of enterprise accounts, run quarterly
negotiations, and report revenue in SQL and CRM. Experience with Salesforce and Power BI is a plus.`;

for (const [locale, posting, role, company, profile] of [['ar', postingAr, '', '', arDoc.profile], ['en', postingEn, '', 'Orange Egypt', enDoc.profile]]) {
  const r = buildCoverLetter({ profile, locale, posting, role, company });
  console.log(`\n===== ${locale} =====`);
  console.log(r.text);
  console.log(`\nmatched: ${r.matched.join(', ')}`);
  console.log(`missing: ${r.missing.join(', ')}`);
  console.log(`words: ${r.text.split(/\s+/).length}`);
}

const empty = buildCoverLetter({ profile: enDoc.profile, locale: 'en', posting: '', role: '', company: '' });
console.log('\n===== en, no posting, no role =====');
console.log(empty.text);
