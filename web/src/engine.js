// The engine: the same template.typ and the same fonts the Android app compiles, run through the Typst WebAssembly
// compiler in the browser.
//
// Two outputs, one source of truth. The preview is the vector artifact drawn into canvases, so it renders on a phone
// where an embedded PDF would just offer a download. The file the user downloads is compiled from the same resolved
// document and the same template, so the page breaks they saw are the page breaks they get.
import { createTypstCompiler } from '@myriaddreamin/typst.ts/compiler';
import { createTypstRenderer, loadFonts } from '@myriaddreamin/typst.ts';
import compilerWasmUrl from '@myriaddreamin/typst-ts-web-compiler/pkg/typst_ts_web_compiler_bg.wasm?url';
import rendererWasmUrl from '@myriaddreamin/typst-ts-renderer/pkg/typst_ts_renderer_bg.wasm?url';

const FONT_FILES = [
  'NotoNaskhArabic-Regular.ttf',
  'NotoNaskhArabic-Bold.ttf',
  'NotoSans-Regular.ttf',
  'NotoSans-Bold.ttf',
  'NotoEmoji-Regular.ttf',
];

const base = import.meta.env.BASE_URL;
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
    await compiler.init({ getModule: () => compilerWasmUrl, beforeBuild: [loadFonts(fontUrls)] });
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

async function compile(compiler, data, level, foot, format) {
  const out = await compiler.compile({
    mainFilePath: '/template.typ',
    root: '/',
    inputs: { data, level: String(level), foot: String(foot) },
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

export async function preview(resolved, container, { level = 0 } = {}) {
  const { compiler, renderer } = await warmUp();
  const { data, vector } = await layout(compiler, renderer, resolved, level);
  let pages = await draw(renderer, container, vector);
  if (pages > 1) {
    const withFooter = await compile(compiler, data, level, 1, FORMAT_VECTOR);
    pages = await draw(renderer, container, withFooter);
  }
  return { pages };
}

export async function pdf(resolved, { level = 0 } = {}) {
  const { compiler } = await warmUp();
  const data = JSON.stringify(resolved);
  let bytes = await compile(compiler, data, level, 0, FORMAT_PDF);
  const text = new TextDecoder('latin1').decode(bytes);
  const pages = (text.match(/\/Type\s*\/Page[^s]/g) || []).length;
  if (pages > 1) bytes = await compile(compiler, data, level, 1, FORMAT_PDF);
  return bytes;
}
