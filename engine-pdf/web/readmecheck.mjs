// Keeps the engine README header honest. Usage: node readmecheck.mjs --write | (no args = verify)
//
// The header is the only statement about THIS build; older sections below it are the record of sweeps done at
// earlier templates and must not be read as current. A lane that trusts a stale header measures the wrong
// template, so the header is generated from the two files that actually define the build:
//   web/template.typ.sha256  (the template hash)
//   CONTRACTS_VERSION        (the contracts version this tree was cut against)
// --write regenerates the three header lines; the default mode verifies and fails on any drift.
import fs from 'node:fs'; import path from 'node:path';
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..'); // engine-pdf/
const readme = path.join(root, 'README.md');
const shaFile = path.join(root, 'web', 'template.typ.sha256');
const cvFile = path.join(root, 'CONTRACTS_VERSION');
let bad = 0;
if (!fs.existsSync(shaFile)) { console.error('missing web/template.typ.sha256; run node lock.mjs in web/'); bad++; }
if (!fs.existsSync(cvFile)) { console.error('missing CONTRACTS_VERSION; the build must write the contracts version it was cut against'); bad++; }
if (bad) process.exit(1);
const sha = fs.readFileSync(shaFile, 'utf8').trim().split(/\s+/)[0];
const cv = fs.readFileSync(cvFile, 'utf8').trim();
const title = `# Engine build: contracts ${cv} / template ${sha.slice(0, 12)}`;
const block = [title,
  `Template: engine-pdf/web/template.typ`,
  `Hash:     ${sha} (see web/template.typ.sha256)`,
  `Contracts: ${cv} (see CONTRACTS_VERSION)`,
  ``,
  `This header is the only statement about this build and readmecheck.mjs enforces it against template.typ.sha256`,
  `and CONTRACTS_VERSION. Sections below that name an older template or contracts version are the record of the`,
  `sweep done at that build, not a description of this one.`].join('\n');
if (process.argv[2] === '--write') {
  const cur = fs.existsSync(readme) ? fs.readFileSync(readme, 'utf8') : '';
  const lines = cur.split('\n');
  const at = lines.findIndex(l => l.startsWith('## ')); // everything from the first section heading down is body
  const body = at >= 0 ? lines.slice(at).join('\n') : '';
  fs.writeFileSync(readme, block + '\n' + (body ? '\n' + body.replace(/^\n+/, '') + '\n' : ''));
  console.log(`README header written: contracts ${cv}, template ${sha.slice(0, 12)}`);
} else {
  const cur = fs.readFileSync(readme, 'utf8').split('\n');
  const want = block.split('\n');
  for (let i = 0; i < want.length - 2; i++) if (cur[i] !== want[i]) { console.error(`README header line ${i + 1} is stale:\n  has:  ${cur[i]}\n  want: ${want[i]}`); bad++; }
  if (bad) { console.error('ENGINE README HEADER STALE: run node web/readmecheck.mjs --write before building the tarball'); process.exit(1); }
  console.log(`README header OK (contracts ${cv}, template ${sha.slice(0, 12)})`);
}

// --- Looks statement ---------------------------------------------------------------------------------------
// The Looks section is the other claim about THIS build: which looks the template registry carries. It is the line
// that went stale for three builds (it said four built looks were not built while they rendered). The registry in
// template.typ is the source, the README line is a copy, and this gate keeps them equal in both directions. When the
// contracts tree sits beside the engine, the same line is checked against contracts/tokens.json as well: a look the
// engine carries that the contract does not name, or the reverse, is a contract that ships a look nobody can build.
const looksPrefix = 'Looks in this build (readmecheck.mjs keeps this line equal to the template registry): ';
const tplPath = path.join(root, 'web', 'template.typ');
const tplSrc = fs.readFileSync(tplPath, 'utf8');
const registry = [...tplSrc.matchAll(/^\s+"([a-z0-9-]+)":\s*\(name:/gm)].map(m => m[1]).sort();
if (registry.length === 0) { console.error('readmecheck: no look ids parsed out of web/template.typ; the registry parse broke, refusing to pass'); process.exit(1); }
const looksLine = looksPrefix + registry.join(', ');
const readmeText = fs.readFileSync(readme, 'utf8');
const looksNow = (readmeText.split('\n').find(l => l.startsWith(looksPrefix)) || '');
if (process.argv[2] === '--write') {
  let out;
  if (looksNow) out = readmeText.replace(looksNow, looksLine);
  else if (readmeText.includes('## Looks')) out = readmeText.replace('## Looks\n', '## Looks\n\n' + looksLine + '\n');
  else out = readmeText + '\n## Looks\n\n' + looksLine + '\n';
  fs.writeFileSync(readme, out);
  console.log(`README looks line written: ${registry.length} looks from web/template.typ`);
} else if (!looksNow) {
  console.error(`README has no looks line. Add: ${looksLine}`);
  bad++;
} else if (looksNow !== looksLine) {
  const listed = looksNow.slice(looksPrefix.length).split(/,\s*/).map(s => s.trim()).filter(Boolean);
  const missing = registry.filter(id => !listed.includes(id));
  const extra = listed.filter(id => !registry.includes(id));
  console.error('README LOOKS LINE STALE against web/template.typ:');
  if (missing.length) console.error('  in the registry, not in the README: ' + missing.join(', '));
  if (extra.length) console.error('  in the README, not in the registry: ' + extra.join(', '));
  bad++;
} else console.log(`README looks line OK (${registry.length} looks, equal to web/template.typ)`);
const tokensPath = path.join(root, '..', 'contracts', 'tokens.json');
if (fs.existsSync(tokensPath)) {
  const tokens = JSON.parse(fs.readFileSync(tokensPath, 'utf8'));
  const contract = Object.keys(tokens.templates.items).sort();
  const notInContract = registry.filter(id => !contract.includes(id));
  const notInEngine = contract.filter(id => !registry.includes(id));
  if (notInContract.length || notInEngine.length) {
    console.error('CONTRACT AND ENGINE LOOK LISTS DISAGREE:');
    if (notInContract.length) console.error('  engine has, contracts/tokens.json does not name: ' + notInContract.join(', '));
    if (notInEngine.length) console.error('  contracts/tokens.json names, engine cannot build: ' + notInEngine.join(', '));
    bad++;
  } else console.log(`looks agree with contracts/tokens.json (${contract.length} looks)`);
} else console.log('looks: contracts/tokens.json not present beside the engine, checked against web/template.typ only');
if (bad) process.exit(1);
