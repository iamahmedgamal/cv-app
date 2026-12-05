# Addendum v1.0.4: take-list from the CV apps study (ideas only, own implementation, local only)
Rules for everyone: no code copied from any project. OpenResume is AGPL, never copy. Reactive Resume (MIT), RenderCV (MIT), Resume-Matcher (Apache-2.0) are ideas only here. Skip list stays skipped: accounts, public share links, job tracker, custom CSS, 18 templates, cloud sync, DOCX export, match percentage score. Cover letters stay v1.1.

## Lane A (engine-pdf)
- Add `renderPdf(resolved, {fit})` returning `{pdf, pageCount, fitLevel}`. `fit` is `none` or `auto`. Auto tries 4 density steps in order (spacing, then margins down to a floor of 12 mm, then body size down to a floor of 10 pt) and stops at the first that reaches the page target. Never goes below the floors, never changes font sizes in the frozen roles by more than the floor. Report which level was used so the UI can say it.
- `renderPair(cv, [localeA, localeB])` renders the same CV in two locales, two PDFs, one call (the two-language one-tap export).
- Keep case 06 rule: 2 or more pages, no orphan title.

## Lane D (import)
- Export side: `exportJsonResume(cv)`, `exportMarkdown(cv)`, `exportBackup(doc)`. JSON Resume export must round trip through lane D's own importer without losing a field that exists in JSON Resume. Markdown is plain readable text, RTL safe (no forced direction marks inside words).
- Human error messages when an import or a backup restore is invalid: keys under `import.error.*`, which field, which line, what to do. No raw schema paths shown to users.

## Lane F (data)
- Add `weak-phrases.json` (ar and en: "responsible for", "مسؤول عن", "helped", "ساعدت" and similar) with a short suggested stronger verb group id. Same entry schema, same review flags (reviewed:false).

## Lane G (design)
- Three modes Write, Design, Check as one pattern for phone and wide screens. Findings are pins on the exact line in the preview, with a dismiss action. "What an ATS sees" is a view, not a score. Completeness is a quiet progress bar, never a gate. Specs and tokens only, no new contract tokens without asking.

## Lane B (Android) and Lane C (web)
- Live preview while typing (debounce, background thread or worker, never block input).
- Modes Write, Design, Check. Check shows lane K findings pinned to lines, keyword gap from a pasted job text (text is held in memory only, cleared when the screen closes), and the ATS view.
- Fit to one page: page counter always visible, one-tap fit using lane A's `fit:auto`, tells the user which level was applied.
- Autosave on every change, local recovery of an unsaved draft after a crash, undo and redo with a depth of 200 steps.
- Local versions: automatic snapshots plus named snapshots, preview and restore, deleted CV goes to a 30 day local trash with undo. All local. No cloud.
- Section order per CV (reorder sections for one CV, others untouched). No free-form layout.
- Completeness bar from lane K.
- Export screen: PDF, JSON backup, JSON Resume, Markdown, and "export both languages" (lane A `renderPair`).
- Lane C only: a standalone page `/ats-check`, no account, drop a PDF, see what an ATS reads and findings from lane K, nothing uploaded anywhere (runs in a Worker with lane D). Add it to the landing page.

## Lane E (worker)
- AI edit suggestions return as a proposal list with `before`, `after`, `reason` per change so the app can show a diff and accept or reject each one. Never auto-applied. Where a number is needed the proposal contains a placeholder like [X%] and a question, not an invented value. (Contract change to worker-api: lane E sends the full yaml as before.)

## Lane H (QA)
- Add: findings goldens for lane K (ar and en), fit:auto cases (case 06 and H06), renderPair parity, export round trips (JSON Resume and backup), autosave/undo scripted checks, job text never persisted (grep the storage after a run).
