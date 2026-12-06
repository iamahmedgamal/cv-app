# Sample output

Two CVs as the engine prints them, committed so the app can be judged without building it. Both are real engine
output: the same Typst template the app ships (`clean-1`, template hash `44cfd87af537`), compiled by the node/web
build of the same compiler in `engine-pdf/web`, from the app's own Arabic sample case. The text layer is real, so
the files are searchable and copyable, and the Arabic is typeset RTL with the Latin tokens in place.

| file | input | sections | pages |
| --- | --- | --- | --- |
| `cv-full-ar.pdf` | `contracts/corpus/expected/01-ar-experienced.resolved.json` | summary, experience, education, skills, languages, courses | 1 |
| `cv-minimal-ar.pdf` | the same case with only `summary` kept | summary | 1 |

What these are not: not a device render, and not the native `libcvtypst.so` path the app uses on a phone. They are
the reference build of the same template and compiler, which is what the engine's own gates compare against.

Regenerate, from the repository root:

    cd engine-pdf/web && npm ci
    node --input-type=module -e "import fs from 'node:fs'; const { renderPdf } = await import('./engine.mjs'); const full = JSON.parse(fs.readFileSync('../../contracts/corpus/expected/01-ar-experienced.resolved.json','utf8')); fs.writeFileSync('../../docs/samples/cv-full-ar.pdf', (await renderPdf(full)).pdf); const min = structuredClone(full); min.sections = min.sections.filter(s => (s.kind || s.id) === 'summary'); fs.writeFileSync('../../docs/samples/cv-minimal-ar.pdf', (await renderPdf(min)).pdf);"

Both renders are one page at fit level 0 with the page count unstubbed: 59,280 bytes and 42,725 bytes.
