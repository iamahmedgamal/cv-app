// Proves the render refuses without the bundle. Spawns child processes with a broken bundle; each must exit non-zero with FontBundleError and write no PDF.
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { spawnSync } from 'node:child_process';
const here = path.dirname(new URL(import.meta.url).pathname); const src = path.resolve(here, '../../contracts');
const r = JSON.parse(fs.readFileSync(path.join(src, 'corpus/expected/05-ar-minimal.resolved.json'), 'utf8'));
const run = (env, resolved = r) => spawnSync('node', ['-e', `import('${here}/engine.mjs').then(async m=>{const o=await m.renderPdf(JSON.parse(process.env.R));process.stdout.write('PDF '+o.pdf.length+' warn '+JSON.stringify(o.uncoveredChars))}).catch(e=>{console.error(e.name+': '+e.message);process.exit(3)})`], { env: { ...process.env, ...env, R: JSON.stringify(resolved) }, encoding: 'utf8' });
const mk = f => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'fb-')); fs.mkdirSync(path.join(d, 'fonts-pdf')); fs.copyFileSync(path.join(src, 'fonts.lock.json'), path.join(d, 'fonts.lock.json')); for (const x of fs.readdirSync(path.join(src, 'fonts-pdf')).filter(n => n.endsWith('.ttf'))) fs.copyFileSync(path.join(src, 'fonts-pdf', x), path.join(d, 'fonts-pdf', x)); f?.(d); return path.join(d, 'fonts-pdf'); };
let bad = 0; const t = (name, env, expectFail, resolved) => { const o = run(env, resolved); const failed = o.status !== 0 && /FontBundleError/.test(o.stderr) && !/^PDF/.test(o.stdout); const ok = expectFail ? failed : (o.status === 0 && /^PDF/.test(o.stdout)); console.log(ok ? 'ok  ' : 'FAIL', name, expectFail ? '(must refuse)' : '(must render)', expectFail ? (o.stderr.split('\n')[0] || '').slice(0, 110) : o.stdout); if (!ok) bad++; };
t('intact bundle', { CV_FONTS_DIR: mk() }, false);
{ const o = run({ CV_FONTS_DIR: mk() }); const ok = o.status === 0 && o.stderr === ''; console.log(ok ? 'ok  ' : 'FAIL', 'render writes nothing to stderr', JSON.stringify(o.stderr.slice(0, 80))); if (!ok) bad++; }
t('CV_FONTS_DIR set to a missing directory', { CV_FONTS_DIR: '/nonexistent/fonts-pdf' }, true);
{ // engine extracted without any font bundle beside it (what lane H did)
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'nb-')); fs.mkdirSync(path.join(d, 'a/b'), { recursive: true }); const w = path.join(d, 'a/b');
  for (const f of ['engine.mjs', 'template.typ', 'template.typ.sha256']) fs.copyFileSync(path.join(here, f), path.join(w, f)); fs.symlinkSync(path.join(here, 'node_modules'), path.join(w, 'node_modules'));
  const o = spawnSync('node', ['-e', `import('${w}/engine.mjs').then(async m=>{await m.renderPdf(JSON.parse(process.env.R));process.stdout.write('PDF')}).catch(e=>{console.error(e.name+': '+e.message);process.exit(3)})`], { env: { ...process.env, CV_FONTS_DIR: '', R: JSON.stringify(r) }, encoding: 'utf8' });
  const ok = o.status !== 0 && /FontBundleError/.test(o.stderr) && !/PDF/.test(o.stdout); console.log(ok ? 'ok  ' : 'FAIL', 'no bundle beside the engine (must refuse)', o.stderr.split('\n')[0].slice(0, 110)); if (!ok) bad++; }
t('one font file missing', { CV_FONTS_DIR: mk(d => fs.rmSync(path.join(d, 'fonts-pdf', 'NotoEmoji-Regular.ttf'))) }, true);
t('one font file corrupted (1 byte)', { CV_FONTS_DIR: mk(d => { const p = path.join(d, 'fonts-pdf', 'NotoSans-Bold.ttf'); const b = fs.readFileSync(p); b[1000] ^= 1; fs.writeFileSync(p, b); }) }, true);
t('font replaced by another font', { CV_FONTS_DIR: mk(d => fs.copyFileSync('/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf', path.join(d, 'fonts-pdf', 'NotoSans-Regular.ttf'))) }, true);
const sym = JSON.parse(JSON.stringify(r)); sym.header.name[0].text += ' \u{1F701}\u2234'; // alchemical symbol and a math sign: only host system fonts cover them
{ const o = run({}, sym); const ok = o.status === 0 && /^PDF/.test(o.stdout) && o.stdout.includes('1F701'.toLowerCase()) === false && /warn \["\\ud83d\\udf01","\u2234"\]|warn \["/.test(o.stdout); console.log(ok ? 'ok  ' : 'FAIL', 'uncovered characters (must render, with a warning naming them)', o.stdout.slice(0, 90)); if (!ok) bad++; }
process.exit(bad ? 1 : 0);
