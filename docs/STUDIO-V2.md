# CV Studio v0.2.0 (web) — six templates, ATS, versions, optional sync

Base: `iamahmedgamal/cv-app` main `ccaf1a7` (live v0.1.1). Web surface only; the shared document shape is
unchanged, so versions created here sync to the phone as ordinary CVs. Android still offers the old twenty
looks — migrating its picker to the same six is the follow-up, not done here.

## What changed
- **Six templates** (`web/src/studio.js`): ATS one-column (clean-1), classic, modern minimal, executive,
  creative with an ATS warning, organised AR/EN with a caution. Old template ids migrate to the nearest of
  the six on load; the frozen contracts registry and engine keep all twenty ids.
- **ATS card**: template reading order, photo, contact as body text, searchable name, standard headings,
  section order, real page count, dated experience, named skills, text-layer statement; plus keyword
  matching against a pasted job post (add only what truly applies).
- **Account = sync only**: the owner-email gate is gone; writing and PDF/Word/JSON download work signed
  out. Save state is always visible (saved on device + time / saving / failed; syncing / synced / failed
  with the local copy safe). Sign-in merge now keeps the newer profile and surfaces a conflict banner with
  a one-click flip instead of silently overwriting. Delete-account-and-data and erase-this-device are in
  the editor. **Console step still required**: the Firebase OAuth consent screen must leave Testing mode
  or Google refuses other accounts; that switch is not in code.
- **Versions**: switch, copy for a job, Arabic/English twin (pair-linked, not duplicated), delete a
  version. One shared profile; each version owns template/language/sections.
- **Import review**: uncertain fields (<0.7 confidence) start unticked with a count and
  confident/all/none bulk actions; nothing is written silently.
- **Exports**: PDF at the same fit level as the preview (was level 0), DOCX (one column, standard
  headings, no library), JSON backup + restore. Clean file names.
- **Engine fix**: typst.ts no longer preloads default fonts from a CDN (`assets: false`); only the five
  contract fonts load from this origin, so the editor works offline as promised.
- Rating card now lists every missing item with the page count, not the top four. Human writing examples
  for summary and bullets, with no invented numbers. Photo carries an ATS warning.

## Proof (this machine, 2026-12-14)
- `cd web && npm test` — studio-check: 10 checks OK (templates/migration, ATS, keywords, versions,
  import ticking, JSON round-trip, DOCX zip/CRC/order, sync conflict, file name).
- `npm run build` — green; dist 17 MB.
- `node scripts/studio-shot.mjs shots` (headless Chrome, seeded synthetic CV, signed out): 6 templates,
  2 versions, ATS 10/10 ok, 1 page, preview canvas rendered, no page errors; PDF and DOCX downloaded
  with no account. Screenshots in `shots/`.
- Downloaded PDF re-read with pdf.js: 1 page, text layer present, name/email/skills searchable, sections
  in order. Arabic extraction returns visual word order (headings and contact still parse); English is
  the clean ATS path. No claim beyond that.

## Audit fixes (2026-12-15, local only, not deployed)
- Landing language: a stored English preference was read as Arabic (operator precedence); fixed.
- ATS card: section order now follows each section's `order` (not array position); the photo warning
  fires for the service-worker preset that prints it by default; hidden email/phone no longer count as
  contact. Keyword matching is whole-token over typed values only — "excel" inside "excellent", "java"
  inside "javascript", and the photo's base64 no longer count as matches.
- DOCX (Arabic): one `w:rPr` per run; the old output emitted two, which strict Word builds repair/refuse.
- Import review: section rows name their entries (job titles/degrees/course names) instead of only a
  count, and the guessed headline starts unticked like city/country.
- Erase-this-device while signed in no longer syncs the blank document over the account copy: it signs
  out first and cancels any pending sync. Account deletion also deletes each CV's `versions`
  subcollection (Firestore does not cascade), and cancels a pending sync before wiping.
- Sync stamps: template/section/version changes no longer restamp the profile as newly edited, locally
  or in the Firestore write, so a stale profile cannot win the sign-in merge on a template change.
- Backup restore rejects a malformed profile/CV list instead of crashing in normalisation; a section
  with no `visible` flag is settled to shown so editor, ATS, DOCX and PDF agree.
- Proof after these fixes: `npm test` 10/10 (same checks, more assertions), `npm run build` green.
  The headless screenshot/PDF-download run could not launch Chrome in the audit environment
  (WebGL domain policy), so post-fix browser proof is still owed; the 2026-12-14 proof above is pre-fix.

## Ahmed's decisions (2026-12-15, local only, not deployed)
- Account + cloud sync so signing in again finds everything: already the design above (sync-only
  account, newer-profile merge with conflict banner); still needs the OAuth consent switch and a
  real-account proof before it can be claimed working.
