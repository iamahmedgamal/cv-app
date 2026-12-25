# CVLineo — Resume Builder

CVLineo (سي في لينيو) is the bilingual resume builder. This product repository contains the native Android app, browser editor and landing page, shared contracts, and PDF engine. The user-facing name changes independently of the existing technical package, repository, storage and domain identifiers.

## Layout

```
android/            Native Kotlin + Jetpack Compose app
web/                Browser editor, landing page and static assets
contracts/          frozen contracts: schemas, tokens, locales, corpus, parity cases, goldens, spec
engine-pdf/web/     the PDF engine: template.typ, engine.mjs, package.json, and every gate
branding/           approved Folio Rule identity assets and palette
docs/               product roadmap and template specs and critique the looks were designed from, plus current status
COLLAB.md           what is frozen, what is open, how to deliver a change
```

## What is not in the repo, and how to get it

**PDF fonts (5 files, about 2.2 MB).** Not committed, because they are binaries. `contracts/fonts.lock.json`
lists each file with its family, weight, sha256, byte count and source URL. Fetch those files from the URLs in
that lock, put them in `contracts/fonts-pdf/` and `engine-pdf/web/fonts-pdf/`, then run:

```
cd contracts && node check-fonts.mjs
```

The gate fails on a missing file, a wrong sha256, or a family that does not resolve. The engine must never fall
back to another family: a silent fallback sets Latin text in Naskh.

**Node packages.** Run `npm ci` inside `contracts/` and inside `engine-pdf/web/`. The engine needs
`@myriaddreamin/typst.ts` (0.7.x), `@myriaddreamin/typst-ts-web-compiler` and `pdfjs-dist`.

**Test photos.** None are committed. The photo gate takes any square image:
`PHOTO=/path/to/photo.png node photogate.mjs`.

## Rendering one CV

```
cd engine-pdf/web
npm ci
TEMPLATE_ALLOW_UNLOCKED=1 node render.mjs /path/to/case.resolved.json out.pdf
```

`TEMPLATE_ALLOW_UNLOCKED=1` is required because `template.typ.sha256` only matches a template that was locked
with `node lock.mjs`. After any edit to `template.typ`, run `node lock.mjs` and note the new hash.

## Sample data

The sample CVs in `contracts/corpus` and `contracts/parity-cases` are the author's own name with synthetic
contact details (`test.user@example.com`, `+20 100 123 4567`). Replace them with a placeholder before publishing
anything public from this repo.
