import fs from 'node:fs'; import zlib from 'node:zlib'; import path from 'node:path'; import { execFileSync } from 'node:child_process';
import { renderLevel, templateHash, stripSuspects } from './engine.mjs';
const bin=process.argv[2], fonts=process.argv[3]; const hash=templateHash.slice(0,12);
const dirs=['../../contracts/corpus/expected/','../../contracts/parity-cases/expected/'];
// normalise only the wall-clock stamps and random-looking ids; everything else stays byte-for-byte
const norm=b=>Buffer.from(b).toString('latin1').replace(/\(D:\d{14}Z\)/g,'(D:X)').replace(/\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\+00:00/g,'DATE').replace(/(Instance|Document)ID>[^<]*</g,'$1ID><').replace(/\/ID\s*\[[^\]]*\]/g,'/ID[]');
let n=0,raw=0,nm=0,diffs=[];
for(const d of dirs) for(const f of fs.readdirSync(d).filter(x=>x.endsWith('.resolved.json'))) for(const t of ['clean-1','classic-1','compact-1']) for(const l of [0,1,2,3]){
  const r=JSON.parse(fs.readFileSync(d+f,'utf8')); r.templateId=t; fs.writeFileSync('/tmp/bc.json',JSON.stringify(r));
  const ref=Buffer.from((await renderLevel(r,l)).pdf);
  execFileSync(bin,['--template',path.resolve('template.typ'),'--data','/tmp/bc.json','--level',String(l),'--fonts',fonts,'--tplhash',hash,'--out','/tmp/bc.pdf']);
  const nat=Buffer.from(stripSuspects(fs.readFileSync('/tmp/bc.pdf')));
  n++; if(Buffer.compare(ref,nat)===0) raw++;
  if(norm(ref)===norm(nat)) nm++; else { const inf=b=>{const x=Buffer.from(b),o=[];for(const m of x.toString('latin1').matchAll(/stream\r?\n/g)){const st=m.index+m[0].length,en=x.indexOf('endstream',st);try{o.push(zlib.inflateSync(x.subarray(st,en)).toString('latin1'))}catch(e){}}return o.join('\n=====\n')};
    let why='outside content streams (len '+nat.length+' vs '+ref.length+')'; const A=inf(nat).split('\n'),B=inf(ref).split('\n');
    for(let i=0;i<Math.max(A.length,B.length);i++) if(A[i]!==B[i]){ why='first differing content-stream line '+i+': native='+JSON.stringify(A[i])+' engine='+JSON.stringify(B[i]); break; }
    diffs.push(f+' '+t+' L'+l+' | '+why); }
}
console.log(`${n} cases. raw byte-identical (native+stripSuspects vs engine): ${raw}/${n}. identical after masking only creation/mod dates and document ids: ${nm}/${n}`);
for(const x of diffs.slice(0,20)) console.log('DIFF',x);
