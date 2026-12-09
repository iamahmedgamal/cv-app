// Walks the editor and presses every control it finds, in an order that keeps the DOM stable while it measures.
// A control "responds" when pressing it changes the document, the preview state, or the DOM signature. A control that
// leaves all three untouched is a dead control, and an app with one of those is not shippable.
//
//   node scripts/audit.mjs <url> [uiLang]
import puppeteer from 'puppeteer-core';

const url = process.argv[2] || 'http://localhost:4173/';
const lang = process.argv[3] || 'ar';

const browser = await puppeteer.launch({
  executablePath: '/usr/bin/google-chrome',
  headless: 'new',
  args: ['--no-sandbox', '--disable-dev-shm-usage'],
});
const page = await browser.newPage();
await page.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
await page.setUserAgent('Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Mobile Safari/537.36');
const errors = [];
page.on('console', m => { if (m.type() === 'error') errors.push(m.text().slice(0, 160)); });
page.on('pageerror', e => errors.push('pageerror: ' + e.message.slice(0, 160)));
page.on('dialog', d => d.dismiss().catch(() => {}));
await page.goto(url, { waitUntil: 'domcontentloaded' });
await page.evaluate(l => { localStorage.clear(); localStorage.setItem('cv-studio.ui', l); }, lang);
await page.reload({ waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => document.querySelectorAll('#pages canvas').length > 0, { timeout: 90000 });
await new Promise(r => setTimeout(r, 1500));

const sig = () => page.evaluate(() => {
  const ed = document.getElementById('editor');
  const parts = [ed.innerHTML];
  for (const el of ed.querySelectorAll('input,select,textarea')) {
    parts.push(el.type === 'checkbox' ? (el.checked ? '1' : '0') : String(el.value || ''));
  }
  const s = parts.join('\u0001');
  let hsh = 0;
  for (let i = 0; i < s.length; i++) hsh = (hsh * 31 + s.charCodeAt(i)) | 0;
  const status = document.getElementById('status');
  return { hash: hsh, status: status ? status.textContent : '', canvases: document.querySelectorAll('#pages canvas').length };
});

const results = [];
async function press(kind, label, act) {
  const before = await sig();
  const hit = await page.evaluate(act).catch(e => 'error: ' + e.message.slice(0, 80));
  await new Promise(r => setTimeout(r, 160));
  const after = await sig();
  results.push({ kind, label, hit, changed: before.hash !== after.hash || before.status !== after.status || before.canvases !== after.canvases });
}

const counts = await page.evaluate(() => ({
  tpl: document.querySelectorAll('#editor .tpl').length,
  box: document.querySelectorAll('#editor input[type=checkbox]').length,
  sel: document.querySelectorAll('#editor select').length,
  sections: document.querySelectorAll('#editor > section.card').length,
  addable: [...document.querySelectorAll('#editor > section.card')].filter(s => s.querySelector(':scope > .add')).length,
  removable: [...document.querySelectorAll('#editor > section.card')].filter(s => s.querySelector('.entry')).length,
}));

// templates first: pressing them never moves anything else
for (let i = 0; i < counts.tpl; i++) {
  const label = await page.evaluate(i => document.querySelectorAll('#editor .tpl')[i].getAttribute('title'), i);
  await press('template', label, `(() => { const e = document.querySelectorAll('#editor .tpl')[${i}]; if (!e) return false; e.scrollIntoView({block:'center'}); e.click(); return true; })()`);
}
for (let i = 0; i < counts.box; i++) {
  const label = await page.evaluate(i => document.querySelectorAll('#editor input[type=checkbox]')[i].parentElement.textContent.trim().slice(0, 40), i);
  await press('toggle', label, `(() => { const e = document.querySelectorAll('#editor input[type=checkbox]')[${i}]; if (!e) return false; e.scrollIntoView({block:'center'}); e.click(); return true; })()`);
}
for (let i = 0; i < counts.sel; i++) {
  const label = await page.evaluate(i => document.querySelectorAll('#editor select')[i].parentElement.querySelector('.field-label')?.textContent || 'select ' + i, i);
  await press('select', label, `(() => {
    const s = document.querySelectorAll('#editor select')[${i}];
    if (!s) return false;
    s.scrollIntoView({block:'center'});
    const at = s.selectedIndex;
    s.selectedIndex = at + 1 < s.options.length ? at + 1 : 0;
    s.dispatchEvent(new Event('change', { bubbles: true }));
    return true;
  })()`);
}
for (let s = 0; s < counts.sections; s++) {
  const has = await page.evaluate(s => !!document.querySelectorAll('#editor > section.card')[s].querySelector(':scope > .add'), s);
  if (!has) continue;
  const label = await page.evaluate(s => document.querySelectorAll('#editor > section.card')[s].querySelector('h2').textContent + ' +', s);
  await press('add', label, `(() => { const e = document.querySelectorAll('#editor > section.card')[${s}].querySelector(':scope > .add'); e.scrollIntoView({block:'center'}); e.click(); return true; })()`);
}
for (let s = 0; s < counts.sections; s++) {
  const has = await page.evaluate(s => !!document.querySelectorAll('#editor > section.card')[s].querySelector('.entry'), s);
  if (!has) continue;
  const label = await page.evaluate(s => document.querySelectorAll('#editor > section.card')[s].querySelector('h2').textContent + ' remove', s);
  await press('remove', label, `(() => { const e = document.querySelectorAll('#editor > section.card')[${s}].querySelector('.entry .entry-head .ghost'); e.scrollIntoView({block:'center'}); e.click(); return true; })()`);
}

// a control with no text and no accessible name is invisible to a screen reader
const unnamed = await page.evaluate(() => [...document.querySelectorAll('#app button, #app input, #app select')]
  .filter(el => !(el.textContent || '').trim() && !el.getAttribute('aria-label') && !el.getAttribute('title') && el.type !== 'text' && el.type !== 'email' && el.type !== 'tel' && el.type !== 'date' && el.type !== 'month' && el.type !== 'range' && el.type !== 'file')
  .map(el => el.tagName.toLowerCase() + (el.className ? '.' + String(el.className).split(' ')[0] : '')));

await browser.close();
const dead = results.filter(r => r.pressed !== false && r.hit === true && !r.changed);
console.log(JSON.stringify({ lang, counts, total: results.length, dead, unnamed, errors: [...new Set(errors)] }, null, 1));
