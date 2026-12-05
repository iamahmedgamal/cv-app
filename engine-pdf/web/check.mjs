import fs from 'node:fs'; import { execFileSync } from 'node:child_process';
const dir = process.argv[2] || 'out'; const exp = '/downloads/cvapp/contracts/corpus/expected/';
const norm = s => s.normalize('NFC').replace(/[\u200E\u200F\u202A-\u202E\u2066-\u2069\s]/g, '');
const rev = s => [...s].reverse().join('');
let allPass = true;
for (const f of fs.readdirSync(dir).filter(x => x.endsWith('.pdf')).sort()) {
  const id = f.replace('.pdf', '');
  const lines = JSON.parse(fs.readFileSync(exp + id + '.lines.json', 'utf8')).lines;
  const res = {};
  for (const mode of ['-raw', '-layout']) {
    const t = norm(execFileSync('pdftotext', [mode, dir + '/' + f, '-'], { encoding: 'utf8' }));
    let pos = 0, found = 0, miss = [], visual = 0;
    for (const l of lines) {
      const n = norm(l); let i = t.indexOf(n, pos);
      if (i >= 0) { pos = i + n.length; found++; continue; }
      // is the line there at all, in any order? or reversed?
      if (t.includes(rev(n))) visual++; miss.push(l.slice(0, 40));
    }
    res[mode] = { found, total: lines.length, visualOrder: visual, miss: miss.slice(0, 3) };
  }
  const info = execFileSync('pdfinfo', [dir + '/' + f], { encoding: 'utf8' });
  const pages = /Pages:\s+(\d+)/.exec(info)[1];
  const fonts = execFileSync('pdffonts', [dir + '/' + f], { encoding: 'utf8' }).split('\n').slice(2).filter(Boolean);
  const emb = fonts.every(l => /\byes\s+yes\b|\byes\s+no\b/.test(l.slice(-40)) || / yes /.test(l));
  const t3 = fonts.some(l => /Type 3/.test(l));
  console.log(id, 'pages', pages, 'fonts', fonts.length, 'type3', t3, '| raw', res['-raw'].found + '/' + res['-raw'].total, 'visual-order-lines', res['-raw'].visualOrder, '| layout', res['-layout'].found + '/' + res['-layout'].total, res['-raw'].miss.length ? 'MISS ' + JSON.stringify(res['-raw'].miss) : '');
  if (res['-raw'].found !== res['-raw'].total) allPass = false;
}
console.log(allPass ? 'ALL LOGICAL' : 'SOME CASES NOT LOGICAL (raw)');
