import { projectForRender } from './project.mjs';
import fs from 'node:fs'; import path from 'node:path'; import url from 'node:url'; import crypto from 'node:crypto';
import { $typst, loadFonts, MemoryAccessModel } from '@myriaddreamin/typst.ts';
import { TypstSnippet } from '@myriaddreamin/typst.ts/contrib/snippet';
const mem = new MemoryAccessModel();
const here = path.dirname(url.fileURLToPath(import.meta.url));
// The Node reference engine runs the SAME compiler as the web build: Typst WASM with the font bundle passed as bytes. It cannot see host fonts.
const tplPath = path.join(here, 'template.typ');
const tpl = fs.readFileSync(tplPath, 'utf8');
export const templateHash = crypto.createHash('sha256').update(tpl).digest('hex');
// A distributed template.typ ships with template.typ.sha256. A mismatch means the template was edited after release: hard failure.
const lockPath = tplPath + '.sha256';
if (process.env.TEMPLATE_ALLOW_UNLOCKED !== '1') {
  if (!fs.existsSync(lockPath)) throw new Error('template.typ.sha256 missing: run "node lock.mjs" to bless this template');
  const locked = fs.readFileSync(lockPath, 'utf8').trim();
  if (locked !== templateHash) throw new Error(`template.typ hash ${templateHash.slice(0,12)} != locked ${locked.slice(0,12)}: refusing to render a stale or edited template`);
}
// Font bundle: the pdf fonts named in fonts.lock.json. Absent bundle, missing file or sha256 mismatch = FontBundleError, no PDF.
export class FontBundleError extends Error { constructor(m) { super(m + ' (refusing to render: the PDF must be built only from the pdf font set in fonts.lock.json)'); this.name = 'FontBundleError'; } }
const fontCandidates = [process.env.CV_FONTS_DIR, path.join(here, 'fonts-pdf'), path.join(here, '../../contracts/fonts-pdf')].filter(Boolean);
if (process.env.CV_FONTS_DIR && !fs.existsSync(process.env.CV_FONTS_DIR)) throw new FontBundleError('CV_FONTS_DIR is set to ' + process.env.CV_FONTS_DIR + ', which does not exist');
const fontsDir = fontCandidates.find(d => fs.existsSync(d));
if (!fontsDir) throw new FontBundleError('font bundle directory not found, looked in ' + fontCandidates.join(', '));
const lockCandidates = [path.join(fontsDir, '..', 'fonts.lock.json'), path.join(here, 'fonts.lock.json')];
const fontsLockPath = lockCandidates.find(f => fs.existsSync(f));
if (!fontsLockPath) throw new FontBundleError('fonts.lock.json not found, looked in ' + lockCandidates.join(', '));
const pdfFonts = JSON.parse(fs.readFileSync(fontsLockPath, 'utf8')).pdf.fonts;
const fontBytes = pdfFonts.map(f => { const p = path.join(fontsDir, f.file); if (!fs.existsSync(p)) throw new FontBundleError(f.file + ' missing in ' + fontsDir);
  const b = fs.readFileSync(p); const h = crypto.createHash('sha256').update(b).digest('hex'); if (h !== f.sha256) throw new FontBundleError(f.file + ' sha256 ' + h.slice(0, 12) + ' != locked ' + f.sha256.slice(0, 12)); return b; });
const allowedFontNames = new Set(pdfFonts.map(f => f.file.replace('.ttf', '')));
const wasmPath = path.join(here, 'node_modules/@myriaddreamin/typst-ts-web-compiler/pkg/typst_ts_web_compiler_bg.wasm');
$typst.setCompilerInitOptions({ getModule: () => ({ module_or_path: fs.readFileSync(wasmPath) }), beforeBuild: [loadFonts(fontBytes.map(b => new Uint8Array(b)), { assets: false }), ...TypstSnippet.withAccessModel(mem).provides] });
// Belt and braces: with no host fonts this never fires. Any embedded font outside the bundle is a refusal.
const checkFonts = pdf => { const names = new Set([...Buffer.from(pdf).toString('latin1').matchAll(/\/BaseFont\s*\/(?:[A-Z]{6}\+)?([A-Za-z0-9\-]+)/g)].map(m => m[1]));
  for (const n of names) if (!allowedFontNames.has(n)) throw new FontBundleError('the compiler embedded ' + n + ', which is not in the pdf font set'); };
