// What a keyboard or screen-reader user meets first: a heading to land on, a conflict banner that announces itself, and
// no button without a name. Measured on the built page, not argued from the markup.
//
//   node scripts/a11y-check.mjs <url>
import puppeteer from 'puppeteer-core';

const url = process.argv[2];
if (!url) { console.error('usage: node scripts/a11y-check.mjs <url>'); process.exit(2); }

const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--disable-dev-shm-usage'] });
const page = await browser.newPage();
await page.setViewport({ width: 1440, height: 1000 });
await page.goto(url, { waitUntil: 'domcontentloaded' });
await page.waitForSelector('#pages canvas', { timeout: 60000 });

const facts = await page.evaluate(() => {
  const h1s = [...document.querySelectorAll('h1')].map(e => (e.textContent || '').trim());
  const banner = document.getElementById('sync-conflict');
  const nameless = [...document.querySelectorAll('button')].filter(b => {
    const text = (b.textContent || '').trim();
    return !text && !b.getAttribute('aria-label') && !b.getAttribute('title');
  }).length;
  return {
    h1s,
    banner: banner ? { role: banner.getAttribute('role'), live: banner.getAttribute('aria-live') } : null,
    nameless,
  };
});
await browser.close();

const fails = [];
if (facts.h1s.length !== 1) fails.push(`${facts.h1s.length} h1 heading(s): ${JSON.stringify(facts.h1s)}`);
if (!facts.banner) fails.push('no conflict banner in the page');
else {
  if (facts.banner.role !== 'status') fails.push(`conflict banner role is ${JSON.stringify(facts.banner.role)}`);
  if (facts.banner.live !== 'polite') fails.push(`conflict banner aria-live is ${JSON.stringify(facts.banner.live)}`);
}
if (facts.nameless) fails.push(`${facts.nameless} button(s) with no accessible name`);
if (fails.length) {
  console.error('FAILED');
  for (const f of fails) console.error('- ' + f);
  process.exit(1);
}
console.log(`ok: one h1 (${JSON.stringify(facts.h1s[0])}), the conflict banner is a polite live region, every button has a name`);
