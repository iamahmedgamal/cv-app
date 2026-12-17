# The importer loses a standalone waw, and where that happens

Written after a wrong conclusion was caught. Recorded so the next run starts from evidence instead of from the argument.

## What is true

Our exported PDF carries every letter. Four extractors that are not ours read the file and all four find the waw:

| tool | what it returns for the summary line |
|---|---|
| poppler `pdftotext` | `Orange Egypt و Vodafone`, `و SQL و CRM` |
| mupdf `mutool draw -F txt` | `وCRM`, `تجاوز هدف المبيعات الشهري بنسبة 130%` |
| `pypdf` | the same, with the bidi marks around the waw |
| Apache PDFBox 2.0.30 (what pdfbox-android is ported from) | `Orange Egypt و Vodafone`, `وSQL … وCRM` |

pdf.js, the extractor the web importer uses, returns nothing for that glyph. On page 1 of
`01-ar-experienced.pdf` it returns 9 items containing a waw and every one is inside a word
(سنوات، يونيو، مليون، مندوب، بكالوريوس، الدورات، التفاوض، مايو). Nothing sits between the two Latin
runs at any y.

So: the Android path is fine on content (ordering still needs the assembler), the web path loses a
letter before the assembler ever sees it.

## The size of the loss

Characters on page 1 after stripping spaces and directional controls, same file, five readers:

| reader | characters |
|---|---|
| mupdf `mutool` | 623 |
| poppler `pdftotext` | 621 |
| `pypdf` | 618 |
| Apache PDFBox 2.0.30 | 618 |
| **pdf.js** (the web importer) | **612** |

Nine characters short of poppler, on a 621-character page. So it is not one letter: it is every letter
that shares a run with a directional control.

## The rule

`pypdf` returns 279 chunks for the page. 103 of them carry a directional formatting character, and six
of those 103 also carry an Arabic letter, all six identical: `"و\u2066"`, a waw followed by a
left-to-right isolate. pdf.js returns **zero** items containing any directional control and **zero**
standalone waws. So pdf.js drops the run that carries the control, and when that run also carries a
letter the letter goes with it. Nine characters lost on this page is consistent with six waws plus a
few more from the same class.

That is the rule, and it is pdf.js's, not ours: it strips the directional characters correctly and
loses the text they were attached to. It is not an option we can set; `disableNormalization` does not
change it, and a 5.x build of pdf.js returns the same 222 items and the same nine waw-bearing items as
4.10.38.

## What the file says about that letter

From `pypdf`'s chunk visitor, the standalone waw is its own text run:

```
'و\u2066'   /SZKHFI+NotoNaskhArabic-Regular   /Type0   /Identity-H
```

A waw followed by U+2066 (left-to-right isolate), in the Arabic regular font, not the Latin one that
carries `Vodafone` and `Orange`.

## What has been ruled out

- Not a missing glyph mapping: the ToUnicode CMap of that font has 62 entries and one of them maps a
  waw (`SZKHFI+NotoNaskhArabic-Regular`, and the bold Arabic font likewise). The Latin fonts map none.
- Not an option: `getTextContent` with default, `disableNormalization`, `disableCombineTextItems` and
  `includeMarkedContent` all return zero standalone waws (222, 222, 222 and 1068 items).
- Not a marked-content artefact: with marked content included, the only item between x 280 and 305 on
  that baseline is `Orange`.

## The next experiment

`page.getOperatorList()` gives 253 showText operations on the page while `getTextContent()` returns
222 items, so pdf.js drops or merges 31 runs. The question is what is special about this one: its
text rendering mode, its text matrix, or the fact that the run's only letter is followed by a
directional isolate. Dump the operator list around that x with the font and the render mode, and
compare against a run pdf.js does keep. Do not change the extractor until that answers it.

## The patch, and why it is not small

Time-boxed look at pdf.js's own code, same evening. The text a caller sees is assembled in the worker
(`pdf.worker.mjs`): each text run becomes a chunk, `runBidiTransform` joins the chunk's strings and hands them to
`bidi()`, and the result becomes one item. The drop is inside that worker-side assembly, before any string reaches the
API, so a fix means patching `pdf.worker.mjs` itself, keeping the patch applied through every install, and a test that
fails loudly when the patch disappears. That is a fork in practice, and a fork of the extractor every import depends on
is not something to start without a decision and daylight.

What we shipped instead is the floor: the assembler notices the hole the missing run leaves, and the import sheet marks
any row taken from a line with a hole as one to check, with the raw source line beside it.

## Why it matters, and the floor

Nobody can hit this today: nothing is deployed. The person it would mislead is the user, in a review
sheet that shows a mangled line as if the file said it. If the font work does not produce a real fix
quickly, the fallback is a check that compares what came out against a second extractor and warns on
the review sheet when they disagree. That is not a fix, but it is honest.

## What it was, and the fix

The experiment above answers it. `getOperatorList()` on page 1 of `01-ar-experienced.pdf` carries the
standalone waw as its own `showText`: one glyph whose ToUnicode mapping is two characters,
`U+0648 U+2066` (waw, then a left-to-right isolate). The operator list has it; `getTextContent()`
does not. So the drop is in pdf.js's text-content layer, not in the PDF and not in our assembler.

pdf.js classifies each glyph with `getCharUnicodeCategory`, whose format-mark test is
`^(\s)|(\p{Mn})|(\p{Cf})$`. The third alternative is anchored at the **end** of the string, so a glyph
that maps to a letter followed by an isolate counts as a format mark, and `getTextContent` skips the
whole glyph: the letter leaves with the mark. Upstream files: `src/core/unicode.js`
(`SpecialCharRegExp`) and `src/core/evaluator.js` (`getTextContent`, the `isInvisibleFormatMark`
branch).

Two halves to the fix, and the second one only showed up by measuring:

1. A glyph whose text is longer than one character keeps its letters: strip the format characters out
   of it and skip only what is left empty.
2. A glyph that *is* a format mark is no longer skipped either. Skipping it also skips its cursor
   advance, so the next glyph starts further from the last drawn position than pdf.js allows, pdf.js
   decides that glyph is "not in page", and drops it too. With half 1 alone the page recovered 1 of
   its 6 waws; with both, all 6.

Where it lives: `web/vendor/pdfjs/apply.mjs` patches the worker and `web/vendor/pdfjs/pdf.worker.min.mjs`
is the patched copy the editor loads (`web/src/app.js`). `npm run build` runs `apply.mjs --check` first
and fails rather than ship a worker without the fix. `node web/scripts/text-recovery-check.mjs` prints
the numbers below.

| measure, page 1 of `01-ar-experienced.pdf` | before | after |
|---|---|---|
| characters in the text layer | 612 | **618** |
| standalone waws | 0 | **6** |
| summary tail | `C++ SQL CRM` | **`C++ و SQL و CRM`** |
| importer, whole corpus | 141/146 | **145/146** |

poppler's `pdftotext` reads 621 characters on that page; the remaining three are not letters we use.
The one field the importer still does not return is a 200-character email address that the contract
rejects on purpose (`contracts/`, `zz-extreme`).

The patch is published as its own repository so the diff is readable without this one:
<https://github.com/iamahmedgamal/pdfjs-text-fix> (private, under the same account). It carries the patch against
`mozilla/pdf.js` v4.10.38, the applier, the fixture and a test that fails if the recovery stops working.
