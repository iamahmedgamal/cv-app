# Test matrix v1.0.3 (lane H owns the runner, everyone runs `npm run check` for data shape)
For each of the 9 corpus cases and each engine (web, android, reference):
1. SCHEMA: input validates against cv.schema.json; resolved output validates against resolved-cv.schema.json.
2. RESOLVE PARITY: Kotlin and TS resolvers equal `expected/*.resolved.json` exactly (deep equal).
3. EXTRACT (v1.0.2): gate = pdf.js and pdftotext -raw only. After Unicode normalisation (strip bidi marks, harakat, NFC), at least 90% of the distinct words of `expected/*.lines.json` are present on each, and every probe token from item 6 (phone, C++, C#, .NET, 25%, dates, email, URL) is present as a whole token in pdf.js. PyMuPDF and pdftotext -layout are INFORMATIONAL: reported, never failing (PyMuPDF orders RTL runs and Arabic-Indic digit runs differently, and doubles tanween on extraction). English and French cases: every line in order on pdf.js and pdftotext -raw. Arabic line order is reported, not gated. Stress cases flagged `stress:true` (very long names): pdf.js gate stays 90%, pdftotext -raw is informational (it splits long shaped Arabic lines into fragments). Promise to users: selectable, searchable, all words present.
4. FONTS: every font in the PDF is embedded and subsetted; no Type 3 text; no fallback font (check pdffonts).
5. VISUAL: render page images at 150 dpi; compare to per-engine goldens (tolerance 1 percent). Review by a human Arabic reader for the first release of each template (lane H prepares contact sheets).
6. BIDI PROBES (must read right in the image and extract right): phone `+20 100 123 4567`, `C++`, `C#`, `.NET`, `25%`, Arabic-Indic digits, `01/2022 – 06/2024`, `مدير حساب Key Account Manager`, URL and email inside Arabic lines.
7. HIDDEN: with a field hidden the value must not appear in extracted text or PDF metadata (toggle-matrix cases).
8. PAGINATION: case 06 (`06-ar-multi-page`, renamed from `06-ar-two-pages` in v1.0.22, it renders 4 pages on template v2.1b) must give 2 or more pages (it is a page-break case, 4 pages is fine), no orphan section title (a section title is never the last line of a page), no split title/subtitle/date block.
9. SIZE/TIME: PDF under 400 KB for case 01; generation time recorded on the target device class (low-end Android, 2 GB RAM).
10. LINKS: email and URL link annotations present (record yes/no per engine).
Reports go to /qa/reports/<date>/<engine>.md with the table of pass/fail per case.

11. EMOJI (v1.0.1): not in the acceptance set. Adversarial emoji cases must only render without crash or layout break; tofu is allowed and not a failure. No emoji font is bundled.
