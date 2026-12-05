# CV app contracts v1.0.0 (FROZEN)
Project: free, local-first, multi-language CV builder. Native Android app (Kotlin, Jetpack Compose, no WebView) plus a separate website. Same features on both.

## Hard rules for every lane
1. LOCAL ONLY. No publishing, no deploy, no Play Console, no store builds, no accounts on any service, no paid anything, no card. External calls only to free public package registries and free docs. Free AI tiers are used only through lane E's local mock until Ahmed says go.
2. Contracts are frozen. Change = new contractVersion + written reason to the lead architect. Do not edit files outside your own folder.
3. `npm run check` in /contracts must pass before and after any work that touches data shapes. It runs the schema validation, regenerates goldens from the reference resolver and runs the visibility matrix.
4. The reference resolver (`reference/resolve.mjs`) defines semantics. The Kotlin resolver (lane B) and TypeScript resolver (lane C) must produce byte-identical resolved JSON for every corpus case (`corpus/expected/*.resolved.json`). Disagreement = their bug unless the lead architect rules otherwise.
5. Never translate user text automatically in the resolver or renderers. Missing text in the CV locale = warning, empty output.
6. Hidden means not rendered and not extractable from the PDF. A hidden field must not appear anywhere in the PDF, including metadata.
7. Sensitive personal fields (photo, birthDate, nationality, maritalStatus, militaryStatus, address, drivingLicense) are hidden unless the preset or the user turns them on. National ID is never collected. Gender is not collected and has no field (ruled: a CV does not need it, and it invites discrimination in screening).
8. No hard-coded user-visible strings: use the catalog (`i18n/`). No hard-coded colours or sizes: use `tokens.json`.
9. Fonts: bundled static TTF only, OFL licence. `fonts.lock.json` has two disjoint sets: `pdf` (authoritative for rendering: Noto Sans Regular+Bold, Noto Naskh Arabic Regular+Bold, Noto Emoji Regular, same five files on web, Node and Android) and `ui` (screens only, lane G). Inter, Cairo and Noto Sans Arabic never enter a PDF. An engine that cannot resolve "Noto Sans" or "Noto Naskh Arabic" MUST fail the render, never fall back (a fallback sets Latin text in Naskh). Verify with `node check-fonts.mjs`; a PDF embeds only those five fonts.
10. Everything must run offline except the optional AI call.

## Ownership (one lane = one folder, nobody else writes there)
| Lane | Folder | Owner brief |
|---|---|---|
| Lead architect | /contracts | this file, briefs/ |
| A PDF engine | /engine-pdf | briefs/lane-A.md |
| B Android | /android | briefs/lane-B.md |
| C Web | /web | briefs/lane-C.md |
| D Import | /import | briefs/lane-D.md |
| E Worker + AI | /worker | briefs/lane-E.md |
| F Data | /data | briefs/lane-F.md |
| G Design | /design | briefs/lane-G.md |
| H QA | /qa | briefs/lane-H.md |
| I Research | /research | briefs/lane-I.md |

## Files
- `cv.schema.json` profile + CV views. One profile, many CVs. A CV is a view: visibility by path, section order, item selection, display modes, per-CV text overrides.
- `resolved-cv.schema.json` what renderers draw. Renderers never apply visibility, locale, date, digit or bidi-run rules themselves; they only draw resolved runs.
- `import-result.schema.json` importer output with per-field confidence and source span.
- `locales.json` content/UI locales, direction, script, tier. `tokens.json` page, font and UI tokens (v1.1.0). `i18n/` string catalogs.
- `tokens.json` v1.1.0 splits the tokens in two trees and neither may leak into the other. `doc.*` is the document surface: paper, ink, muted, rule, accents, page, margins, spacing, font stacks and sizes. It is never themed, so a CV PDF renders identically whatever the app theme is. `ui.*` is the app chrome: colours per theme, spacing scale, elevation, motion, icon and UI type. `theme.light` and `theme.dark` carry exactly the same semantic keys. `{some.key}` is a reference to another token and `check-tokens.mjs` fails if it does not resolve. `type.optical` holds per-script multipliers on top of the frozen document sizes; Arabic gets more leading and never letter-spacing. Frozen sizes (name 22pt, body 10.5pt, meta 9.5pt) are checked and cannot change without a contract bump.
- `template-spec.md`, `json-resume-mapping.md`, `worker-api.openapi.yaml`, `test-matrix.md`.
- `reference/` resolver + validators. `corpus/` 10 cases, goldens (`*.resolved.json`, `*.lines.json` = expected extracted logical lines).

## Field path grammar (used by `fields` and `overrides`)
`personal.<field>` | `personal.links.<linkId>` | `<sectionKind>.<itemId>` (hide a whole item) | `<sectionKind>.<itemId>.<field>` | `experience.<itemId>.bullets.<bulletId>`.
`display` modes: birthDate = date|year|age; languages.<id>.level = label|cefr|hidden. Sections: `visible`, `order`, `titleOverride`, `itemIds`.

## Presets (defaults for personal.*, `fields` always wins)
fresh-graduate, experienced, service-worker (photo, age/birth date, marital, military, nationality, driving licence on), international (all sensitive off), no-personal-data, custom. Section lists per preset are UI data owned by lane G.

## Bidi rules (the Arabic guarantee)
- Resolver splits text into runs. In an RTL locale every Latin term, number and percentage becomes an LTR run with `isolate: true`; email, phone, URL, date ranges are single isolated LTR runs. The `+` stays inside the phone run.
- Renderer wraps every `isolate` run whose dir differs from its line in FSI/LRI ... PDI (or an equivalent isolated text run). Never reverse strings by hand. Digit style comes from `style.digits` (latin default for Arabic CVs).
- PDF text extraction must return the logical lines in `corpus/expected/*.lines.json` (order within a line and across lines). Spaces may differ; characters and order may not.

## Languages beyond ar/en
Resolver and renderers are locale-generic. Adding a locale = add to `locales.json`, add `i18n/<code>.json`, add a font stack for its script in tokens, add dictionary entries (lane F), add a corpus case. Tier 2 locales may ship with English fallback labels (`missing_catalog` warning).

## String rules (added v1.0.20)
10. No value in any catalog may name a third-party menu item or screen (LinkedIn and others change them). Tell users what to look for in general words and offer the PDF route. `check-strings.mjs` enforces a deny-list.
11. Before every contract version, run an Arabic spell pass over every changed value (a human or a spell tool, not only the drift guard). Meaning-changing typos such as تزيل for تنزيل are invisible to every key and parity check. Add each new class found to the typo list in `check-strings.mjs`.
