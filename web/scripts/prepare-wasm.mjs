// Cloudflare Pages refuses any single file over 25 MiB, and the Typst compiler wasm is 27 MiB raw. It ships gzipped
// (11 MiB) and the engine decompresses it in the browser with DecompressionStream, so the deployable tree stays under
// the limit without a build step that only works on one host.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import zlib from 'node:zlib';
import crypto from 'node:crypto';

const root = path.dirname(fileURLToPath(import.meta.url)) + '/..';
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

// The engine loads the five contract fonts from the site root (src/engine.js). They are committed in
// contracts/fonts-pdf with their licence texts, and .gitignore drops *.ttf, so the build copies them into
// public/fonts: without this a deploy ships a page whose text has no glyphs and a blank PDF.
const fontDir = path.join(outDir, 'fonts');
fs.mkdirSync(fontDir, { recursive: true });
const fontSrcDir = path.join(root, '../contracts/fonts-pdf');
const CONTRACT_FONTS = [
  'NotoNaskhArabic-Regular.ttf',
  'NotoNaskhArabic-Bold.ttf',
  'NotoSans-Regular.ttf',
  'NotoSans-Bold.ttf',
  'NotoEmoji-Regular.ttf',
];
for (const name of CONTRACT_FONTS) {
  const from = path.join(fontSrcDir, name);
  if (!fs.existsSync(from)) {
    console.error(`contract font missing: ${from}`);
    process.exit(1);
  }
  fs.copyFileSync(from, path.join(fontDir, name));
}
console.log(`fonts: ${CONTRACT_FONTS.length} contract fonts copied to public/fonts`);
