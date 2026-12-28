# Phase 2 — two linked versions inside one CV

Muse's decision (28 Dec 2026, relayed by Ahmed): the final shape is **a CV per language, linked**, not two
language halves stacked in one form. Nothing the user wrote may disappear, the preview must equal the export,
and no translation happens without an explicit act.

This note is the plan against the code that exists today. It is written before the work so the slices are
reviewable, and it says which slice is blocked and why.

## What already exists

| Piece | Where | State |
|---|---|---|
| Shared profile (one data set, per-CV "view") | `web/src/doc.js` (`profile` + `cvs[]`) | works |
| A linked twin in the other language | `web/src/studio.js` `languageTwin()` — `pairCvId` both ways, locale flipped | works, but it is a button in the versions card, and the twin appears as a separate version |
| Localized text per field (`{ar, en, und}`) | `contracts/cv.schema.json`, resolver `text()` | works |
| Export in the open version's language | `web/src/engine.js`, `resolve.generated.js` | works |
| State when this version's language was never written | `web/src/app.js` `paintLangHint()` (Phase 1) | done |
| One-time "start from the other version" copy | `web/src/app.js`, `cv.startedFrom` | done |

So Phase 2 is mostly **presentation and export affordance over primitives that exist**, plus one contract
decision (below). It is not a rewrite of the data model.

## Slices

**2a — neutral vs localized, made explicit.** Today every localized field is `{ar, en}` and the user sees both
halves in one form. Phase 2 shows the open version's language first, with the other language behind a
disclosure. Neutral fields (email, phone, links, dates, company, skill names) stay single-valued and shared.
No schema change: `und` already marks the neutral ones.

**2b — one CV, two languages in the versions card.** A pair linked by `pairCvId` renders as one row with two
language chips, not two rows. Opening the other chip switches `activeCvId` to the twin (already how
`languageTwin()` behaves); the editor chrome stays put.

**2c — export affordance when the open version still holds the other language's text.** Before download:
a quiet line — "توجد نصوص عربية في النسخة الإنجليزية. ستظهر في الملف كما هي" — with **"تنزيل كما هو"** and
**"مراجعة النصوص"**. Download is never blocked, nothing is removed, nothing is hidden.

**2d — no silent translation.** Any AI translation is an explicit act with consent; its result is a draft that
replaces nothing until the user accepts it. Names, companies and dates are shown before and after.

## The golden re-baselined for 2c

2c says the untranslated text **prints as it is**. The resolver used to print nothing for a field whose own
language is empty, and that was not incidental: it was corpus case **`07-en-translation-gap`**, asserted by
`CorpusTest.resolvedEqualsGoldens` and `CorpusTest.extractedLinesEqualGoldens`.

Muse's decision (28 Dec 2026): the silent gap **is the defect**, not a behaviour to preserve. The case is now
re-worded and re-baselined at `contracts/VERSION` **1.0.65**, with the fallback in **both** implementations in
the same commit (web `contracts/reference/resolve.mjs`, Android `android/core/.../Resolver.kt`), and
`:core:test` green against the new golden. The frames in `docs/samples/phase2-2026-12-28/` show an English
version printing its Arabic text in the preview and in the exported PDF.

## Closed at 1.0.66: the two resolvers agreed about the look's style

Regenerating the corpus used to rewrite every golden with `style.variant` and the look's colour, because the web
resolver emitted them and the Android resolver did not. Muse's decision (28 Dec 2026): the colour is part of the
template the user chose, so the missing side learns it rather than the working side losing it.

`contracts/VERSION` **1.0.66** brings both sides together: the Android resolver emits `variant` and the accent
that belongs to it (`b` starts on the look's second colour, `a` on the first, otherwise ink), `TemplateColours`
reads `colourB`, and every corpus and parity golden was regenerated once in that shape. `TemplateAccentTest` and
`LooksResolveTest` now assert the variant-aware rule for every look.

The same commit separates generation from checking: `corpus/check-corpus.mjs` compares the committed goldens
with what the resolver produces and fails on any difference, while `npm run build-corpus` stays the only writer.
`npm run check` is green on a clean tree and rewrites nothing.

## Phase 3 — migration, after Phase 2

- A document whose text is in one language only: that language becomes its version; the other version starts
  empty, with the one-time "start from this one" copy (already built).
- A genuinely mixed document: it stays exactly as it is in the current version, the "there is text in another
  language" note appears, and the user decides what to move or translate. Nothing is auto-assigned, nothing is
  dropped.
- `cv.startedFrom` and `pairCvId` are the only new fields, both optional, so old documents load unchanged.

## Gates for any slice here

`cd web && node scripts/studio-check.mjs` (15 checks), `npm run build`, and for anything that touches the
resolver: `./gradlew :core:test -PcontractsDir=../contracts`. Frames before and after in `docs/samples/`.
