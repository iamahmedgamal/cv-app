# JSON Resume mapping (contract rule, v1.0.41)

Source of truth for both importers and exporters (web, Android, import library). Written from the import library's behaviour (jsonresume.org schema v1) and its round-trip tests. If code and this page disagree, that is a bug: report it, do not pick one silently. No AI, exact mapping only.

## Import: JSON Resume file to profile
| JSON Resume | Profile field | Notes |
| --- | --- | --- |
| basics.name | personal.fullName | text, language rule below |
| basics.label | personal.headline | |
| basics.email, basics.phone | personal.email, personal.phone | copied as is |
| basics.location.city / country (or countryCode) / address | personal.city / country / address | country confidence 0.7 when only a code |
| basics.url | personal.links (id "web") | |
| basics.profiles[] | personal.links | id = network name, lower case, letters and digits, max 10 chars; a repeated id gets the list position added; entries without a url are skipped |
| basics.summary | summary | |
| work[] | experience | name or company = company (neutral), position = title, location, startDate / endDate = start / end, highlights = bullets (or summary split on line breaks) |
| education[] | education | institution = school (neutral), studyType = degree, area = field, score = grade, dates as work |
| skills[] | skills | each keyword becomes a skill (neutral) with the group name as its group; a skill with no keywords becomes one skill with level (expert/master = expert, advanced, intermediate, basic/beginner = basic) |
| languages[] | languages | language (or name) = name; fluency: native / fluent / advanced / intermediate / basic / beginner (= basic) / native speaker (= native); an A1 to C2 code in fluency sets cefr |
| certificates[] | certifications | name, issuer (neutral), date, url |
| projects[] | projects | name (neutral), description, url, dates |
| awards[] | awards | title = name, awarder = issuer (neutral), date, summary = details |
| references[] | references | name, reference = role (cut at 120 characters) |

Dates: only `YYYY` or `YYYY-MM` are kept (a longer date is cut to that). A work entry with a start date and no end date gets end = null (still working), with lower confidence 0.8.

Unmapped, never imported, and always reported to the user: volunteer, publications, interests. The import result lists them as data, not as a sentence: `skippedSections: [{ "section": "volunteer", "count": 2 }]` (section is one of those three ids, count is how many entries the file had). The library never writes English text for this. The UI builds the line from i18n: `ui.import.skippedSection` with {section} filled from `ui.import.skipped.<section>` and {count}.

A file is accepted only if it has at least one of basics, work, education, skills. Otherwise the error is `import.error.notJsonResume`. Unreadable JSON is `import.error.badJson`.

## Language slots (no file ever carries bilingual pairs)
JSON Resume has no language tags, so each text goes into exactly one slot:
1. If the text is more than 20% Arabic letters, slot `ar`.
2. Else if the field is neutral (company, school, skill name, project name, certificate issuer, award giver), slot `und`.
3. Else the file's language: the caller's locale; if none, `ar` when basics and work contain Arabic, otherwise `en`. One special case: a non-Arabic text in an Arabic-language file goes to `en`, never `ar`.

### Certifications read from a drawn line (added 1.0.63)

A certification drawn as one line of `date | issuer | name` is read in that order. The drawn order is the rule; the
prefix match is only the disambiguation for the case where the drawn order is ambiguous: when the second part is a
prefix of the third, the longer part is the certification and the shorter is the issuer, so
`2022 | Google | Google Analytics Certification` gives the certification "Google Analytics Certification" and the
issuer "Google". A line without that shape keeps the drawn order, so `AWS | Solutions Architect` is untouched. This is
stated here because the rule lived only in a code comment, and the importer's corpus result (351 of 351, certifications
8 of 8) depends on it.

## Export: profile to JSON Resume
Each text is picked by the locale the user chose: exact locale, then its base language (en-GB gives en), then `und`, then the first slot present. A field with no text is left out. Exported: basics (name, label, email, phone, summary, location with address, city and country, profiles), work (company, position, location, dates, highlights from bullets), education (institution, area = field, studyType = degree, dates, score = grade), skills, languages (language, fluency as Native speaker / Fluent / Advanced / Intermediate / Basic), certificates, projects, awards, references. Skills with a group and no level are grouped under the group name with keywords; the others are exported flat with their level. Dates are exported only when they are `YYYY` or `YYYY-MM`. Empty sections are left out, and meta holds only `version`, which is the string "v1.0.0" (the JSON Resume schema version this page maps), with no other meta fields.

Never exported, on purpose: sensitive personal fields (for example birth date), the photo, and courses.

Per-CV visibility (ruled by Ahmed, v1.0.40). Exporting one CV follows that CV's hidden fields, exactly like the PDF and the Markdown export: a hidden section, a hidden item, a hidden field and a hidden sensitive switch are absent from the file (absent, never present with a flag), the CV's own overrides are used where it has them, and section order is not part of JSON Resume so it is ignored. A section whose items are all hidden is left out. Exporting with no CV chosen exports the whole profile. Today's library only does this for Markdown (`exportMarkdown` takes a CV id); `exportJsonResume` has no CV argument yet, so it needs one, and a test that hides a field and shows it missing from the file.

## Round trip
`import(export(x))` must keep every field above, in English and in Arabic. Fields in the unmapped list are the only ones allowed to be lost. Changing this page needs a contracts bump and a re-run of the round-trip test.
