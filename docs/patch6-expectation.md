# Patch 6 expectation, written before regenerating

Route (b): the grade label is content, so it goes into the content catalog, and the duplication it creates is
bounded by a check rather than by hope.

## The only three kinds of change this patch may produce

1. **The new content key.** `i18n/ar.json` and `i18n/en.json` each gain exactly one key, `edu.grade`
   («التقدير» / «Grade»), and the asset copies under `android/app/src/main/assets/contract/i18n/` mirror them.
2. **The catalog version bump.** `contracts/VERSION` and `contracts/package.json` move together from 1.0.63 to
   1.0.64, and nothing else in either file changes.
3. **Education resolved lines gaining the label.** In every regenerated golden, the only line that moves is the
   `body` line that came from an education item's `grade` field, and it moves by gaining the label prefix.
   A CV with no grade anywhere must come out byte-identical.

## Stop conditions

Any of these is a stop, not a fix:

- any golden line moving in a non-education section, or any non-education entry changing at all;
- any line inside an education item moving other than the grade line, including the details line;
- any key ordering change, any second new key, any deletion, or a version move that touches anything but the two
  numbers;
- a CV with no grade that is not byte-identical after regeneration.

## Proof owed on top of the diff

- `npm run check` green, and the new parity check proven to fail when `i18n/<locale>.json`'s `edu.grade` and
  `i18n/ui.<locale>.json`'s `ui.edu.grade` disagree, in both locales.
- A harness frame showing a labelled grade line, and a re-rendered sample PDF.
