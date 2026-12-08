// The engine: the same template.typ and the same fonts the Android app compiles, run through the Typst WebAssembly
// compiler in the browser.
//
// Two outputs, one source of truth. The preview is the vector artifact drawn into canvases, so it renders on a phone
// where an embedded PDF would just offer a download. The file the user downloads is compiled from the same resolved
// document and the same template, so the page breaks they saw are the page breaks they get.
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
    const source = await res.text();
    const compiler = createTypstCompiler();
    await compiler.init({ getModule: () => loadCompilerModule(), beforeBuild: [loadFonts(fontUrls)] });
    compiler.addSource('/template.typ', source);
    const renderer = createTypstRenderer();
    await renderer.init({ getModule: () => rendererWasmUrl });
    return { compiler, renderer };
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

async function compile(compiler, data, level, foot, format, photo) {
  try {
    if (photo) compiler.mapShadow('/photo.img', photo);
    else compiler.unmapShadow('/photo.img');
  } catch {
    /* nothing mounted to unmount */
  }
  const out = await compiler.compile({
    mainFilePath: '/template.typ',
    root: '/',
    inputs: { data, level: String(level), foot: String(foot), photo: photo ? '1' : '0' },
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
async function layout(compiler, renderer, resolved, level) {
  const data = JSON.stringify(resolved);
  let vector = await compile(compiler, data, level, 0, FORMAT_VECTOR);
  return { data, vector };
}

// The fit rule is the app's (engine.mjs chooseFit / Kotlin FitParityTest): the natural layout wins when it already
// fits, otherwise the first tighter level that fits, and when none fits, the tightest level that helped at all.
export async function preview(resolved, container, { target = 1 } = {}) {
  const { compiler, renderer } = await warmUp();
  const data = JSON.stringify(resolved);
  const photo = photoBytes(resolved);
  const countAt = async (level) => {
    const probe = document.createElement('div');
    probe.style.cssText = 'position:absolute;left:-9999px;top:0;width:600px;visibility:hidden';
    document.body.append(probe);
    try {
      return await draw(renderer, probe, await compile(compiler, data, level, 0, FORMAT_VECTOR, photo));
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

  let pages = await draw(renderer, container, await compile(compiler, data, pick.level, 0, FORMAT_VECTOR, photo));
  if (pages > 1) pages = await draw(renderer, container, await compile(compiler, data, pick.level, 1, FORMAT_VECTOR, photo));
  return { pages, level: pick.level, reached: pick.reached, natural, target };
}

export async function pdf(resolved, { level = 0 } = {}) {
  const { compiler } = await warmUp();
  const data = JSON.stringify(resolved);
  const photo = photoBytes(resolved);
  let bytes = await compile(compiler, data, level, 0, FORMAT_PDF, photo);
  const text = new TextDecoder('latin1').decode(bytes);
  const pages = (text.match(/\/Type\s*\/Page[^s]/g) || []).length;
  if (pages > 1) bytes = await compile(compiler, data, level, 1, FORMAT_PDF, photo);
  return bytes;
}
