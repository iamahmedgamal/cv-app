# Open items — CV Studio

Things that are known, named, and not proven yet. Each one says what is missing, not what is hoped for.

## 1. The Word file we export has never been opened in Microsoft Word

What is proven: `scripts/docx-roundtrip-check.mjs` exports a CV with `docxBytes`, LibreOffice opens the
file headless, and every line of the CV (name, title, employer, a bullet, a school) is read back out of the
PDF LibreOffice prints. The zip is valid and the XML is well formed (`studio-check` asserts the zip and the
reading order).

What is not proven: that Microsoft Word — the program the person actually has — opens it without a repair
prompt. Muse's CV tree has the same gap and recorded it the same way.

What closes it: a machine with Word. Open an exported file, then compare what it prints against the PDF.
Until then, the first person to try it should be told this is the first real Word open, not a known-good file.

## 2. Two-column PDFs can mix their columns line by line

A two-column layout can arrive from the text layer interleaved. The corpus has no such case, so nothing here
measures it.

## 3. A custom section's content from another client prints but cannot be edited here

The web editor edits the key and the order of a custom section, not its content.

## 4. Live sync: proven between two windows, not between two devices

A live `onSnapshot` listener runs now (`watchRemote`), and two windows signed into the same account proved it both
ways on 18 Dec 2026: a headline typed in one appeared in the other with no reload, and the edit came back the other
way. What is not proven is two *devices* — the second window is the same browser, so the same clock and the same
network path.

19 Dec 2026: a field-level three-way merge was written, passed 35/35 checks, then failed a real two-tab run and was
reverted (branch `sync/field-merge` keeps it). The merge function is not what fails; the write path is. Every save
writes the whole CV as one JSON string (`cvFields`), so a device saving from a stale base erases the other device's
field in the account before any merge can see it — a merge cannot recover a field the write already dropped.

What closes it: per-field writes (`setDoc` with `merge: true` over the CV's own keys) plus a per-field stamp, so the
account itself holds the union and a late write cannot erase a field it never touched. The phone writes the same
document (`DocumentRemoteStore`), so the shape changes on both sides in one step.

What closes the test: a second machine or a phone signed into the same account, changing one field on each side of one
CV while the first window is open, and seeing both fields survive.

## 5. Android has no build from this tree and no run on a real device

No SDK and no emulator on the machine this work runs on, and building elsewhere was ruled out by the owner.
The Kotlin tests that run without a device pass; nothing has been installed on a phone.

## 6. The phone's side of the sync is proven by its document shape, not by the phone

What is proven: a CV document written in exactly the shape `FirestoreShape.kt` writes — `{json: <CvView>,
updatedAtMillis: <long>}` — was written to the real account, and the running web app showed it as a version without
a reload. It was then tombstoned and the app dropped it, and the account was read back to confirm the deletion.

What is not proven: the phone itself writing it. No Android build from this tree and no device (item 5), so the
Kotlin client has never been the author of a document in the real account.

What closes it: an installed build on a phone, signed into the same account.
