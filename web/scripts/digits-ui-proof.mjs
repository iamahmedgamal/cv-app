// Drives the running app to prove the digit rule where a person meets it: the settings picker and the exported PDF.
//   node scripts/digits-ui-proof.mjs <url> <file> <outPrefix>
import fs from 'node:fs';
import puppeteer from 'puppeteer-core';

const [url, file, outPrefix] = process.argv.slice(2);
if (!url || !file || !outPrefix) { console.error('usage: node scripts/digits-ui-proof.mjs <url> <file> <outPrefix>'); process.exit(2); }
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--disable-dev-shm-usage'] });
const p = await b.newPage();
await p.setViewport({ width: 1440, height: 1100 });
const errs = []; p.on('pageerror', e => errs.push(e.message));
const sleep = ms => new Promise(r => setTimeout(r, ms));
await p.goto(url, { waitUntil: 'networkidle2' });
await sleep(1200);

// import a real Arabic CV so the document has content and pages
await p.evaluate(() => { const b = [...document.querySelectorAll('button')].find(x => /استيراد|Import/.test(x.textContent)); if (b) b.click(); });
await p.waitForSelector('#import-file', { timeout: 30000 });
await (await p.$('#import-file')).uploadFile(file);
await p.waitForSelector('#import-apply:not([disabled])', { timeout: 120000 });
await p.click('#import-apply');
await sleep(2500);

// the settings panel, the way a person opens it
const opened = await p.evaluate(() => {
  const btn = [...document.querySelectorAll('button,a,[role=tab]')].find(x => /^(الإعدادات|Settings|إعدادات)$/.test((x.textContent || '').trim()));
  if (btn) { btn.click(); return (btn.textContent || '').trim(); }
  return null;
});
await sleep(1200);

const before = await p.evaluate(() => {
  const sel = [...document.querySelectorAll('select')].find(s => [...s.options].some(o => o.value === 'arabic-indic'));
  if (!sel) return null;
  const label = sel.closest('label') || sel.parentElement;
  return { value: sel.value, label: (label ? label.innerText : '').replace(/\s+/g, ' ').trim() };
});
// the control itself, at full size, so the screenshot shows the value a person reads
async function shotPicker(tag) {
  const box = await p.evaluate(() => {
    const sel = [...document.querySelectorAll('select')].find(s => [...s.options].some(o => o.value === 'arabic-indic'));
    if (!sel) return null;
    const el = sel.closest('label') || sel;
    const r = el.getBoundingClientRect();
    return { x: Math.max(0, r.x - 12), y: Math.max(0, r.y - 12), width: r.width + 24, height: r.height + 24 };
  });
  if (box) await p.screenshot({ path: `${outPrefix}-picker-${tag}.png`, clip: box });
  return box;
}
const pickerBoxBefore = await shotPicker('before');
await p.screenshot({ path: `${outPrefix}-settings-before.png`, fullPage: true });

async function exportPdf(tag) {
  await p.evaluate(() => { window.__pdfs = []; const o = URL.createObjectURL.bind(URL);
    URL.createObjectURL = (x) => { if (x && x.type === 'application/pdf') window.__pdfs.push(x); return o(x); }; });
  await p.click('#download');
  await p.waitForFunction(() => (window.__pdfs || []).length > 0, { timeout: 120000 });
  const b64 = await p.evaluate(async () => { const bl = window.__pdfs[0]; const u = new Uint8Array(await bl.arrayBuffer());
    let s = ''; const CH = 0x8000; for (let i = 0; i < u.length; i += CH) s += String.fromCharCode.apply(null, u.subarray(i, i + CH)); return btoa(s); });
  const out = `${outPrefix}-${tag}.pdf`;
  fs.writeFileSync(out, Buffer.from(b64, 'base64'));
  return out;
}
const pdfDefault = await exportPdf('default');

// now the person changes the picker to latin, through the control itself
const after = await p.evaluate(() => {
  const sel = [...document.querySelectorAll('select')].find(s => [...s.options].some(o => o.value === 'arabic-indic'));
  if (!sel) return null;
  const setter = Object.getOwnPropertyDescriptor(window.HTMLSelectElement.prototype, 'value').set;
  setter.call(sel, 'latin');
  sel.dispatchEvent(new Event('change', { bubbles: true }));
  return sel.value;
});
await sleep(2000);
const stored = await p.evaluate(() => {
  const d = JSON.parse(localStorage.getItem('cv-studio.document.v1') || '{}');
  const cv = (d.cvs || []).find(c => c.id === d.activeCvId) || (d.cvs || [])[0] || {};
  return { digits: cv.style && cv.style.digits, chosen: cv.style && cv.style.digitsChosen };
});
const pickerBoxAfter = await shotPicker('after');
await p.screenshot({ path: `${outPrefix}-settings-after.png`, fullPage: true });
const pdfChosen = await exportPdf('chosen');

console.log(JSON.stringify({ pickerBoxBefore, pickerBoxAfter, openedSettings: opened, before, after, stored, pdfDefault, pdfChosen, pageErrors: errs }, null, 2));
await b.close();