// Code points covered by the bundle (cmap formats 4 and 12), to name characters that will show as a missing glyph. User content: a warning, never a refusal.
const coverage = fontBytes.map(b => { const dv = new DataView(b.buffer, b.byteOffset, b.byteLength); const n = dv.getUint16(4); let cm = 0;
  for (let i = 0; i < n; i++) if (String.fromCharCode(dv.getUint8(12 + i * 16), dv.getUint8(13 + i * 16), dv.getUint8(14 + i * 16), dv.getUint8(15 + i * 16)) === 'cmap') cm = dv.getUint32(12 + i * 16 + 8);
  const ranges = []; const nt = dv.getUint16(cm + 2);
  for (let i = 0; i < nt; i++) { const off = cm + dv.getUint32(cm + 4 + i * 8 + 4); const fmt = dv.getUint16(off);
    if (fmt === 4) { const sc = dv.getUint16(off + 6) / 2; const e = off + 14, st = e + sc * 2 + 2; for (let k = 0; k < sc; k++) ranges.push([dv.getUint16(st + k * 2), dv.getUint16(e + k * 2)]); }
    else if (fmt === 12) { const g = dv.getUint32(off + 12); for (let k = 0; k < g; k++) ranges.push([dv.getUint32(off + 16 + k * 12), dv.getUint32(off + 20 + k * 12)]); } }
  return ranges; });
const covered = cp => coverage.some(rs => rs.some(([a, z]) => cp >= a && cp <= z));
const IGNORABLE = cp => cp <= 0x20 || (cp >= 0x7f && cp <= 0xa0) || cp === 0xad || (cp >= 0x200b && cp <= 0x200f) || (cp >= 0x202a && cp <= 0x202e) || (cp >= 0x2060 && cp <= 0x206f) || (cp >= 0xfe00 && cp <= 0xfe0f) || cp === 0xfeff || cp === 0x640;
export function uncoveredChars(resolved) { const out = new Set(); const walk = o => { if (typeof o === 'string') { for (const ch of o) { const cp = ch.codePointAt(0); if (!IGNORABLE(cp) && !covered(cp)) out.add(ch); } } else if (o && typeof o === 'object') for (const v of Object.values(o)) walk(v); };
  walk([resolved.header, resolved.sections]); return [...out]; }
// Typst writes /MarkInfo <</Marked true /Suspects false>>. That is valid (false is the default), but poppler up to 25.11 prints
// "Syntax Error: Suspects object is wrong type (boolean)" for it, and poppler-based pipelines can reject the file.
// Blank the 15 bytes with spaces: same length, so every xref offset stays valid; absent key means false. Every engine must do this.
export const stripSuspects = pdf => { const b = Buffer.from(pdf); const needle = Buffer.from('/Suspects false'); let n = 0, i = 0;
  while ((i = b.indexOf(needle, i)) !== -1) { b.fill(0x20, i, i + needle.length); i += needle.length; n++; }
  if (n > 1) throw new Error('unexpected: /Suspects false found ' + n + ' times'); return new Uint8Array(b.buffer, b.byteOffset, b.length); };
