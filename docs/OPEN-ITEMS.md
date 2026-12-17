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

## 4. No live sync listener

Saving and loading are explicit calls; there is no `onSnapshot` subscription, so a change made on another
device appears on the next sign-in or reload, not while the page is open.

## 5. Android has no build from this tree and no run on a real device

No SDK and no emulator on the machine this work runs on, and building elsewhere was ruled out by the owner.
The Kotlin tests that run without a device pass; nothing has been installed on a phone.
