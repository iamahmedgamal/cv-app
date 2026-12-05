# Web template move: 3a92eb78 -> 108bf253 -> fe61c11a -> 44cfd87a

Measured 2026-12-05 with the web engine (Typst WASM), engine-pdf/web/measure-template-move.mjs.

## What moved
- engine-pdf/web/template.typ was 3a92eb78120a (30,774 bytes). The android/ import put contracts 1.0.65's file (108bf253ff6c, 34,029 bytes) only in the Android assets; the web tree was never updated. Accident, not a decision.
- The web tree took 108bf253, then fe61c11aed0a745a65ec60bf6d456ac2edee792648d97298c9fff5145ac9b3ac (39,251 bytes, reads the render block). Direction is always Android asset -> web, byte for byte, then `node lock.mjs`.

## Result
Current template 44cfd87af537 (foot always from the engine input): re-measured, same method, 19 looks x 36 cases x levels 0 to 3 = 2,736 renders, all identical to 108bf253 with no block (the section below was first measured at fe61c11a and gives the same answer). Block vs no-block at 44cfd87a: base 76/76, tokens 40/40, stress 6/6 identical (stress was 0/6 at fe61c11a: footer 4 mm low on multi-page documents). Fixtures are a Python transcription of RenderSnapshot.build, not Kotlin output.

Earlier measurement at fe61c11a:
fe61c11a vs 108bf253, no render block: 19 looks x 36 cases x fit levels 0 to 3 = 2,736 renders, 2,736 identical on the masked normalised digest (page count and pdftotext -bbox hash recorded alongside), 0 errors.

## Why the number can be trusted: the instrument check
The same script on 3a92eb78 vs 108bf253 for sidebar-1: 144 of 144 renders differ, all with different text boxes, none with a different page count. That is the rail contact change (clip-gutter, three dots, rcontact) and it is visible to this method. A method that cannot see a known difference proves nothing when it reports "identical". Run this check before trusting any future "identical".
Also: 2,624 distinct digests across the 2,736 results, so the comparison does not collapse to a constant.

## Method caveat that matters
The PDF /Keywords carries `tpl-<first 12 hex of the template sha256>`. It changes with every template edit, so an unmasked digest differs on every file across two template revisions. normalise-pdf.mjs masks it (a19d5c7). The digest therefore cannot say which template made a file; read /Keywords for that.

## Not covered
- No render block was supplied: only the "block absent falls back to the old expression" branch ran. Block branches were checked on one case (02-en-experienced clean-1 L0, doc-example block) plus refusals for a partial block, schema != 1, a different templateId and an incomplete rail.
- Not an Android render. Not a block produced by RenderSnapshot. Levels were forced, not auto-fitted.
- Earlier 19-look results recorded from this tree were measured at 3a92eb78: history, not parity evidence.
