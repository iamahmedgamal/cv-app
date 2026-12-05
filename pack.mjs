// Packs the contracts tree into cv-contracts-v<version>.tar.gz, the artifact every lane consumes, and verifies a
// packed tar against the tree. The point is that the tar can be rebuilt from the repo by anyone and that a tar whose
// version disagrees with the tree is red, not indistinguishable from a good one.
//
//   node pack.mjs                 build dist/cv-contracts-v<version>.tar.gz
//   node pack.mjs --check <tar>   verify a tar against the tree (exit 1 on any disagreement)
//
// Entry count, the one convention both sides print: a tar entry is one line of `tar -tzf`. The archive carries the
// top-level directory as an entry of its own, so entries = files + 1. pack.mjs prints "N files + 1 directory entry
// = N+1 tar entries" and never a bare number, so a count from here and a count from an integrator's script compare
// without either side guessing which convention the other used.
//   node pack.mjs --out <path>    build to a specific path
//
// Checks, in both modes:
//   1. contracts/VERSION is x.y.z
//   2. contracts/goldens.manifest.json version equals contracts/VERSION
//   3. engine-pdf/CONTRACTS_VERSION equals contracts/VERSION (the engine states which contracts it was cut against)
//   4. the tar's file name, its root VERSION and its root CONTRACTS_VERSION all equal contracts/VERSION
import fs from 'node:fs'; import path from 'node:path'; import os from 'node:os'; import { execFileSync } from 'node:child_process';

const root = path.dirname(new URL(import.meta.url).pathname);
const contracts = path.join(root, 'contracts');
const cvFile = path.join(contracts, 'VERSION');
const engineCvFile = path.join(root, 'engine-pdf', 'CONTRACTS_VERSION');
const manifestFile = path.join(contracts, 'goldens.manifest.json');
const args = process.argv.slice(2);
const checkIdx = args.indexOf('--check');
const outIdx = args.indexOf('--out');
const tarArg = checkIdx >= 0 ? args[checkIdx + 1] : null;
const outArg = outIdx >= 0 ? args[outIdx + 1] : null;

const fail = [];
const version = fs.readFileSync(cvFile, 'utf8').trim();
if (!/^\d+\.\d+\.\d+$/.test(version)) fail.push(`contracts/VERSION is not x.y.z: ${JSON.stringify(version)}`);
if (!fs.existsSync(manifestFile)) fail.push('contracts/goldens.manifest.json missing');
else {
  const mv = JSON.parse(fs.readFileSync(manifestFile, 'utf8')).version;
  if (mv !== version) fail.push(`goldens.manifest.json says ${mv}, contracts/VERSION says ${version}`);
}
if (!fs.existsSync(engineCvFile)) fail.push('engine-pdf/CONTRACTS_VERSION missing: the engine has to state the contracts version it was cut against');
const engineCv = fs.existsSync(engineCvFile) ? fs.readFileSync(engineCvFile, 'utf8').trim() : null;
if (engineCv !== null && engineCv !== version) fail.push(`engine-pdf/CONTRACTS_VERSION says ${engineCv}, contracts/VERSION says ${version}`);
if (fail.length) { for (const f of fail) console.error('PACK: ' + f); console.error('PACK FAILED (tree is internally inconsistent, no tar was built)'); process.exit(1); }

function inspect(tar) {
  const list = execFileSync('tar', ['-tzf', tar], { encoding: 'utf8' }).split('\n').filter(Boolean);
  const top = [...new Set(list.map(l => l.split('/')[0]))];
  const name = path.basename(tar);
  const nameV = (name.match(/v(\d+\.\d+\.\d+)\.tar\.gz$/) || [])[1];
  const readIn = f => { try { return execFileSync('tar', ['-xzOf', tar, f], { encoding: 'utf8' }).trim(); } catch { return null; } };
  const innerV = readIn(`${top[0]}/VERSION`);
  const innerCv = readIn(`${top[0]}/CONTRACTS_VERSION`);
  const bad = [];
  if (top.length !== 1) bad.push(`tar has ${top.length} top-level entries: ${top.join(', ')}`);
  if (nameV !== version) bad.push(`tar file name says ${nameV}, contracts/VERSION says ${version}`);
  if (innerV !== version) bad.push(`tar root VERSION is ${innerV}, contracts/VERSION says ${version}`);
  if (innerCv !== engineCv) bad.push(`tar root CONTRACTS_VERSION is ${innerCv}, engine-pdf/CONTRACTS_VERSION says ${engineCv}`);
  return { list, bad, top };
}

if (tarArg) {
  if (!fs.existsSync(tarArg)) { console.error('PACK: no such tar: ' + tarArg); process.exit(1); }
  const { list, bad, top } = inspect(tarArg);
  if (bad.length) { for (const b of bad) console.error('PACK: ' + b); console.error('PACK CHECK FAILED'); process.exit(1); }
  console.log(`PACK CHECK OK (${path.basename(tarArg)}: ${list.length - top.length} files + ${top.length} directory entry = ${list.length} tar entries, VERSION ${version}, CONTRACTS_VERSION ${engineCv})`);
} else {
  const out = outArg || path.join(root, 'dist', `cv-contracts-v${version}.tar.gz`);
  fs.mkdirSync(path.dirname(out), { recursive: true });
  const stage = fs.mkdtempSync(path.join(os.tmpdir(), 'cvpack-'));
  const dir = path.join(stage, `cv-contracts-v${version}`);
  fs.cpSync(contracts, dir, { recursive: true, filter: s => !s.split(path.sep).includes('node_modules') });
  fs.writeFileSync(path.join(dir, 'CONTRACTS_VERSION'), engineCv + '\n');
  execFileSync('tar', ['-czf', out, '-C', stage, `cv-contracts-v${version}`]);
  fs.rmSync(stage, { recursive: true, force: true });
  const { list, bad, top } = inspect(out);
  if (bad.length) { for (const b of bad) console.error('PACK: ' + b); console.error('PACK FAILED (the tar that was just built disagrees with the tree)'); process.exit(1); }
  console.log(`PACK OK (${out}: ${list.length - top.length} files + ${top.length} directory entry = ${list.length} tar entries, VERSION ${version}, CONTRACTS_VERSION ${engineCv})`);
}
