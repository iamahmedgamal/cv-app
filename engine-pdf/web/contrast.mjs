// Contrast gate: accent vs paper (#FFFFFF) and white text on an accent fill, WCAG 2.1.
import fs from 'node:fs';
const lum = hex => { const c = [1,3,5].map(i => parseInt(hex.slice(i, i+2), 16) / 255).map(v => v <= 0.03928 ? v/12.92 : Math.pow((v+0.055)/1.055, 2.4)); return 0.2126*c[0] + 0.7152*c[1] + 0.0722*c[2]; };
const cr = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
const T = JSON.parse(fs.readFileSync('/downloads/cvapp/contracts/tokens.json', 'utf8')).templates.items;
const PAPER = '#FFFFFF', TEXT = 7, GRAPHIC = 3;
let bad = 0;
for (const [id, v] of Object.entries(T)) {
  const acc = v.colour || '#141414'; const vsPaper = cr(acc, PAPER), vsWhite = cr(PAPER, acc);
  const needText = v.family === 'colour' || v.colour ? (['boldheaders-1','magazine-1','cards-1','marker-1','framed-1'].includes(id) ? TEXT : GRAPHIC) : GRAPHIC;
  const ok = vsPaper >= GRAPHIC && (needText === GRAPHIC || vsWhite >= TEXT);
  if (!ok) bad++;
  console.log((ok ? 'ok  ' : 'FAIL'), id.padEnd(14), acc, 'accent/paper', vsPaper.toFixed(2) + ':1', 'white/accent', vsWhite.toFixed(2) + ':1', 'need', needText === TEXT ? '7:1 text' : '3:1 graphic');
}
console.log(bad ? bad + ' contrast failures' : 'CONTRAST OK (every accent carries its use)');
process.exit(bad ? 1 : 0);
