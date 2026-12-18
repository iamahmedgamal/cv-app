// Two windows, one account: a CV made in one has to appear in the other without a reload, and an edit has to travel
// back. This is the proof the sync is real, not just that a button exists.
//
//   node scripts/sync-proof.mjs <url> <profileDir> [tag]
//
// The profile directory keeps the signed-in session between runs. With no session it stops and says so: signing in is
// a person's act (their Google account), never something this script does on its own.
import fs from 'node:fs';
import puppeteer from 'puppeteer-core';

const [url, profileDir, tag = 'run'] = process.argv.slice(2);
if (!url || !profileDir) { console.error('usage: node scripts/sync-proof.mjs <url> <profileDir> [tag]'); process.exit(2); }
fs.mkdirSync(profileDir, { recursive: true });
const out = (n) => `/tmp/sync-proof-${tag}-${n}.png`;

const b = await puppeteer.launch({
  executablePath: '/usr/bin/google-chrome', headless: 'new', userDataDir: profileDir,
  args: ['--no-sandbox', '--disable-dev-shm-usage'],
});
const open = async () => {
  const p = await b.newPage();
  await p.setViewport({ width: 1280, height: 900 });
  await p.goto(url, { waitUntil: 'networkidle2' });
  await p.waitForSelector('#pages canvas, #import', { timeout: 60000 }).catch(() => {});
  return p;
};
const syncLabel = (p) => p.evaluate(() => (document.getElementById('sync') || {}).textContent || '');
const signedIn = (p) => p.evaluate(() => {
  const b = document.getElementById('account');
  return Boolean(b) && /خروج|Sign out/i.test(b.textContent || '');
});

const A = await open();
await new Promise(r => setTimeout(r, 2500));
if (!(await signedIn(A))) {
  console.error('NOT SIGNED IN: no session in ' + profileDir + '. Sign in with the account in this profile, then run again.');
  await A.screenshot({ path: out('not-signed-in') });
  await b.close();
  process.exit(3);
}
const B = await open();
await new Promise(r => setTimeout(r, 2500));

// a CV with a name nothing else would produce, made in window A
const name = 'Sync proof ' + new Date().toISOString().replace(/[:.]/g, '-');
const made = await A.evaluate((name) => {
  const btn = [...document.querySelectorAll('button')].find(x => /Copy for a job|نسخة لوظيفة/.test(x.textContent || ''));
  if (btn) btn.click();
  const input = document.querySelector('input.field-input');
  if (input) {
    const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
    setter.call(input, name);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  }
  return Boolean(btn);
}, name);
await new Promise(r => setTimeout(r, 1500));
const labelA = await syncLabel(A);
await A.screenshot({ path: out('A-after-create') });

// window B was opened before the CV existed: it must show it without a reload
let seenInB = false;
for (let i = 0; i < 30; i++) {
  seenInB = await B.evaluate((n) => document.body.innerText.includes(n), name);
  if (seenInB) break;
  await new Promise(r => setTimeout(r, 1000));
}
const labelB = await syncLabel(B);
await B.screenshot({ path: out('B-after-create') });

// and the other direction: B renames it, A has to receive the new name
const renamed = name + ' (edited in B)';
const edited = await B.evaluate((n) => {
  const input = document.querySelector('input.field-input');
  if (!input) return false;
  const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
  setter.call(input, n);
  input.dispatchEvent(new Event('input', { bubbles: true }));
  return true;
}, renamed);
let backInA = false;
for (let i = 0; i < 30 && edited; i++) {
  backInA = await A.evaluate((n) => document.body.innerText.includes(n), renamed);
  if (backInA) break;
  await new Promise(r => setTimeout(r, 1000));
}
await A.screenshot({ path: out('A-after-edit') });

console.log(JSON.stringify({
  createdInA: made, labelA, seenInB, labelB, editedInB: edited, editBackInA: backInA,
  screenshots: [out('A-after-create'), out('B-after-create'), out('A-after-edit')],
}, null, 2));
await b.close();
process.exit(seenInB && backInA ? 0 : 1);
