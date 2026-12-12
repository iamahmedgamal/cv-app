// Prints the document the editor holds after an import, so a claim about what was stored can be checked against the
// page instead of guessed from the picture.
import puppeteer from 'puppeteer-core';
const [url, pdf] = process.argv.slice(2);
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--disable-dev-shm-usage'] });
const p = await b.newPage();
await p.goto(url, { waitUntil: 'domcontentloaded' });
await p.evaluate(() => localStorage.clear());
await p.reload({ waitUntil: 'domcontentloaded' });
await p.waitForSelector('#import');
await p.click('#import');
await p.waitForSelector('#import-modal');
await (await p.$('#import-file')).uploadFile(pdf);
await p.waitForSelector('#import-apply:not([disabled])', { timeout: 60000 });
await p.click('#import-apply');
await new Promise(r => setTimeout(r, 1500));
const doc = await p.evaluate(() => JSON.parse(localStorage.getItem('cv-studio.document.v1')));
import fs from 'node:fs';
fs.writeFileSync(process.argv[4] || '/tmp/doc-imported.json', JSON.stringify(doc, null, 1));
console.log(JSON.stringify(doc.profile.experience.map(e => e.bullets.map(x => x.text)), null, 1));
console.log('headline', JSON.stringify(doc.profile.personal.headline));
await b.close();