- Upload an old CV and have it arranged automatically: the import parser is local and strong
  (PDF/DOCX/TXT, sections, confidence, review sheet, uncertain fields unticked) and now also
  arranges what it applies — experience/education newest first with a current role first, exact
  duplicate skills/languages/courses dropped, nothing reworded or invented. **No free AI service
  is used**: there is no reliable free, no-card AI API to build a product on, and sending a
  person's CV to a third-party model would break the on-device promise; the parser runs entirely
  in the browser and the file never leaves the device. If Ahmed later accepts a paid or
  account-gated AI, it slots in behind the same review sheet.
- Mobile order: personal details first, then the rest of the CV, with versions/rating/ATS cards
  after the writing (CSS order under 900px; desktop unchanged).
- "Start over" while signed in now asks a second, explicit confirmation naming the cloud copy
  before the blank document may sync over it; cancelling leaves local and cloud untouched.
- Proof: `npm test` 11/11 (new arrange check), `npm run build` green. Browser/device proof of the
  new mobile order and reset confirm is still owed with the post-fix screenshot run.

## Open-defect fixes (2026-12-15, local only, not deployed)
The four defects left open by the audit are fixed locally; proof that needs a real account, a real
browser, or Ahmed's consoles is numbered for Instinct in `docs/INSTINCT-STEPS.md`.
- **ATS searchable-PDF is measured, not asserted**: `atsCheck` takes `pdfText`, the text extracted
  back out of the actual exported PDF bytes on download. Unmeasured reports `unknown`
  («يُقاس بعد تحميل PDF»), extracted-empty is `bad`, extracted without the name/email/phone is
  `warn`, extracted with identity is `ok`. Any edit invalidates the measurement.
- **Import merges instead of replacing**: `mergeImportedSection` keeps existing entries, adds
  imported ones, skips exact duplicates (title/company/start, degree/school/start, or name), keeps
  blank editor rows, and re-sorts dated sections newest first. The review sheet says so.
- **Conflict resolution is section- and CV-level**: `mergeOnSignIn` names every differing profile
  section with both copies (flip one section without touching the rest) and reports each CV edited
  on two devices with both copies, instead of one all-or-nothing profile flip and silent
  newest-wins per CV. No per-field stamps exist, so this is the honest granularity.
- **Account deletion reauth + resume**: `auth/requires-recent-login` triggers one Google
  re-authentication and one retry (DELETE-ACCOUNT.md step 6); failures carry their stage and
  whether the data was already wiped, and the UI then says exactly that and clears the device.
  The deletion marker now surfaces from `readAccount`/`loadRemote` as `{deleted:true}` — before,
  it read as an empty account and the next sign-in would upload the local document over a
  half-finished deletion; now sign-in resumes the idempotent wipe and lands signed out.
  Deletion refuses while offline, and the confirm names the versions it will remove.
- Proof: `npm test` **12/12** (new merge check; ATS/conflict/marker assertions added),
  `npm run build` green (74 modules). Headless Chrome still cannot launch in this environment
  (WebGL domain policy), so post-fix screenshots remain owed — step 3 in INSTINCT-STEPS.md.

## LinkedIn import + Free/Pro proposal (2026-12-15, local only, not deployed)
- Sign-in with LinkedIn (OIDC) returns only id/name/picture/email, so it cannot fill a CV; richer
  profile access needs LinkedIn-approved partner programmes. Verified against Microsoft Learn;
  details and sources in `docs/LINKEDIN-AND-PRO.md`.
- The practical path is the member's own export (Profile -> More -> Save to PDF): the import sheet
  now has an explicit «استورد من LinkedIn (PDF)» path with short steps, and the parser recognises
  the export layout (sidebar first, company-then-title with durations, school-then-degree),
  rewrites it to canonical CV lines, and reads it through the same review/merge flow. Before this,
  the export read as a plain CV put the word "Contact" in as the person's name.
- Free/Pro model from the feasibility study is documented as a **proposal awaiting Ahmed**
  (free: basic template + real PDF download; Pro once, no auto-renewal: templates/import/versions/
  ATS/sync). No payment gates implemented, no final prices anywhere.
- Proof: `npm test` **13/13** (new LinkedIn-export check), `npm run build` green.
  A real LinkedIn PDF through a browser is still owed (column extraction order may differ from
  the textual sample) — step 7 in `docs/INSTINCT-STEPS.md`.

## Not proven / not done
- Real Google sign-in, sync conflict against the live Firestore, and account deletion end-to-end need a
  real account and the consent-screen switch (steps 1, 4, 5, 6 in `docs/INSTINCT-STEPS.md`).
- Android picker still shows twenty looks; versionName there is still 0.1.1 (web shows 0.2.0).
- Not deployed: live site is still v0.1.1 until this is merged and `wrangler pages deploy` runs.
