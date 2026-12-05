# parity-cases (lane H, issue 007 coverage)

Four term strings the architect asked to cover in Kotlin/TS parity. Each case is a full CV doc that puts the
term in an Arabic title, an Arabic degree line and a skills entry, so the run merge is exercised in RTL context.

| case | term | reference runs of the title line |
|---|---|---|
| T01-number-range | 2022-2024 | مدير مشروع \| 2022-2024{isolate} |
| T02-latin-term-number | ASP.NET Core 8.0 | مطور \| ASP.NET Core 8.0{isolate} |
| T03-ratio | 3.5/4.0 | بكالوريوس \| 3.5/4.0{isolate} |
| T04-degree-honours | B.Sc. (Hons) | B.Sc. (Hons){isolate} \| بكالوريوس |

`expected/` is produced by the reference resolver in CONTRACTS (v1.0.3), validated against
cv.schema.json and resolved-cv.schema.json. Rebuild with `CONTRACTS=... node build-parity-cases.mjs`.

Run an implementation against them:

    node parity.mjs --impl kotlin=DIR --impl ts=DIR --cases parity-cases/cases --expected parity-cases/expected

DIR must hold `<case>.resolved.json` for each case, written by that implementation. These cases are not part of
the render matrix (no PDFs), so they do not affect run.mjs.
