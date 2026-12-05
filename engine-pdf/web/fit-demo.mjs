import fs from 'node:fs'; import { renderPdf } from './engine.mjs';
const dirs=['/downloads/cvapp/contracts/corpus/expected','/tmp/adv2'];
for (const d of dirs) for (const f of fs.readdirSync(d).filter(x=>x.endsWith('.resolved.json'))) {
  const r=JSON.parse(fs.readFileSync(d+'/'+f,'utf8')); const a=await renderPdf(r,{fit:'none'}), b=await renderPdf(r,{fit:'auto'});
  console.log(f.padEnd(42), 'none', a.pageCount, 'auto', b.pageCount, 'level', b.fitLevel, 'reached', b.fitReached);
}
