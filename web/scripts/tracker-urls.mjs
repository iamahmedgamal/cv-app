// What the tracker reads from a job link, printed as a table so the claim survives the machine it was made on.
//
//   node scripts/tracker-urls.mjs
//
// Every row is a real board's URL shape. `role` and `company` are what the row will show; `guessed` means it was read
// from a slug and the row marks it as one to check; an empty field with needs=true is a link that genuinely carries
// nothing, and the row asks for it instead of pretending.
import { readJobUrl } from '../src/tracker.js';

const urls = [
  'https://boards.greenhouse.io/acme/jobs/4012345',
  'https://job-boards.greenhouse.io/acme/jobs/4012345?gh_jid=4012345',
  'https://jobs.lever.co/niletech/9f2c1a3b-77aa-4c1d-9a3e-1234567890ab',
  'https://www.linkedin.com/jobs/view/key-account-manager-at-acme-3812345678',
  'https://www.linkedin.com/jobs/view/3812345678',
  'https://acme.workable.com/j/ABC123DEF',
  'https://acme.recruitee.com/o/senior-account-manager',
  'https://jobs.smartrecruiters.com/Acme/744000012345-key-account-manager',
  'https://www.wuzzuf.net/jobs/p/9f2c1a3b-senior-account-manager-cairo-acme',
  'https://careers.somecompany.com/positions/head-of-sales',
];

let ok = 0; let total = 0;
for (const u of urls) {
  const r = readJobUrl(u);
  const needs = r && !r.role && !r.company;
  total++;
  if (r && (r.role || r.company)) ok++;
  console.log(
    `${(r.role || '-').padEnd(26)} | ${(r.company || '-').padEnd(16)} | ${r.guessed ? 'check' : 'plain'} | ${needs ? 'asks' : 'ok   '} | ${u}`,
  );
}
console.log(`\n${ok}/${total} links produced at least one value; the rest ask for it.`);
