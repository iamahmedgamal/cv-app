import fs from 'node:fs'; import {renderLevel} from './engine.mjs';
const [f,t,lvl,out]=process.argv.slice(2); const r=JSON.parse(fs.readFileSync(f)); r.templateId=t; const o=await renderLevel(r,+lvl); fs.writeFileSync(out,o.pdf); console.log(t,'pages',o.pageCount);
