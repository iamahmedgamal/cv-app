// Generates web/src/resolve.generated.js from contracts/reference/resolve.mjs, so the browser runs the same resolver
// the corpus goldens were built with. The only edit is the file-system header: locales, tokens and the i18n catalogs
// become JSON imports instead of readFileSync. Nothing below that header is touched, and the header carries the
// sha256 of the source it was cut from, so a stale copy is visible instead of silent.
//
//   node scripts/make-web-resolver.mjs           write web/src/resolve.generated.js
//   node scripts/make-web-resolver.mjs --check   exit 1 when the generated file does not match the source
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import url from 'node:url';

const root = path.join(path.dirname(url.fileURLToPath(import.meta.url)), '..');
const src = path.join(root, 'contracts', 'reference', 'resolve.mjs');
const out = path.join(root, 'web', 'src', 'resolve.generated.js');
const check = process.argv.includes('--check');

const srcText = fs.readFileSync(src, 'utf8');
const hash = crypto.createHash('sha256').update(srcText).digest('hex');

const startAt = srcText.indexOf("import fs from 'node:fs';");
const endAt = srcText.indexOf('\nconst SENSITIVE');
if (startAt < 0 || endAt < 0 || endAt < startAt) {
  console.error('resolver header not found: contracts/reference/resolve.mjs changed shape, fix this generator');
  process.exit(1);
}

const i18nDir = path.join(root, 'contracts', 'i18n');
const localeCodes = JSON.parse(fs.readFileSync(path.join(root, 'contracts', 'locales.json'), 'utf8')).locales.map(l => l.code);
const catalogs = localeCodes.filter(code => fs.existsSync(path.join(i18nDir, code + '.json'))).sort();
const imports = catalogs.map(l => `import catalog_${l.replace(/-/g, '_')} from '../../contracts/i18n/${l}.json';`).join('\n');
const entries = catalogs.map(l => `  '${l}': catalog_${l.replace(/-/g, '_')},`).join('\n');

const shim = `import localesJson from '../../contracts/locales.json';
import tokensJson from '../../contracts/tokens.json';
${imports}
const LOCALES = localesJson.locales;
const TPL = tokensJson.templates.items;
const catalogs = {
${entries}
};
function catalog(l) { return Object.prototype.hasOwnProperty.call(catalogs, l) ? catalogs[l] : null; }`;

const header = `// GENERATED FILE - do not edit. Source: contracts/reference/resolve.mjs
// source sha256 ${hash}
// Regenerate: node scripts/make-web-resolver.mjs
`;
const body = srcText.slice(0, startAt) + shim + srcText.slice(endAt);
const text = header + body;

if (check) {
  const now = fs.existsSync(out) ? fs.readFileSync(out, 'utf8') : '';
  if (now !== text) {
    console.error('web/src/resolve.generated.js is stale: run node scripts/make-web-resolver.mjs');
    process.exit(1);
  }
  console.log('web resolver in sync with contracts/reference/resolve.mjs (' + hash.slice(0, 12) + ')');
  process.exit(0);
}

fs.writeFileSync(out, text);
console.log('wrote web/src/resolve.generated.js from resolve.mjs (' + hash.slice(0, 12) + '), catalogs: ' + catalogs.join(', '));
