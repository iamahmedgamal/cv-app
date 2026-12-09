// Finds what is cut or spilling at phone width: any element whose content is wider than its own box, and any element
// that reaches past the viewport. "Nothing cut" is a claim that has to be measured, not eyeballed.
//   node scripts/overflow.mjs <url> <ar|en>
import puppeteer from 'puppeteer-core';
const url = process.argv[2] || 'http://localhost:4173/';
const lang = process.argv[3] || 'ar';
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--disable-dev-shm-usage'] });
const p = await b.newPage();
await p.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
await p.goto(url, { waitUntil: 'domcontentloaded' });
await p.evaluate(l => { localStorage.clear(); localStorage.setItem('cv-studio.ui', l); }, lang);
await p.reload({ waitUntil: 'domcontentloaded' });
await p.waitForFunction(() => document.querySelectorAll('#pages canvas').length > 0, { timeout: 90000 });
await new Promise(r => setTimeout(r, 900));
const out = await p.evaluate(() => {
  const clipped = [], past = [], dots = [];
  const vw = document.documentElement.clientWidth;
  for (const el of document.querySelectorAll('#app *')) {
    const cs = getComputedStyle(el);
    if (cs.overflow === 'hidden' || cs.textOverflow === 'ellipsis') {
      if (el.scrollWidth - el.clientWidth > 1 && el.clientWidth > 0) {
        clipped.push({ sel: el.tagName.toLowerCase() + (el.className ? '.' + String(el.className).split(' ')[0] : ''), text: (el.textContent || '').trim().slice(0, 40), by: el.scrollWidth - el.clientWidth });
      }
    }
    const r = el.getBoundingClientRect();
    if (r.width && (r.right > vw + 1 || r.left < -1)) past.push({ sel: el.tagName.toLowerCase() + (el.className ? '.' + String(el.className).split(' ')[0] : ''), text: (el.textContent || '').trim().slice(0, 30), left: Math.round(r.left), right: Math.round(r.right) });
  }
  document.querySelectorAll('#editor .tpl').forEach((tpl, i) => {
    const dot = tpl.querySelector('.dot'); if (!dot) return;
    const tr = tpl.getBoundingClientRect(), dr = dot.getBoundingClientRect();
    const fromStart = Math.round(tr.right - dr.right); // RTL start is the right edge
    dots.push({ i, name: tpl.querySelector('.tpl-name').textContent, gapFromRightEdge: fromStart, gapFromLeftEdge: Math.round(dr.left - tr.left) });
  });
  return { vw, docScrollWidth: document.documentElement.scrollWidth, clipped, past, dots: dots.slice(0, 4).concat(dots.slice(-2)) };
});
console.log(JSON.stringify(out, null, 1));
await p.screenshot({ path: `/downloads/cv-after/${lang}-viewport-top.png` });
await b.close();
