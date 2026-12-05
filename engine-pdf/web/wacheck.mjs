import fs from 'node:fs'; import { execFileSync } from 'node:child_process'; import { renderPdf } from './engine.mjs';
const BIDI=/[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g; let bad=0,n=0,lines=0;
const dirs=['/downloads/cvapp/contracts/corpus/expected/','/tmp/adv2/','/downloads/cvapp/contracts/parity-cases/expected/'];
function check(pdf,tag){
  const x=execFileSync('pdftotext',['-bbox-layout',pdf,'-'],{encoding:'utf8',maxBuffer:1e8});
  for (const m of x.matchAll(/<line [^>]*>([\s\S]*?)<\/line>/g)) {
    const ws=[...m[1].matchAll(/<word xMin="([\d.]+)"[^>]*>([^<]*)<\/word>/g)].map(a=>({x:+a[1],t:a[2].replace(BIDI,'').trim()})).filter(w=>w.t);
    if (ws.length<2) continue; lines++;
    const isAr=/[\u0600-\u06FF\u05D0-\u05EA]/.test(ws.map(w=>w.t).join(''));
    const lastVis = isAr ? ws.reduce((a,b)=>b.x<a.x?b:a) : ws.reduce((a,b)=>b.x>a.x?b:a);
    if (/^[\u0648\u05D5]$/.test(lastVis.t)) { bad++; console.log('BARE',tag,ws.map(w=>w.t).slice(0,6).join(' ')); }
  }
}
if (process.argv[2]) { // delivered PDFs: walk the given dir (recursive), check each file as it is
  const walk = d => fs.readdirSync(d, { withFileTypes: true }).flatMap(e => e.isDirectory() ? walk(d + '/' + e.name) : e.name.endsWith('.pdf') ? [d + '/' + e.name] : []);
  const files = walk(process.argv[2]); for (const f of files) { n++; check(f, f); }
  if (!n) { console.log('NO PDFS FOUND in', process.argv[2]); process.exit(1); }
  console.log('delivered pdfs', n, 'lines', lines, 'bare waw at visual line end', bad); process.exit(bad ? 1 : 0); }
for (const t of ['clean-1','classic-1','compact-1']) for (const d of dirs) for (const f of fs.readdirSync(d).filter(x=>x.endsWith('.resolved.json'))) for (const fit of ['none','auto']) {
  const r=JSON.parse(fs.readFileSync(d+f,'utf8')); r.templateId=t; fs.writeFileSync('/tmp/wa.pdf',(await renderPdf(r,{fit})).pdf); n++; check('/tmp/wa.pdf',t+' '+f+' '+fit);
}
console.log('pdfs',n,'lines',lines,'bare waw at visual line end',bad);
