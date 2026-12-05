# Collaborating on this repo

This repo is the shared part of the CV builder: contracts and the PDF engine. It is meant to be worked on by
more than one person without collisions. Read this before your first patch.

## Ground rules

- Everything is local. There is no deploy, no publish and no store build in this repo.
- Contracts are frozen and versioned. `contracts/VERSION` is the one number to quote in a report.
- The engine has a baseline hash: `engine-pdf/web/template.typ.sha256`. A PDF carries `tpl-<hash>` in its
  Keywords, so a template that changed without a new hash is a hard failure, not a warning.
- No secrets, no real personal data, no font binaries and no generated build output in a commit.

## Frozen: do not change without the lead's sign-off

| Path | Why |
|---|---|
| `contracts/template-spec.md` | the rules the engine is measured against |
| `contracts/*.schema.json`, `contracts/tokens.json`, `contracts/locales.json`, `contracts/i18n/*` | every consumer reads these; one wrong key breaks three lanes at once |
| `contracts/corpus/**`, `contracts/parity-cases/**`, `contracts/goldens.manifest.json` | goldens. A change here is a re-baseline and needs renders plus a diff |
| `engine-pdf/web/template.typ`, `engine-pdf/web/engine.mjs` | the engine baseline and its fit rule |
| `engine-pdf/web/*check*.mjs`, `*gate*.mjs`, `textcontrast.*`, `framecheck.mjs` | gates. A weakened gate is worse than no gate |

If a patch needs one of these, say so in the patch message and stop there. The lead reviews and merges.

## Open, and safe to work on

These areas are unowned right now, so a patch will not collide with anyone:

1. **Look specs for family 3 and later.** The 20 looks are listed in `contracts/tokens.json` under
   `templates.items`. Families 1 and 2 are built (7 looks and 2 looks). Families 3 to 5 are not: sidebar
   (`sidebar-1`, `sidebarcolour-1`), timeline and tabular (`timeline-1`, `tabular-1`), and the centred mastheads
   (`classic-1` academic, `institutional-1`). A spec patch describes geometry in the same table format as
   `docs/TEMPLATE-SPEC-v3-b49496bb.md`: margin, body, leading, name, role, contact, section, entry gap, section
   gap, bullet gap, photo slot and shape, and what makes the silhouette different from the looks already built.
2. **Arabic and English strings.** `contracts/locales.json` is frozen for keys but new keys are welcome as a
   patch that adds the key to both languages in the same commit, with the same shape, plus a line in
   `contracts/catalog-format.md` if the key opens a new family. Neutral MSA Arabic, no dialect, no English
   words inside an Arabic string.
3. **Docs.** Anything under `docs/`, plus a README for a gate you had to read twice.
4. **Unit tests of pure logic.** The fit rule (`engine-pdf/web/fit-rule-test.mjs`) is the model: pure functions
   over page counts, no rendering. Good targets are the skill-group ordering rule, the hidden-field filter for
   JSON Resume export, and the date and month-name handling in `contracts/reference/`. A test that needs a
   render is a gate, not a unit test, and gates are frozen.

If you want to work outside this list, ask first. A patch that touches a frozen file without a note will be
sent back even if it is correct.

## How to deliver

- One topic per patch. Use `git format-patch -1` against the current `main`, or a plain `git diff` with a
  message. Do not reformat files you did not change: a whitespace diff on a frozen file is unreviewable.
- The message says: what changed, why, which gate you ran, and what you could not run.
- Never include font binaries, `node_modules`, PDFs you generated, or a real person's data.
- Do not bump `contracts/VERSION`. The lead does that once per merge, so two patches cannot both claim 1.0.56.

## Gates you must run before sending a patch

Depends on what you touched. The whole suite is `engine-pdf/web/allgates.sh` and needs the fonts and `npm ci`.

| You touched | Run |
|---|---|
| anything in `contracts/i18n`, `locales.json`, `tokens.json` | `cd contracts && npm run check` |
| `contracts/reference/**` | `cd contracts && npm run check` (it validates the corpus and the resolved goldens) |
| a look spec only, or docs | nothing; say so in the patch message |
| a pure-logic unit test | `node <yourtest>.mjs` plus the existing `fit-rule-test.mjs` |
| `template.typ` | not yours to touch. If the lead asks: `node lock.mjs`, then rawcheck, casecheck, datecheck, headcheck, groupcheck, pagecheck, framecheck, inkcheck, textcontrast, photogate, contrast |

Every gate prints a count and either `OK` or the failing case. A gate that passes without printing its count
did not run.
