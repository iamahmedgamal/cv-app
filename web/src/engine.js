import { projectForRender } from '../../engine-pdf/web/project.mjs';
// The engine: the same template.typ and the same fonts the Android app compiles, run through the Typst WebAssembly
// compiler in the browser.
//
// Two outputs, one source of truth. The preview is the vector artifact drawn into canvases, so it renders on a phone
// where an embedded PDF would just offer a download. The file the user downloads is compiled from the same resolved
// document and the same template, so the page breaks they saw are the page breaks they get.
import { serialQueue } from './serial.js';
import { createTypstCompiler } from '@myriaddreamin/typst.ts/compiler';
import { createTypstRenderer, loadFonts } from '@myriaddreamin/typst.ts';
import rendererWasmUrl from '@myriaddreamin/typst-ts-renderer/pkg/typst_ts_renderer_bg.wasm?url';

const FONT_FILES = [
  'NotoNaskhArabic-Regular.ttf',
  'NotoNaskhArabic-Bold.ttf',
  'NotoSans-Regular.ttf',
  'NotoSans-Bold.ttf',
  'NotoEmoji-Regular.ttf',
];

const base = import.meta.env.BASE_URL;

// Only the five contract fonts load, from this origin: typst.ts otherwise preloads its default text fonts from a
// CDN, which broke the editor offline and contradicted the on-device promise.
// The compiler wasm ships gzipped: 27 MiB raw is over the host's per-file limit, 11 MiB gzipped is not. If the host
// already served it with Content-Encoding: gzip the browser has decompressed it, so the header decides.
async function loadCompilerModule() {
  const res = await fetch(`${base}typst-compiler.wasm.gz`);
  if (!res.ok) throw new Error(`compiler wasm ${res.status}`);
  const encoded = (res.headers.get('content-encoding') || '').toLowerCase().includes('gzip');
  if (encoded) return new Uint8Array(await res.arrayBuffer());
  const stream = res.body.pipeThrough(new DecompressionStream('gzip'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}
const fontUrls = FONT_FILES.map(f => `${base}fonts/${f}`);

const FORMAT_VECTOR = 0;
const FORMAT_PDF = 1;

let ready = null;

function build() {
  return (async () => {
    const res = await fetch(`${base}template.typ`);
    if (!res.ok) throw new Error(`template.typ ${res.status}`);
    const bytes = await res.arrayBuffer();
    const source = new TextDecoder().decode(bytes);
    const hash = await crypto.subtle.digest("SHA-256", bytes);
    const templateHash = Array.from(new Uint8Array(hash), b=>b.toString(16).padStart(2,"0")).join("").slice(0,12);
    const compiler = createTypstCompiler();
    await compiler.init({ getModule: () => loadCompilerModule(), beforeBuild: [loadFonts(fontUrls, { assets: false })] });
    compiler.addSource('/template.typ', source);
    const renderer = createTypstRenderer();
    await renderer.init({ getModule: () => rendererWasmUrl });
    return { compiler, renderer, templateHash };
  })();
}

export function warmUp() {
  if (!ready) ready = build().catch(err => { ready = null; throw err; });
  return ready;
}

// The template draws the photo from a file at /photo.img and only when sys.inputs.photo is "1" (the resolver decides
// visibility in header.photo). A data URL in the document is decoded and mounted as that file; anything else, such as
// the app's own blob: reference, leaves the template with no photo rather than a broken image.
function photoBytes(resolved) {
  const p = resolved && resolved.header && resolved.header.photo;
  if (typeof p !== 'string' || !p.startsWith('data:image/')) return null;
  const bin = atob(p.slice(p.indexOf(',') + 1));
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

// Photo size is a property of the look, not one number for every look: contracts/tokens.json gives each template its own
// sizeMm (this map mirrors it, and engine.mjs keeps the same table), and a photo never adds a page. So the document is
// laid out without the photo first, then the photo is tried at the look's own size and shrunk until it costs no page,
// exactly as the app's engine does. Printing every look at a flat 22 mm was why the same CV came out at two sizes.
const PHOTO_DEFAULT_MM = 22;
const PHOTO_MM = {
  'clean-1': 22, 'sidebar-1': 26, 'band-1': 24, 'timeline-1': 20, 'minimal-1': 18, 'executive-1': 24,
  'creative-1': 24, 'compact-1': 18, 'classic-1': 20, 'institutional-1': 20, 'organised-1': 20,
  'bandcolour-1': 24, 'sidebarcolour-1': 26, 'boldheaders-1': 20, 'twotone-1': 22, 'magazine-1': 22,
  'cards-1': 20, 'tabular-1': 20, 'marker-1': 20, 'framed-1': 22,
};
const photoDefaultMm = tpl => PHOTO_MM[tpl] ?? PHOTO_DEFAULT_MM;

// The sizes to try, largest first: the look's own size, then three millimetres down twice, then the 14 mm floor.
function photoSizes(resolved, photo) {
  if (!photo) return [];
  const def = (resolved.style && resolved.style.photoSizeMm) || photoDefaultMm(resolved.templateId);
  const shape = (resolved.style && resolved.style.photoShape) || 'default';
  return [def, def - 3, def - 6, 14]
    .filter((s, i, a) => s >= 14 && a.indexOf(s) === i)
    .map(sizeMm => ({ bytes: photo, sizeMm, shape }));
}

async function compile(compiler, data, level, foot, format, photo, templateHash) {
  try {
    if (photo) compiler.mapShadow('/photo.img', photo.bytes);
    else compiler.unmapShadow('/photo.img');
  } catch {
    /* nothing mounted to unmount */
  }
  const out = await compiler.compile({
    mainFilePath: '/template.typ',
    root: '/',
    inputs: {
      data, tplhash: templateHash, level: String(level), foot: String(foot), photo: photo ? '1' : '0',
      psize: String(photo ? photo.sizeMm : PHOTO_DEFAULT_MM), pshape: photo ? photo.shape : 'default',
    },
    format,
    diagnostics: 'unix',
  });
  if (out.hasError) throw new Error(String(out.diagnostics));
  return out.result;
}

async function draw(renderer, container, artifactContent) {
  container.replaceChildren();
  await renderer.renderToCanvas({ container, pixelPerPt: 2, backgroundColor: '#ffffff', artifactContent });
  return container.querySelectorAll('canvas').length;
}

// The footer strip is a render-time decision, exactly as the app does it: lay the document out without it, and only
// when it runs to two pages or more lay it out again with the strip.
// The fit rule is the app's (engine.mjs chooseFit / Kotlin FitParityTest): the natural layout wins when it already
// fits, otherwise the first tighter level that fits, and when none fits, the tightest level that helped at all.
const exclusive = serialQueue();
export function preview(resolved, container, options = {}) {
  return exclusive(() => previewExclusive(resolved, container, options));
}
async function previewExclusive(resolved, container, { target = 1 } = {}) {
  const { compiler, renderer, templateHash } = await warmUp();
  const data = JSON.stringify(projectForRender(resolved));
  const photo = photoBytes(resolved);
  const countAt = async (level, p = null) => {
    const probe = document.createElement('div');
    probe.style.cssText = 'position:absolute;left:-9999px;top:0;width:600px;visibility:hidden';
    document.body.append(probe);
    try {
      let count = await draw(renderer, probe, await compile(compiler, data, level, 0, FORMAT_VECTOR, p, templateHash));
      if (count > 1) count = await draw(renderer, probe, await compile(compiler, data, level, 1, FORMAT_VECTOR, p, templateHash));
      return count;
    } finally {
      probe.remove();
    }
  };

  const natural = await countAt(0);
  let pick = { level: 0, reached: natural <= target };
  if (!pick.reached) {
    let best = 0;
    let bestPages = natural;
    for (let level = 1; level <= 3; level++) {
      const pages = await countAt(level);
      if (pages <= target) { pick = { level, reached: true }; break; }
      if (pages < bestPages) { best = level; bestPages = pages; }
    }
    if (!pick.reached) pick = { level: best, reached: false };
  }

  // the fit level was chosen on the text alone; the photo then takes the largest size that keeps that page count
  const bare = pick.level === 0 ? natural : await countAt(pick.level);
  let chosen = null;
  for (const p of photoSizes(resolved, photo)) {
    if ((await countAt(pick.level, p)) <= bare) { chosen = p; break; }
  }
  let pages = await draw(renderer, container, await compile(compiler, data, pick.level, 0, FORMAT_VECTOR, chosen, templateHash));
  if (pages > 1) pages = await draw(renderer, container, await compile(compiler, data, pick.level, 1, FORMAT_VECTOR, chosen, templateHash));
  return { pages, level: pick.level, reached: pages <= target, natural, target, photoSizeMm: chosen ? chosen.sizeMm : null };
}

export function pdf(resolved, options = {}) {
  return exclusive(() => pdfExclusive(resolved, options));
}
async function pdfExclusive(resolved, { level = 0 } = {}) {
  const { compiler, templateHash } = await warmUp();
  const data = JSON.stringify(projectForRender(resolved));
  const photo = photoBytes(resolved);
  const pageCount = (b) => (new TextDecoder('latin1').decode(b).match(/\/Type\s*\/Page[^s]/g) || []).length;
  const withFooter = async (photoCandidate) => {
    const first = await compile(compiler, data, level, 0, FORMAT_PDF, photoCandidate, templateHash);
    return pageCount(first) > 1
      ? compile(compiler, data, level, 1, FORMAT_PDF, photoCandidate, templateHash)
      : first;
  };
  let bytes = await withFooter(null);
  const bare = pageCount(bytes);
  for (const p of photoSizes(resolved, photo)) {
    const candidate = await withFooter(p);
    // Count the final footer-aware output, not the provisional pass.
    if (pageCount(candidate) <= bare) { bytes = candidate; break; }
  }
  return bytes;
}
