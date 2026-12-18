// Offline proof for src/ai.js: the fact guard and the consent/transport
// behaviour, with a mocked fetch. No network is touched — every fetchImpl
// below is a local stub, and the consent test proves the stub is never
// called without explicit consent. Run: node scripts/ai-check.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  AI_ENDPOINT, AI_DISCLOSURE, guardRewrite,
  improveSummary, improveBullets, repairImportedText,
} from '../src/ai.js';

let checks = 0;
const ok = (cond, msg) => { checks += 1; assert.ok(cond, msg); };
const eq = (a, b, msg) => { checks += 1; assert.equal(a, b, msg); };

// A fetch stub that records calls and answers from a script of responses:
// { status, body, headers } or { throw: Error } or { hang: true }.
function stubFetch(script) {
  const calls = [];
  const queue = [...script];
  const fetchImpl = async (url, init) => {
    calls.push({ url, init });
    const step = queue.length > 1 ? queue.shift() : queue[0];
    if (step.hang) return new Promise((_, reject) => {
      init.signal.addEventListener('abort', () => reject(Object.assign(new Error('aborted'), { name: 'AbortError' })));
    });
    if (step.throw) throw step.throw;
    return {
      ok: step.status >= 200 && step.status < 300,
      status: step.status,
      headers: { get: (name) => (step.headers || {})[name.toLowerCase()] ?? null },
      text: async () => step.body ?? '',
    };
  };
  return { fetchImpl, calls };
}
const noSleep = async () => {};
const consent = { consent: true, sleep: noSleep };

// ---------------------------------------------------------- consent gate
{
  const { fetchImpl, calls } = stubFetch([{ status: 200, body: 'anything' }]);
  const r = await improveSummary('Accountant with 5 years of experience in Excel reporting.', { fetchImpl, sleep: noSleep });
  eq(r.ok, false, 'no consent, no improvement');
  eq(r.reason, 'consent-required', 'reason names the missing consent');
  eq(calls.length, 0, 'fetch is never called without consent');
  const b = await improveBullets(['Did reports'], { fetchImpl, sleep: noSleep });
  eq(b.reason, 'consent-required', 'bullets are gated too');
  eq(calls.length, 0, 'still no fetch');
  ok(AI_DISCLOSURE.ar.includes('Pollinations') && AI_DISCLOSURE.en.includes('Pollinations'),
    'disclosure copy names the provider in both languages');
}

// ---------------------------------------------------------- happy path
{
  const original = 'Accountant with 5 years experience using Excel and SAP, prepared monthly reports for management.';
  const rewritten = 'Accountant with 5 years of experience in Excel and SAP, preparing monthly management reports.';
  const { fetchImpl, calls } = stubFetch([{ status: 200, body: rewritten }]);
  const r = await improveSummary(original, { ...consent, fetchImpl });
  eq(r.ok, true, 'faithful rewrite accepted');
  eq(r.text, rewritten, 'rewritten text returned');
  eq(r.changed, true, 'changed flag set');
  eq(calls.length, 1, 'exactly one request per action');
  eq(calls[0].url, AI_ENDPOINT, 'request goes to the Pollinations text endpoint');
  const sent = JSON.parse(calls[0].init.body);
  ok(sent.messages[1].content.includes(original), 'only the given text is sent');
  ok(!/authorization/i.test(JSON.stringify(calls[0].init.headers)), 'no API key is sent');
}

