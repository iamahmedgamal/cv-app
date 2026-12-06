# Handoff to the device test: the two things no frame can settle

Every other claim in this tree is settled on the host: the screenshot harness renders every screen with the engine
stubbed, the contracts check validates the corpus and the goldens, and the unit suites cover the resolver, the exports
and the render pipeline. Two claims cannot be settled without a phone or a host build of the native engine. They are
written here as one checklist so a device session closes them both, rather than as two vague gaps that keep being
re-argued.

## 1. The engine's own PDF: does Arabic render correctly, and does the text layer keep its words

What is unproven. No run in this tree has executed `libcvtypst.so`. The unit tests that need it (`TypstNativeSmokeTest`,
`LongTokenRenderTest`, `AllCasesRenderTest`) fail on the host with
`java.lang.UnsatisfiedLinkError: no cvtypst in java.library.path`, which is a missing x86_64 host build, not a broken
renderer. The only `.so` in the tree is the arm64 device library, and no emulator or device exists on the build box.

Two ways to close it, either one is enough:

- **Host build.** Produce an x86_64 `libcvtypst.so` and run
  `gradle :app:testDebugUnitTest -PnativeSoDir=<dir holding it>`. Pass: `TypstNativeSmokeTest` (both tests),
  `LongTokenRenderTest` (both), `AllCasesRenderTest` (one) all pass, and the run is green with no `EXCLUDED` line
  naming them.
- **Device.** Install the app on an arm64 phone and open a CV in Preview, then export the PDF. Pass, all four:
  1. the preview draws Arabic with joined letters, in reading order, no tofu and no reversed words;
  2. the exported PDF opens in a reader with the same text, same line breaks at the same words;
  3. select-and-copy from that PDF returns words a search finds: copy «العملاء» and find it in the PDF's own text
     search. This is the lam-alef question in `delivery/ARABIC-PDF-FINDING.md`: the PDF text layer is known to split
     an Arabic lam-alef ligature into separate runs, so a copied word can come out as `اءلالعم`. If it does, that is a
     real defect and it is the one this test exists to catch;
  4. a two-page CV prints the footer «صفحة N من M» with Latin digits, per the one-digit-system rule.

What a pass means: the Arabic render is fine and the text layer keeps its words. What a fail means, and what to record:
the exact CV, the page, the word that came out wrong, and whether the preview or only the PDF was affected. The preview
and the PDF come from the same resolved model, so a difference between them is a renderer bug, not a data bug.

## 2. The `.docx`: does Word open it without a repair prompt

What is unproven. The package is validated as far as a host can validate it: 14 of 14 files XSD-valid against
ECMA-376 Transitional, it opens in LibreOffice with no repair prompt, and its text matches the goldens once bidi
controls, bullets and harakat are normalised. Nobody has opened it in Microsoft Word.

How to close it. Export the same CV as Word document on the device or from the app's export path, open the file in Word
on Windows or Mac. Pass, all four:

1. Word opens it with no "unreadable content" or repair dialog;
2. the Arabic paragraphs read right-to-left with joined letters, and the Latin words inside them (Orange Egypt,
   Vodafone, C++, SQL) stay left-to-right in place;
3. the bold label on a keyword line is bold and the keyword line itself is not;
4. if the CV has a photo, it appears as a picture and no stray text runs sit where the picture is.

What a fail means, and what to record: the Word version, the exact dialog text, and the exported file itself. A repair
prompt is a package defect; correct opening with wrong bidi is a run-splitting defect in `Docx.write`.

## What is already settled, so nobody re-does it

- Every screen's layout, in both languages, at 320dp and at fontScale 2.0, on the host harness.
- The export guard on a CV with no sections, the Arabic date stamp, the versions list, the app bar at the largest font.
- The corpus, the goldens, the toggle matrix, the UI keys in both languages, the font locks.
- The count printing whole at 240dp with the save badge taking the ellipsis, verified by two independent harness paths
  producing byte-identical frames.
