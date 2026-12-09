# What the web app has, what the Android app has, and what differs

Read from the code on 2026-12-09: the web editor (`web/src/app.js`) and the Android screens with their text catalogs
(`contracts/i18n/ui.en.json`, 397 keys, complete in Arabic too).

## In the Android app and not in the web app

- Import: PDF, Word, JSON Resume, a LinkedIn data archive, a LinkedIn profile PDF, pasted text, and a backup file. Also
  the LinkedIn walk-through, and the notice naming sections that were not imported.
- ATS check: "what an ATS sees" from a chosen PDF, plus keywords from a pasted job post, and a completeness score.
- Cover letters: draft from a CV plus a job post, with a tone (concise, formal, friendly).
- Optional AI assist, off by default, with warnings when the model changed a name or a number, and quota handling.
- Export: PDF with page fit, both languages in one file, JSON backup, JSON Resume, Markdown.
- Earlier versions of a CV, named snapshots, and a trash with restore.
- Backup and restore of everything on the device.
- Design controls: accent colour, margins, how age and dates and CEFR levels print.
- Onboarding, a landing screen inside the app, and the "continue on a computer" hand-off.
- Accessibility: skip to content.

## In the web app and not in the Android app

- Nothing. The web editor is a subset of the Android app.

Text size used to be the exception: the web has had a slider over 0.85 to 1.15 in 5% steps, and Android had three
chips (90%, 100%, 110%). The Android control is now a slider with the same seven stops (`cd6f76d`), so the same CV can
be sized the same way on both clients.

## The photo, fixed on 2026-12-09

Both clients now write the photo into the document as a `data:image/...;base64` URL, so it travels with the CV through
sync and prints on either client. The phone still reads the `blob:` reference it used before this change, so photos
already saved on a device keep printing there.

A photo saved on a phone before the change is a `blob:` reference. The migration that rewrites those on first open is
written and runs once at startup (`core/src/main/kotlin/cv/core/PhotoMigration.kt`, called from `AppViewModel.migratePhoto`;
`78c01cf` and `7d4de78`), and it never removes anything: a reference whose bytes cannot be read is left exactly as it is.
Not tested on a device: there is no emulator in this box (no emulator binary, no system images, no /dev/kvm) and no
phone, so both directions are reasoned from the code and the shared parser's tests, not observed.

## The same in both

Personal details, summary, experience with bullets, education, skills, languages, courses; section order and
visibility; the 20 templates; the CV type presets; the CV language; digits and date formats; page fit target;
PDF download; Arabic and English interface.