// ---------------------------------------------------------- guard: facts
const guardCases = [
  // [original, candidate, shouldPass, why]
  ['Grew sales by 20% in 2023 across the Cairo branch network.',
   'Grew sales by 35% in 2023 across the Cairo branch network.', false, 'invented percentage'],
  ['Grew sales by 20% in 2023 across the Cairo branch network.',
   'Grew sales across the Cairo branch network.', false, 'dropped number and year'],
  ['Worked at Nile Foods from January 2020 to March 2022 in accounting.',
   'Worked at Nile Foods from January 2020 to June 2022 in accounting.', false, 'changed month'],
  ['Worked in accounting from January 2020 to present, preparing monthly reports.',
   'Worked in accounting from January 2020, preparing monthly reports.', false, 'dropped present marker'],
  ['Accountant preparing monthly reports and reconciling bank accounts daily.',
   'Accountant at Google preparing monthly reports and reconciling bank accounts.', false, 'invented employer'],
  ['Accountant at Nile Foods preparing monthly reports and bank reconciliations.',
   'Accountant preparing monthly reports and bank reconciliations daily.', false, 'dropped employer'],
  ['خبرة خمس سنوات في المحاسبة وإعداد التقارير الشهرية باستخدام إكسل.',
   'خبرة سبع سنوات في المحاسبة وإعداد التقارير الشهرية باستخدام إكسل.', false, 'invented spelled-out Arabic number'],
  ['محاسب خبرة ٥ سنوات في إعداد التقارير الشهرية ومراجعة الحسابات البنكية.',
   'محاسب بخبرة 5 سنوات في إعداد التقارير الشهرية ومراجعة الحسابات البنكية.', true, 'Arabic-Indic digits equal Latin digits'],
  ['Managed a budget of 1,000,000 pounds for office supplies and vendor contracts.',
   'Managed a budget of 1000000 pounds for office supplies and vendor contracts.', true, 'thousand separators are formatting'],
  ['Reduced reporting time by 50% through Excel automation of monthly closing.',
   'Reduced reporting time by 50 percent through Excel automation of monthly closing.', true, '% equals percent'],
  ['Accountant with experience in monthly reporting and bank reconciliation work.',
   'Here is the rewritten text: Accountant with experience in monthly reporting.', false, 'meta preamble'],
  ['Accountant with experience in monthly reporting and bank reconciliation work.',
   'Accountant with [X] years of experience in monthly reporting and reconciliation.', false, 'placeholder'],
  ['محاسب لديه خبرة في إعداد التقارير الشهرية ومراجعة الحسابات البنكية يوميا.',
   'Accountant with experience in monthly reporting and daily bank reconciliation.', false, 'silent translation'],
  ['Accountant preparing monthly reports and reconciling bank accounts for the branch.',
   'Chef cooking meals in a busy restaurant kitchen for many happy customers daily.', false, 'different text entirely'],
  ['محاسب يعد التقارير الشهرية ويراجع الحسابات البنكية وقيود اليومية بانتظام.',
   'محاسب في شركة النيل يعد التقارير الشهرية ويراجع الحسابات البنكية وقيود اليومية.', false, 'invented Arabic employer, unquoted'],
  ['Accountant preparing monthly reports and reconciling bank accounts for the branch.',
   'Senior accountant preparing monthly reports and reconciling bank accounts for the branch.', false, 'invented seniority'],
  ['Accountant preparing monthly reports and reconciling bank accounts for the branch.',
   'Accountant preparing monthly reports in python and reconciling bank accounts.', false, 'invented lowercase skill'],
  ['محاسب يعد التقارير الشهرية ويراجع الحسابات البنكية وقيود اليومية بانتظام.',
   'محاسب يجيد الفرنسية ويعد التقارير الشهرية ويراجع الحسابات البنكية وقيود اليومية.', false, 'invented language'],
  ['Contact sara@example.com for monthly reporting and bank reconciliation services.',
   'Contact sara@other.com for monthly reporting and bank reconciliation services.', false, 'changed email'],
];
for (const [original, candidate, shouldPass, why] of guardCases) {
  const g = guardRewrite(original, candidate, 'summary');
  eq(g.ok, shouldPass, `guard: ${why}${g.ok === shouldPass ? '' : ` (reasons: ${g.reasons.join(', ')})`}`);
}

// Guard rejection through the full path returns the original untouched.
{
  const original = 'Grew sales by 20% in 2023 across the Cairo branch network.';
  const { fetchImpl } = stubFetch([{ status: 200, body: 'Grew sales by 90% in 2023 across the Cairo branch network.' }]);
  const r = await improveSummary(original, { ...consent, fetchImpl });
  eq(r.ok, false, 'invented figure rejected end-to-end');
  eq(r.reason, 'guard-rejected', 'reason is the guard');
  eq(r.text, original, 'original returned unchanged');
  ok(r.guardReasons.includes('numbers-changed'), 'guard reason names the changed fact');
}

// ---------------------------------------------------------- bullets
{
  const bullets = [
    'Responsible for monthly reports using Excel for the branch',
    'Handled cash collections from 12 clients every week',
  ];
  const good = JSON.stringify([
    'Prepared monthly branch reports using Excel',
    'Collected cash from 12 clients every week',
  ]);
  const { fetchImpl, calls } = stubFetch([{ status: 200, body: good }]);
  const r = await improveBullets(bullets, { ...consent, fetchImpl });
  eq(r.ok, true, 'bullets improved');
  eq(calls.length, 1, 'all bullets travel in one request (rate-limit friendly)');
  eq(r.bullets[1], 'Collected cash from 12 clients every week', 'number kept');

  // One bullet invents a fact: it alone falls back, its neighbour stands.
  const mixed = JSON.stringify([
    'Prepared monthly branch reports using Excel',
    'Collected cash from 40 clients every week',
  ]);
  const stub2 = stubFetch([{ status: 200, body: mixed }]);
  const r2 = await improveBullets(bullets, { ...consent, fetchImpl: stub2.fetchImpl });
  eq(r2.bullets[0], 'Prepared monthly branch reports using Excel', 'faithful bullet kept');
  eq(r2.bullets[1], bullets[1], 'fact-changing bullet falls back to original');
  eq(r2.results[1].ok, false, 'per-bullet result reports the fallback');

  // Wrong count or non-JSON: everything falls back, nothing is guessed.
  for (const body of [JSON.stringify(['only one']), 'not json at all']) {
    const stub3 = stubFetch([{ status: 200, body }]);
    const r3 = await improveBullets(bullets, { ...consent, fetchImpl: stub3.fetchImpl });
    eq(r3.ok, false, 'bad bullet response rejected');
    assert.deepEqual(r3.bullets, bullets, 'originals returned'); checks += 1;
  }
}

