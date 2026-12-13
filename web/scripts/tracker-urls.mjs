// What the tracker reads from a job link, printed as a table so the claim survives the machine it was made on.
//
//   node scripts/tracker-urls.mjs
//
// Every row is a real board's URL shape. `role` and `company` are what the row will show, and the third column is the
// row's own state, computed the way the tracker computes it: `check` means the role was read from the link and the row
// marks it as one to check, `asks` means the link carried no role and the row asks for one instead of pretending,
// `plain` means a role that did not come from a slug. A link that carries only a company asks for the role; it is not
// counted as a link that told us the job.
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

let withRole = 0; let withAny = 0; let total = 0;
for (const u of urls) {
  const r = readJobUrl(u);
  total++;
  if (r && r.role) withRole++;
  if (r && (r.role || r.company)) withAny++;
  // the tracker's own rule, line for line: needs = !role, check = !needs && guessed && !checked
  const state = !r || !r.role ? 'asks ' : r.guessed ? 'check' : 'plain';
  console.log(
    `${(r.role || '-').padEnd(26)} | ${(r.company || '-').padEnd(16)} | ${state} | ${u}`,
  );
}
console.log(`\n${withRole}/${total} links named the role; ${withAny}/${total} named the role or the company; the rest ask for it.`);
