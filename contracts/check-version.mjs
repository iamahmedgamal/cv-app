// Drop-number gate. VERSION (bundle root) is the one number a lane prints. It must match package.json,
// and, when a tar path is given, the VERSION inside that tar and the tar's file name.
import fs from 'node:fs'; import { execFileSync } from 'node:child_process'; import path from 'node:path';
const v = fs.readFileSync('VERSION', 'utf8').trim(); let bad = 0;
if (!/^\d+\.\d+\.\d+$/.test(v)) { console.error('VERSION is not x.y.z:', v); bad++; }
const pv = JSON.parse(fs.readFileSync('package.json', 'utf8')).version; if (pv !== v) { console.error(`package.json version ${pv} != VERSION ${v}`); bad++; }
const tar = process.argv[2];
if (tar) { const inner = execFileSync('tar', ['-xzOf', tar, '--wildcards', '*/VERSION'], { encoding: 'utf8' }).trim(); const nameV = (path.basename(tar).match(/v(\d+\.\d+\.\d+)/) || [])[1];
  if (inner !== v) { console.error(`tar contains VERSION ${inner}, working tree has ${v}`); bad++; } if (nameV !== v) { console.error(`tar name says ${nameV}, VERSION is ${v}`); bad++; } }
if (bad) process.exit(1); console.log('version ok:', v);
