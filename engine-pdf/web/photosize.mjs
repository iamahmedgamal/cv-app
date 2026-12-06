// Photo-size gate: the engine's per-look default must equal contracts/tokens.json for every look it carries, so a look
// can never again silently render at the global 22 mm while the contract says otherwise.
import fs from 'node:fs'; import path from 'node:path';
import {photoDefaultMm} from './engine.mjs';
const tokensPath = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..', '..', 'contracts', 'tokens.json');
if (!fs.existsSync(tokensPath)) { console.error('contracts/tokens.json not beside the engine: cannot check photo sizes'); process.exit(1); }
const items = JSON.parse(fs.readFileSync(tokensPath, 'utf8')).templates.items;
const tpl = fs.readFileSync(path.join(path.dirname(new URL(import.meta.url).pathname), 'template.typ'), 'utf8');
const looks = [...tpl.matchAll(/^\s+"([a-z0-9-]+)":\s*\(name:/gm)].map(m => m[1]);
let bad = 0, n = 0;
for (const id of looks) {
  const want = items[id] && items[id].photo && items[id].photo.sizeMm;
  if (!want) { console.error('NO PHOTO TOKEN for look ' + id + ' (it would fall back to the global default)'); bad++; continue; }
  n++;
  if (photoDefaultMm(id) !== want) { console.error('PHOTO SIZE MISMATCH ' + id + ': engine ' + photoDefaultMm(id) + ' mm, tokens ' + want + ' mm'); bad++; }
}
if (!n) { console.error('ZERO LOOKS CHECKED'); process.exit(1); }
if (bad) process.exit(1);
console.log('PHOTO SIZES OK (' + n + ' looks, engine default equals contracts/tokens.json for every one)');
