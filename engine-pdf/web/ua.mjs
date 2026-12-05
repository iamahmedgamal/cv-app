import fs from 'node:fs'; import path from 'node:path'; import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { NodeCompiler, PdfStandard } = require('@myriaddreamin/typst-ts-node-compiler');
const root = '/downloads/cvapp/contracts/corpus/expected';
const tpl = fs.readFileSync('clean-1.typ', 'utf8');
const compiler = NodeCompiler.create({ workspace: process.cwd(), fontArgs: [{ fontPaths: ['/usr/share/fonts/truetype/noto'] }] });
fs.mkdirSync('out-ua', { recursive: true });
for (const f of fs.readdirSync(root).filter(x => x.endsWith('.resolved.json')).sort()) {
  const data = fs.readFileSync(path.join(root, f), 'utf8');
  const id = f.replace('.resolved.json','');
  try {
    const pdf = compiler.pdf({ mainFileContent: tpl, inputs: { data }, pdfStandard: PdfStandard.UA_1 });
    fs.writeFileSync(`out-ua/${id}.pdf`, pdf);
    console.log(id, 'ok', pdf.length);
  } catch (e) { console.log(id, 'FAIL', String(e).slice(0,300)); }
}
