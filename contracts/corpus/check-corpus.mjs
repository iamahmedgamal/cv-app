// Compares the committed goldens against what the reference resolver produces now. It never writes: a check that
// rewrites its own expectations hides the very drift it exists to catch (Muse 2026-12-28). Generate with
// `npm run build-corpus` when a change is intended.
import fs from 'node:fs'; import path from 'node:path'; import url from 'node:url';
import { resolve, expectedLines } from '../reference/resolve.mjs';
const here = path.dirname(url.fileURLToPath(import.meta.url));
const casesDir = path.join(here, 'cases'); const expDir = path.join(here, 'expected');
const names = fs.readdirSync(casesDir).filter(f => f.endsWith('.json')).sort();
let bad = 0;
for (const f of names) {
  const name = f.replace(/\.json$/, '');
  const doc = JSON.parse(fs.readFileSync(path.join(casesDir, f), 'utf8'));
  const r = resolve(doc, doc.cvs[0].id);
  const wantResolved = path.join(expDir, name + '.resolved.json');
  const wantLines = path.join(expDir, name + '.lines.json');
  const gotResolved = JSON.stringify(r, null, 1);
  const note = fs.existsSync(wantLines) ? JSON.parse(fs.readFileSync(wantLines, 'utf8')).note : undefined;
  const gotLines = JSON.stringify({ note, lines: expectedLines(r) }, null, 1);
  for (const [file, got] of [[wantResolved, gotResolved], [wantLines, gotLines]]) {
    const have = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : null;
    if (have !== got) { console.error('GOLDEN OUT OF DATE: ' + path.relative(here, file)); bad++; }
  }
}
if (bad) { console.error('check-corpus: ' + bad + ' golden file(s) differ. If the change is intended, run npm run build-corpus and commit the result.'); process.exit(1); }
console.log('check-corpus: ' + names.length + ' cases match their goldens');
