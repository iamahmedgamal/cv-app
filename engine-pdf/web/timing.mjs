import fs from 'node:fs'; import path from 'node:path'; import { execFileSync } from 'node:child_process';
import { renderLevel, templateHash } from './engine.mjs';
const bin=process.argv[2], fonts=process.argv[3], hash=templateHash.slice(0,12), tpl=path.resolve('template.typ');
const dirs=['../../contracts/corpus/expected/','../../contracts/parity-cases/expected/']; const eng=[],nat=[]; let first=null;
const cases=[]; for(const d of dirs) for(const f of fs.readdirSync(d).filter(x=>x.endsWith('.resolved.json'))) for(const t of ['clean-1','classic-1','compact-1']) for(const l of [0,1,2,3]) cases.push([d,f,t,l]);
for(const [d,f,t,l] of cases){ const r=JSON.parse(fs.readFileSync(d+f,'utf8')); r.templateId=t;
  fs.writeFileSync('/tmp/tm.json',JSON.stringify(r));
  let s=process.hrtime.bigint(); await renderLevel(r,l); const e=Number(process.hrtime.bigint()-s)/1e6; if(first===null) first=e; else eng.push(e);
  s=process.hrtime.bigint(); execFileSync(bin,['--template',tpl,'--data','/tmp/tm.json','--level',String(l),'--fonts',fonts,'--tplhash',hash,'--out','/tmp/tm.pdf']); nat.push(Number(process.hrtime.bigint()-s)/1e6); }
const st=a=>{a=[...a].sort((x,y)=>x-y);return `median ${a[a.length>>1].toFixed(1)} ms, p95 ${a[Math.floor(a.length*.95)].toFixed(1)}, max ${a.at(-1).toFixed(1)}`};
console.log(`cases ${cases.length}`); console.log(`engine in-process (Typst WASM, warm, includes foot 2nd pass + stripSuspects), n=${eng.length} after discarding first call (${first.toFixed(0)} ms): ${st(eng)}`);
console.log(`native cvrender (one process per render: spawn + read fonts + render + write), n=${nat.length}: ${st(nat)}`);
console.log(`ratio of medians engine/native: ${( [...eng].sort((a,b)=>a-b)[eng.length>>1] / [...nat].sort((a,b)=>a-b)[nat.length>>1]).toFixed(2)}`);
