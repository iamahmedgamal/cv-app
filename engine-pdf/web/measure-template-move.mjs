// Template-move measurement: render every shipped case at levels 0..3 for one look with the engine in <treeDir>, and write
// { "<case>:L<n>": { pages, digest, bbox } } to <out.json>. Run it once per tree (a tree = a copy of engine-pdf/web with
// the template under test) and diff the two JSON files per key. The digest is normalise-pdf's, which masks the tpl- tag.
// usage: TEMPLATE_ALLOW_UNLOCKED=1 node measure-template-move.mjs <treeDir> <look> <out.json>
// Always run an instrument check first: measure a tree whose template is known to differ and confirm the diff is seen.
import fs from 'node:fs'; import path from 'node:path'; import crypto from 'node:crypto'; import os from 'node:os'; import { execFileSync } from 'node:child_process';
const HERE = path.dirname(new URL(import.meta.url).pathname);
// normalise-pdf.mjs is a command, not a module (it runs on import), so call it as one.
const normaliseDigest = f => execFileSync('node', [path.join(HERE, 'normalise-pdf.mjs'), f], { encoding: 'utf8' }).split(/\s+/)[0];
const [tree, look, out] = process.argv.slice(2);
const { renderLevel } = await import(path.resolve(tree, 'engine.mjs'));
const CASES = path.join(HERE, 'cases'); const res = {};
const tmp = path.join(os.tmpdir(), `mtm_${process.pid}.pdf`);
for (const f of fs.readdirSync(CASES).filter(x => x.endsWith('.resolved.json')).sort()) {
  const base = JSON.parse(fs.readFileSync(path.join(CASES, f), 'utf8'));
  for (let lvl = 0; lvl <= 3; lvl++) {
    const r = structuredClone(base); r.templateId = look; const k = f.replace('.resolved.json', '') + ':L' + lvl;
    try { const o = await renderLevel(r, lvl); fs.writeFileSync(tmp, o.pdf);
      const bb = execFileSync('pdftotext', ['-bbox', tmp, '-'], { encoding: 'utf8', maxBuffer: 1e8 }).replace(/<meta[^>]*>/g, '');
      res[k] = { pages: o.pageCount, digest: normaliseDigest(tmp).slice(0, 16), bbox: crypto.createHash('sha256').update(bb).digest('hex').slice(0, 16) };
    } catch (e) { res[k] = { error: String(e.message).slice(0, 120) }; }
  }
}
try { fs.unlinkSync(tmp); } catch {}
fs.writeFileSync(out, JSON.stringify(res));
