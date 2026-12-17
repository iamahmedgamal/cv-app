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

// The tablist is the phone layout: the tabs are hidden on a wide screen, so this part runs at phone width.
await page.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
await new Promise(r => setTimeout(r, 400));
const tabsBefore = await page.evaluate(() => [...document.querySelectorAll('.tab')].map(b => ({ panel: b.dataset.panel, ti: b.getAttribute('tabindex'), sel: b.getAttribute('aria-selected') })));
await page.focus('.tab[data-panel="editor"]');
await page.keyboard.press('ArrowRight');
await new Promise(r => setTimeout(r, 250));
const tabsAfter = await page.evaluate(() => ({
  panel: document.querySelector('.layout').dataset.panel,
  tabs: [...document.querySelectorAll('.tab')].map(b => ({ panel: b.dataset.panel, ti: b.getAttribute('tabindex'), sel: b.getAttribute('aria-selected') })),
  focused: document.activeElement && document.activeElement.dataset ? document.activeElement.dataset.panel : '',
}));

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
if (tabsBefore.filter(t => t.ti === '0').length !== 1) fails.push(`the tablist has ${tabsBefore.filter(t => t.ti === '0').length} stops instead of one`);
if (tabsAfter.panel !== 'preview') fails.push(`ArrowRight did not move to the next tab (panel is ${JSON.stringify(tabsAfter.panel)})`);
if (tabsAfter.focused !== 'preview') fails.push(`focus did not follow the selection (focus is on ${JSON.stringify(tabsAfter.focused)})`);
if (tabsAfter.tabs.filter(t => t.ti === '0').length !== 1) fails.push('more than one tab is in the tab order after the arrow key');
if (fails.length) {
  console.error('FAILED');
  for (const f of fails) console.error('- ' + f);
  process.exit(1);
}
console.log(`ok: one h1 (${JSON.stringify(facts.h1s[0])}), the banner is a polite live region, every button has a name, and the tablist is one stop that the arrow keys walk`);