// ---------------------------------------------------------- import repair
{
  const damaged = 'محاسب  لديه خبرة 5 سنوات في إعداد التقارير\nالشهرية ومراجعة الحسابات البنكية';
  const repaired = 'محاسب لديه خبرة 5 سنوات في إعداد التقارير الشهرية ومراجعة الحسابات البنكية';
  const { fetchImpl } = stubFetch([{ status: 200, body: repaired }]);
  const r = await repairImportedText(damaged, { ...consent, fetchImpl });
  eq(r.ok, true, 'extraction repair accepted');
  eq(r.text, repaired, 'repaired text returned');

  // Repair must not quietly become a rewrite that drops content.
  const shrunk = 'محاسب خبرة 5 سنوات';
  const stub2 = stubFetch([{ status: 200, body: shrunk }]);
  const r2 = await repairImportedText(damaged, { ...consent, fetchImpl: stub2.fetchImpl });
  eq(r2.ok, false, 'content-dropping repair rejected');
  eq(r2.text, damaged, 'original imported text returned');
}

// ---------------------------------------------------------- transport
{
  const original = 'Accountant with 5 years experience using Excel and SAP for monthly reporting.';
  const rewritten = 'Accountant with 5 years of experience using Excel and SAP for monthly reporting.';

  // Transient 500, then success: one retry.
  let stub = stubFetch([{ status: 500, body: 'err' }, { status: 200, body: rewritten }]);
  let r = await improveSummary(original, { ...consent, fetchImpl: stub.fetchImpl });
  eq(r.ok, true, 'retry after 500 succeeds');
  eq(r.attempts, 2, 'two attempts made');

  // Persistent failure: original back, bounded attempts.
  stub = stubFetch([{ throw: new Error('offline') }]);
  r = await improveSummary(original, { ...consent, fetchImpl: stub.fetchImpl });
  eq(r.ok, false, 'network failure reported, not thrown');
  eq(r.text, original, 'original returned on network failure');
  eq(stub.calls.length, 2, 'retries are bounded (1 + 1 retry)');

  // Rate limit: reported at once, never retried into.
  stub = stubFetch([{ status: 429, body: 'slow down', headers: { 'retry-after': '45' } }]);
  r = await improveSummary(original, { ...consent, fetchImpl: stub.fetchImpl });
  eq(r.reason, 'rate-limited', '429 reported as rate-limited');
  eq(r.retryAfterSeconds, 45, 'Retry-After surfaced');
  eq(stub.calls.length, 1, 'rate limit is not retried');

  // Timeout: a hanging request is aborted and the original returns.
  stub = stubFetch([{ hang: true }]);
  r = await improveSummary(original, { ...consent, fetchImpl: stub.fetchImpl, timeoutMs: 20, retries: 0 });
  eq(r.reason, 'timeout', 'hanging request times out');
  eq(r.text, original, 'original returned on timeout');

  // Empty and oversized input never reach the network.
  stub = stubFetch([{ status: 200, body: rewritten }]);
  r = await improveSummary('   ', { ...consent, fetchImpl: stub.fetchImpl });
  eq(r.reason, 'empty', 'empty input short-circuits');
  r = await improveSummary('x'.repeat(7000), { ...consent, fetchImpl: stub.fetchImpl });
  eq(r.reason, 'too-long', 'oversized input short-circuits');
  eq(stub.calls.length, 0, 'no request for empty/oversized input');
}

// ---------------------------------------------------------- static shape
{
  const src = readFileSync(new URL('../src/ai.js', import.meta.url), 'utf8');
  ok(src.includes("https://text.pollinations.ai/"), 'free Pollinations endpoint, no key');
  ok(!/api[_-]?key|authorization|bearer/i.test(src.replace(/no api key/gi, '')), 'no credential anywhere in the module');
  eq((src.match(/fetchImpl\(/g) || []).length, 1, 'exactly one network call site, inside the consent-gated path');
}

console.log(`ai-check: ${checks} checks passed (guard, consent gate, bullets, import repair, transport; no network)`);
