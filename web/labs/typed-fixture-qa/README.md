# CVLineo private fictional Clef QA only

The checked-in endpoint is null, by design. No sign-in, request or stage config is enabled until the exact HTTPS origin passes guarded external security verification and is separately approved. This is not consumer AI, not cover-letter production UI, and not a real trial ledger.

Owner test: stop the old CVLineo server without deleting files, extract the separate QA ZIP, run its launcher and open http://127.0.0.1:4173. Use only the previously approved staging Google QA account. Sign in fresh, select a fixed fictional case, consent and explicitly request one preview. Verify the displayed wording and acknowledge if actually visible. The temporary experiment allows max 3 requests per UTC day and 4 total server-side; the browser limits 3 per session. No retry or alternate identities; no real CV data. Provider confidence refusal is valid safe outcome. The receipt is QA-only and never debits a real trial. No tokens, account details, local data or real model request text persisted.

Fixtures final-1/2/7/8 exactly match final Clef evaluation evidence. Cases 1 and 7 had actual accepted replays; 2 and 8 had actual confidence denials. Tests also construct synthetic valid envelopes for the latter two to exercise full strict validation. No claim of live integration or production quality.

Build with locked npm install, disabled target by default; staged QA build requires exact reviewed pinned origin and staging Firebase config for http://127.0.0.1:4173. Keep source pin null in version control and private build configuration separate. The server checks the exact allowed UID and fresh Google auth and owns all caps. Do not log bearer tokens or copy them out of browser memory.

## Sanitized diagnostics (source-only)

The diagnostic reports an HTTP status when the browser exposes one plus a predefined code. An exact safe denial envelope is required before its server code is accepted, including a matching status. Unknown codes, malformed/oversized bodies, strict 200 preview rejection, token failure, and transport/CORS/timeout uncertainty are separate. No URL, raw error, token, receipt, response body, identity or selected text is displayed or persisted as diagnostics. A browser transport rejection cannot establish whether a request reached the server. No successful inference, credit change or ACK may be inferred from a local attempt counter or an ambiguous response. No automatic retry is introduced.
