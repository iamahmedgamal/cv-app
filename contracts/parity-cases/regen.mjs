import fs from 'node:fs'; import path from 'node:path'; import url from 'node:url';
const here = path.dirname(url.fileURLToPath(import.meta.url));
const { resolve } = await import(path.join(here, '../reference/resolve.mjs'));
for (const f of fs.readdirSync(path.join(here,'cases')).filter(x=>x.endsWith('.json'))) {
  const doc = JSON.parse(fs.readFileSync(path.join(here,'cases',f),'utf8'));
  fs.writeFileSync(path.join(here,'expected',f.replace('.json','.resolved.json')), JSON.stringify(resolve(doc.doc || doc, (doc.cvId) || (doc.doc||doc).cvs[0].id), null, 1));
}
console.log('parity cases regenerated');