const pages = pdf => (Buffer.from(pdf).toString('latin1').match(/\/Type\s*\/Page[^s]/g) || []).length;
// Sidebar rail budget (contracts 1.0.57 section 16): the rail is a fixed 58 mm block on page 1 and cannot flow to
// page 2, so its size is decided from the data before layout. Same constants as template.typ. Past the budget the
// renderer prints the skills and languages in the main column and keeps the contacts in the rail; nothing is dropped.
const RAIL_CPL = 29, RAIL_MAX_LINES = 48;
const SIDEBAR = new Set(['sidebar-1', 'sidebarcolour-1']);
const plain = l => (l.runs || []).map(r => r.text).join('');
export function railEstimate(resolved) {
  if (!SIDEBAR.has(resolved.templateId)) return { lines: 0, overflow: false };
  let n = 0;
  for (const c of (resolved.header && resolved.header.contacts) || []) n += Math.max(1, Math.ceil(plain(c).length / RAIL_CPL));
  for (const s of resolved.sections || []) if (s.kind === 'skills' || s.kind === 'languages') {
    n += 2;
    for (const it of s.items || []) for (const l of it.lines || []) n += Math.max(1, Math.ceil(plain(l).length / RAIL_CPL));
  }
  if (resolved.header && resolved.header.photo) n += 8;
  return { lines: n, overflow: n > RAIL_MAX_LINES };
}
// Fit rule as a pure function over the per-level page counts. pagesByLevel[0] is natural.
// First level (1..3) at or below target wins; otherwise the level with the fewest pages STRICTLY below natural (lowest level on ties); otherwise level 0.
export function chooseFit(pagesByLevel, target) {
  const natural = pagesByLevel[0];
  if (natural <= target) return { level: 0, reached: true };
  for (let l = 1; l < pagesByLevel.length; l++) if (pagesByLevel[l] <= target) return { level: l, reached: true };
  let best = 0; for (let l = 1; l < pagesByLevel.length; l++) if (pagesByLevel[l] < natural && (best === 0 ? true : pagesByLevel[l] < pagesByLevel[best])) best = l;
  return { level: best, reached: false };
}
// Probe: page count for each fit level 0..3, no final PDF kept. Verifies the rule level by level.
export async function probeFit(resolved, { target = 1 } = {}) {
  const data = JSON.stringify(projectForRender(resolved)); const levels = []; for (const l of [0, 1, 2, 3]) levels.push({ level: l, pageCount: pages(await compile(data, l)) });
  const pick = chooseFit(levels.map(x => x.pageCount), target);
  return { target, natural: levels[0].pageCount, levels: levels.map(x => ({ ...x, reached: x.pageCount <= target })), chosen: pick.level, fitReached: pick.reached };
}
// Two passes: a CV that fits one page gets the bottom margin of a plain page (no footer, no reserved strip); only a CV of 2+ pages is re-typeset with the footer strip reserved.
const compile1 = async (data, level, foot, ex = {}) => { const pdf = await $typst.pdf({ mainContent: tpl, inputs: { data, level: String(level), foot: String(foot), tplhash: templateHash.slice(0, 12), ...ex } }); checkFonts(pdf); return stripSuspects(pdf); };
const compile = async (data, level, ex = {}) => { const a = await compile1(data, level, 0, ex); return pages(a) > 1 ? compile1(data, level, 1, ex) : a; };
// resolved: resolved-cv JSON object. fit: 'none' | 'auto'. target: max pages for auto (default 1).
// Returns { pdf, pageCount, fitLevel, fitReached, naturalPages, uncoveredChars }. uncoveredChars lists characters no bundled font covers: they show as a missing glyph
// (the text layer keeps them); it is a warning for the interface, never a refusal.
async function renderCore(resolved, { fit = 'none', target = 1 } = {}, ex = {}) {
  const data = JSON.stringify(projectForRender(resolved)); const mk = async level => { const pdf = await compile(data, level, ex); return { pdf, pageCount: pages(pdf), fitLevel: level }; };
  // A document that carries a render block renders at the fit level the block was measured at (same rule as Engine.kt: stored level, else 0),
  // so an export never re-derives its stored values at level 0. An auto sweep still starts at 0 and probes 1..3; the template applies the stored
  // values only at the level they were computed for. Read the level only: the block itself goes to the template unchanged, no validation here.
  const stored = Number.isInteger(Number(resolved && resolved.render && resolved.render.fitLevel)) && resolved.render.fitLevel !== null && resolved.render.fitLevel !== '' ? Number(resolved.render.fitLevel) : null;
  const warn = uncoveredChars(resolved); const natural = await mk(fit === 'auto' ? 0 : (stored ?? 0));
  const rail = railEstimate(resolved);
  if (fit !== 'auto') return { ...natural, fitReached: natural.pageCount <= target, naturalPages: natural.pageCount, uncoveredChars: warn, railOverflow: rail.overflow, railLines: rail.lines };
  const runs = [natural]; for (let l = 1; l <= 3; l++) runs.push(await mk(l));
  const pick = chooseFit(runs.map(r => r.pageCount), target);
  return { ...runs[pick.level], fitReached: pick.reached, naturalPages: natural.pageCount, uncoveredChars: warn, railOverflow: rail.overflow, railLines: rail.lines };
}
// two locales in one call: resolvedByLocale = { ar: resolvedAr, en: resolvedEn }
export async function renderPair(resolvedByLocale, opts) { const out = {}; for (const [l, r] of Object.entries(resolvedByLocale)) out[l] = await renderPdf(r, opts); return out; }
// One render at one explicit fit level (0..3), no fit logic. Used by native-parity.mjs as the reference for a native build.
export async function renderLevel(resolved, level) { const pdf = await compile(JSON.stringify(projectForRender(resolved)), level); return { pdf, pageCount: pages(pdf) }; }

