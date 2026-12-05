# String catalog format (contract 6b)
One JSON file per locale: `i18n/<code>.json`, flat keys, dotted names, ICU MessageFormat values.
- `section.<kind>`: default section titles used inside CVs (resolver reads these).
- `level.<code>`, `military.<code>`, `marital.<code>`, `cefr.<code>`: labels used inside CVs.
- `ui.*`: app and website strings (lane B/C/G add keys, never rename existing ones).
- `import.error.<code>` and `import.error.<code>.action`: one pair per import or restore failure the user can see. The first string says in one sentence what happened, the action says what to do next. A code with no pair falls back to `import.error.unknown` / `.action`, so a new engine code must arrive with its pair in the same version.
Rules: no string concatenation, use ICU plurals, no hard-coded text in code, keys never deleted without version bump. Missing key in a locale falls back to `en` and is reported by the QA lane (never silently shown as a key).
Generated outputs: Kotlin `strings.xml` per locale and TS `messages.ts` (lane G owns the generator).
