// Cloudflare Pages refuses any single file over 25 MiB, and the Typst compiler wasm is 27 MiB raw. It ships gzipped
// (11 MiB) and the engine decompresses it in the browser with DecompressionStream, so the deployable tree stays under
// the limit without a build step that only works on one host.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import crypto from 'node:crypto';

const root = path.dirname(new URL(import.meta.url).pathname) + '/..';
const src = path.join(root, 'node_modules/@myriaddreamin/typst-ts-web-compiler/pkg/typst_ts_web_compiler_bg.wasm');
const outDir = path.join(root, 'public');
const out = path.join(outDir, 'typst-compiler.wasm.gz');

const raw = fs.readFileSync(src);
const gz = zlib.gzipSync(raw, { level: 9 });
fs.writeFileSync(out, gz);
const sha = crypto.createHash('sha256').update(raw).digest('hex');
console.log(`compiler wasm ${(raw.length / 1048576).toFixed(1)} MiB -> ${(gz.length / 1048576).toFixed(1)} MiB gz, sha256 ${sha.slice(0, 12)}`);
if (gz.length > 25 * 1024 * 1024) {
  console.error('still over the 25 MiB Pages limit');
  process.exit(1);
}

// The page prints with the engine's own template, so the build copies it in rather than keeping a second copy that can
// drift: a stale public/template.typ is a page that renders last week's layout while the engine looks up to date.
const engineTpl = path.join(root, '../engine-pdf/web/template.typ');
const webTpl = path.join(outDir, 'template.typ');
const engineBytes = fs.readFileSync(engineTpl);
const webBytes = fs.existsSync(webTpl) ? fs.readFileSync(webTpl) : null;
if (!webBytes || !engineBytes.equals(webBytes)) {
  fs.writeFileSync(webTpl, engineBytes);
  console.log('template.typ copied from engine-pdf/web');
}
