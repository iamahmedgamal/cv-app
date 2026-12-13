// Prints the raw text items of the PDF row that contains a substring, so a wrong line can be diagnosed from the stream
// the extractor actually received rather than from its output. Rows are grouped the way pdftext.js groups them.
//   node scripts/pdf-line-dump.mjs <pdf> <substring>
import fs from 'node:fs';
const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
const [file, needle] = process.argv.slice(2);
const doc = await pdfjs.getDocument({ data: new Uint8Array(fs.readFileSync(file)), isEvalSupported: false, useSystemFonts: true }).promise;
for (let p = 1; p <= doc.numPages; p++) {
  const content = await (await doc.getPage(p)).getTextContent();
  const items = content.items.filter(i => typeof i.str === 'string' && i.str !== '');
  const rows = [];
  for (const it of items) {
    const y = it.transform[5];
    let row = rows.find(r => Math.abs(r.y - y) <= 2.5);
    if (!row) { row = { y, items: [] }; rows.push(row); }
    row.items.push({ str: it.str, x: it.transform[4], w: it.width || 0, dir: it.dir });
  }
  for (const row of rows) {
    const joined = row.items.slice().sort((a, b) => a.x - b.x).map(i => i.str).join('');
    if (!joined.includes(needle)) continue;
    console.log(`page ${p} row y=${row.y.toFixed(1)} visual-order: ${JSON.stringify(joined)}`);
    for (const it of row.items.slice().sort((a, b) => a.x - b.x)) {
      console.log(`  x=${it.x.toFixed(1).padStart(6)} w=${it.w.toFixed(1).padStart(5)} dir=${String(it.dir).padEnd(3)} ${JSON.stringify(it.str)}`);
    }
  }
}