// Photo (optional, off by default). opts.photo = { bytes: Uint8Array, format: 'jpg'|'png'|'webp' } is the image the CV's header.photo blob ref points to; the image is never in the text layer.
// RULE: a photo never adds a page. The CV is typeset without the photo first; with it, the page count must be the same. If not, the photo shrinks step by step down to 14 mm,
// and if it still adds a page it is dropped and photoDropped is returned so the interface can say so. Returns { photoShown, photoSizeMm, photoDropped }.
export async function renderPdf(resolved, opts = {}) {
  const { photo, ...core } = opts; const ref = resolved.header && resolved.header.photo;
  if (!photo || !ref) return { ...(await renderCore(resolved, core)), photoShown: false, photoSizeMm: null, photoDropped: false };
  const base = await renderCore(resolved, core); await $typst.mapShadow('/photo.img', new Uint8Array(photo.bytes));
  const def = (resolved.style && resolved.style.photoSizeMm) || photoDefaultMm(resolved.templateId); const shape = (resolved.style && resolved.style.photoShape) || 'default';
  for (const size of [def, def - 3, def - 6, 14].filter((s, i, a) => s >= 14 && a.indexOf(s) === i)) {
    const r = await renderCore(resolved, core, { photo: '1', psize: String(size), pshape: shape });
    if (r.pageCount <= base.pageCount && r.fitLevel === base.fitLevel) return { ...r, photoShown: true, photoSizeMm: size, photoDropped: false };
  }
  return { ...base, photoShown: false, photoSizeMm: null, photoDropped: true };
}
// Per-look photo default, from contracts/tokens.json templates.<id>.photo.sizeMm. The single 22 mm constant that used
// to live here is why institutional-1 silently rendered at 22 mm while the photo contract said 20 mm. A look with no
// entry here falls back to 22 mm, and photosize.mjs fails if this map and tokens.json disagree.
const PHOTO_DEFAULT_MM = 22;
const PHOTO_MM = {
  'clean-1': 22, 'sidebar-1': 26, 'band-1': 24, 'timeline-1': 20, 'minimal-1': 18, 'executive-1': 24,
  'creative-1': 24, 'compact-1': 18, 'classic-1': 20, 'institutional-1': 20, 'organised-1': 20,
  'bandcolour-1': 24, 'sidebarcolour-1': 26, 'boldheaders-1': 20, 'twotone-1': 22, 'magazine-1': 22,
  'cards-1': 20, 'tabular-1': 20, 'marker-1': 20, 'framed-1': 22,
};
export const photoDefaultMm = tpl => PHOTO_MM[tpl] ?? PHOTO_DEFAULT_MM;
