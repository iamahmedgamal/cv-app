// Provenance for goldens. Usage: node goldens-manifest.mjs --write | (no args = verify)
//
// What this records: the contracts version the goldens were signed off under, the hashes of the inputs that
// produce them (resolver, ar/en catalogs, tokens, fonts lock) and the hash of every golden file.
//
// What it deliberately does NOT record: an engine template hash. The engine template is not an input to the
// goldens (they are resolved JSON, not PDFs), and the contracts cannot observe the engine, so a templateSha12
// here was a second source of truth that could drift from the build a lane actually shipped. It did drift: it
// read ea19fe3cbef5 while the shipped engine was at 5f29f8619ed3, and nothing caught it. The template hash
// lives where it can be checked: in the PDF Keywords (tpl-<hash>) and in the engine README header, which
// readmecheck.mjs verifies against template.typ.sha256. The gate below fails if templateSha12 comes back.
//
// Version: VERSION is the one number a lane prints (check-version.mjs enforces VERSION == package.json). The
// manifest's version must equal it too, but it is derived, never a second source: when every input and golden
// hash still matches, a version bump alone rewrites the version here instead of failing the build. When a hash
// differs, the gate fails and refuses to rewrite, because then the goldens really are stale.
import fs from 'node:fs'; import path from 'node:path'; import crypto from 'node:crypto';
const sha = p => crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');
const list = (dir, re) => fs.existsSync(dir) ? fs.readdirSync(dir).filter(f => re.test(f)).sort().map(f => path.join(dir, f)) : [];
const files = [...list('corpus/expected', /\.json$/), ...list('parity-cases/expected', /\.json$/), ...list('parity-cases/cases', /\.json$/), ...list('corpus', /\.json$/)];
const inputs = { resolver: 'reference/resolve.mjs', catalogAr: 'i18n/ar.json', catalogEn: 'i18n/en.json', tokens: 'tokens.json', fontsLock: 'fonts.lock.json' };
const version = () => fs.readFileSync('VERSION', 'utf8').trim();
const shape = () => ({ version: version(),
  inputs: Object.fromEntries(Object.entries(inputs).map(([k, p]) => [k, sha(p)])), files: Object.fromEntries(files.map(f => [f, sha(f)])) });
const write = (m, why) => { fs.writeFileSync('goldens.manifest.json', JSON.stringify(m, null, 1) + '\n'); console.log(why); };

if (process.argv[2] === '--write') {
  const m = shape(); write(m, `goldens manifest written: version ${m.version}, ${Object.keys(m.files).length} files, no template hash (engine template is not a contracts input)`);
} else {
  if (!fs.existsSync('goldens.manifest.json')) { console.error('goldens.manifest.json missing; run node goldens-manifest.mjs --write'); process.exit(1); }
  const m = JSON.parse(fs.readFileSync('goldens.manifest.json', 'utf8')), c = shape(); let bad = 0;
  if (m.templateSha12 !== undefined) { console.error('goldens.manifest.json carries templateSha12: the engine template is not a contracts input, and a copy here drifts from the build a lane ships. Drop it with --write; the template hash belongs in the PDF Keywords and the engine README header.'); bad++; }
  for (const k of Object.keys(c.inputs)) if (m.inputs?.[k] !== c.inputs[k]) { console.error('goldens built under a different', k); bad++; }
  for (const f of new Set([...Object.keys(m.files || {}), ...Object.keys(c.files)])) if (m.files?.[f] !== c.files[f]) { console.error('golden changed or untracked:', f); bad++; }
  if (bad) { console.error('GOLDENS MANIFEST MISMATCH: regenerate goldens and run node goldens-manifest.mjs --write'); process.exit(1); }
  if (m.version !== c.version) write({ ...c }, `goldens manifest version ${m.version} -> ${c.version} (inputs and all ${Object.keys(c.files).length} goldens unchanged, so this is a version bump, not stale goldens)`);
  console.log('GOLDENS MANIFEST OK (version ' + c.version + ', ' + Object.keys(c.files).length + ' files, no template hash)');
}
