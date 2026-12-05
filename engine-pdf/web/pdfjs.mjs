import fs from 'node:fs';
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
for (const id of ['01-ar-experienced','02-en-experienced']) {
  const doc = await pdfjs.getDocument({ data: new Uint8Array(fs.readFileSync(`out/${id}.pdf`)), useSystemFonts: true }).promise;
  const page = await doc.getPage(1);
  const tc = await page.getTextContent();
  console.log('==', id, 'items', tc.items.length);
  console.log(tc.items.slice(0,8).map(i=>i.str).join('|'));
}
