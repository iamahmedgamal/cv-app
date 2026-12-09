# Play screenshots — shot list for a real device

Google rejects browser screenshots for an Android app, and a web-looking shot is the first thing a person notices. These must come from the app installed on a phone. Nothing here is generated; this is the list of what each shot must show, so the shots can be taken in one sitting.

**Count.** Google allows at most **8 phone screenshots per language**, so 16 in total (8 Arabic + 8 English), not 18.

**Size.** 1080 × 1920 px, portrait (9:16). That is inside Google's limits (320–3840 px per side, ratio at most 2:1).

**Before shooting**
- Install the release APK on the phone, not the debug build (no debug banner, no red border).
- Arabic set: phone language Arabic, so the whole UI is Arabic and the digits are Arabic-Indic. English set: phone language English.
- Use a made-up person ("سارة عبد الرحمن" / "Sara Abdelrahman"), never real contact details, a real phone number, or a real photo. A stock headshot or no photo at all.
- Hide notifications: Do Not Disturb on. No battery warning, no carrier name that identifies the user, no clock at an odd time. 9:41 is the convention.
- Dark mode is not required; pick one and keep it the same across all 8 shots of a language.

**Order and content**

| # | File | Screen | What must be visible |
|---|------|--------|----------------------|
| 1 | `01-home.png` | Home, list of CVs | Two CVs with different names and updated dates, the "new CV" button, and the search field. This is the first impression: it must look like a place where documents live. |
| 2 | `02-editor.png` | Editor, content tab | The headline line at the top, then the sections list with the photo card. Scroll so at least four sections are visible. |
| 3 | `03-design.png` | Editor, design tab | Template picker showing several templates plus the text-size slider at a value that is clearly not the default, with its % label. |
| 4 | `04-check.png` | Check tab | The completeness score, and two or three real findings (one warning, one pass) with the job-keyword block below. |
| 5 | `05-export.png` | Export | The PDF card with the page-fit and file-name fields, and the other export formats listed below it. |
| 6 | `06-import.png` | Import | The list of import sources (PDF, Word, JSON Resume, LinkedIn export, pasted text) as it actually appears. |
| 7 | `07-cover.png` | Cover letter | A filled letter, a few lines of body text, so it reads as a document and not an empty form. |
| 8 | `08-versions.png` | Versions / trash | The version list with at least three dated entries, and the trash entry below it. |

Do the same 8 in English, same order, same person, so the two sets match.

**After the shots exist**
- Check each one at 100% for clipped Arabic text, a half-drawn chip row, or a toast caught mid-fade. Re-shoot rather than crop.
- Google also wants a 512 × 512 icon and a 1024 × 500 feature graphic. Those are in this folder already (`icon-512.png`, `feature-1024x500-ar.png`, `feature-1024x500-en.png`).
