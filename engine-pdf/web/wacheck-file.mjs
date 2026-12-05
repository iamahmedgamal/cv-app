import { execFileSync } from 'node:child_process'; const BIDI=/[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g; let bad=0;
for (const pdf of process.argv.slice(2)) { const x=execFileSync('pdftotext',['-bbox-layout',pdf,'-'],{encoding:'utf8',maxBuffer:1e8});
 for (const m of x.matchAll(/<line [^>]*>([\s\S]*?)<\/line>/g)) { const ws=[...m[1].matchAll(/<word xMin="([\d.]+)"[^>]*>([^<]*)<\/word>/g)].map(a=>({x:+a[1],t:a[2].replace(BIDI,'').trim()})).filter(w=>w.t); if(ws.length<2) continue;
  const ar=/[\u0600-\u06FF\u05D0-\u05EA]/.test(ws.map(w=>w.t).join('')); const l=ar?ws.reduce((a,b)=>b.x<a.x?b:a):ws.reduce((a,b)=>b.x>a.x?b:a); if(/^[\u0648\u05D5]$/.test(l.t)) bad++; } }
console.log('bare waw line ends:',bad);
