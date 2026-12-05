import { execFileSync } from 'node:child_process';
const [src, dst] = process.argv.slice(2);
console.log(execFileSync('node', ['render.mjs', src, dst], { encoding: 'utf8' }));
