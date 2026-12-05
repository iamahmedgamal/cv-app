import fs from 'node:fs'; import path from 'node:path'; import url from 'node:url'; import { createRequire } from 'node:module';
const require = createRequire('/usr/lib/node_modules/'); const Ajv2020 = require('ajv/dist/2020'); 
const root = path.join(path.dirname(url.fileURLToPath(import.meta.url)), '..');
const ajv = new Ajv2020({ allErrors: true, strict: false });
const rd = f => JSON.parse(fs.readFileSync(path.join(root, f), 'utf8'));
const cv = ajv.compile(rd('cv.schema.json'));
const rs = ajv.compile(rd('resolved-cv.schema.json'));
let bad = 0;
for (const f of fs.readdirSync(path.join(root, 'corpus/cases'))) {
  const doc = rd('corpus/cases/' + f);
  if (!cv(doc)) { bad++; console.log('CASE INVALID', f, JSON.stringify(cv.errors.slice(0, 3))); }
  const r = rd('corpus/expected/' + f.replace('.json', '.resolved.json'));
  if (!rs(r)) { bad++; console.log('RESOLVED INVALID', f, JSON.stringify(rs.errors.slice(0, 3))); }
}
console.log(bad ? 'FAIL ' + bad : 'ALL CORPUS CASES AND RESOLVED GOLDENS VALID');
process.exit(bad ? 1 : 0);
