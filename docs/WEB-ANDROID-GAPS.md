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

## Different between the two, and this one matters

- **The photo.** The web shrinks a chosen photo and stores it inside the document as a `data:image/...` URL. Android
  stores a reference into a photo store on the device (`vm.photos.put(downscale(bytes))`), and nothing in the Kotlin
  code reads a `data:` URL. So a photo added on the web is not a photo the phone can print, and a photo added on the
  phone is not one the web can print. This is a sync defect, not a cosmetic one: it shows up as a CV that loses its
  photo depending on which device you open it on. Found by reading both clients; not yet tested end to end.

## The same in both

Personal details, summary, experience with bullets, education, skills, languages, courses; section order and
visibility; the 20 templates; the CV type presets; the CV language; digits and date formats; page fit target;
PDF download; Arabic and English interface.
