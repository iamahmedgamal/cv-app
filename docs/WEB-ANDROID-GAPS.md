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

- Font size scale is a slider in the web settings; Android has the value in the style but no control for it.
- Nothing else. The web editor is a subset of the Android app apart from that slider.

## The photo, fixed on 2026-12-09

Both clients now write the photo into the document as a `data:image/...;base64` URL, so it travels with the CV through
sync and prints on either client. The phone still reads the `blob:` reference it used before this change, so photos
already saved on a device keep printing there.

Left open: a photo saved on a phone before the change is still a `blob:` reference. It prints on that phone but not on
the web until the photo is picked again. A migration would rewrite old references on first open; it is not written.
Not tested on a device: there is no emulator in this box (no emulator binary, no system images, no /dev/kvm) and no
phone, so both directions are reasoned from the code and the shared parser's tests, not observed.

## The same in both

Personal details, summary, experience with bullets, education, skills, languages, courses; section order and
visibility; the 20 templates; the CV type presets; the CV language; digits and date formats; page fit target;
PDF download; Arabic and English interface.
