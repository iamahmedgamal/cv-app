# CVLineo staging AI route and lifetime cover-trial gate (source-only HOLD)
 
Pinned independent base 8c7ea6b6f9829c543432a77eb54975a8586fc589.
All files additive; existing UI, authoritative credit policy, workers-ai adapter,
rules, Firebase project, Cloudflare account, worker deployment and production
remain untouched. No new wallet or real provider binding. The public Worker and
DO fetch entry points are intentionally hard-disabled (HTTP 503), even if a
flag is set. The localhost fixture handler is not a deployable AI service.
 
## API contract tested against synthetic local data
- POST `/v1/staging/ai/preview`, JSON exact keys:
  idempotencyKey (16–100 opaque ASCII), action (paragraph/bullets/tailor/
  cover_letter/voice_to_cv), locale ar/en, sourceSnippet (max 360 codepoints),
  jobExcerpt (max 260, required for tailor/cover_letter), consent true,
  consentVersion `cvlineo-staging-selected-text-v1`.
- Use HTTPS for any eventual real route. The current synthetic handler only
  accepts literal HTTP 127.0.0.1 and a server-injected synthetic provider.
  Firebase Bearer JWT verifies RS256 signature, exact project `cvlineo-staging`
  audience/issuer, exact privately approved QA UID and Google provider,
  expiry/issuance/auth age <=10 minutes. Google signing public certificates use
  the documented fixed HTTPS endpoint, bounded fetch/cache; unknown key denied.
  No client UID/tier/admin fields. No tokens/PII in logs. No live Firebase
  user or Google token used in tests. Token revocation is not checked: this is
  staging-only, recent sign-in guard; future authorized real route needs
  revocation/disabled-account strategy, exact staging origin, HTTPS and rate
  limiting before auth lookup. Never disclose the private QA UID.
- Client must show the redacted selected facts and role excerpt before explicit
  consent. Obvious PII, full CV sections, injection, excessive size, malformed/
  duplicate keys fail before inference. Heuristics are not an anonymization
  guarantee; do not use real CV/contact data in staging.
- Fixture success returns `mode:synthetic-fixture`, proposed/evidence/
  missingInfo, opaque receipt, expiry, requiresUserReview:true and autoApply:false.
  **The fixture merely echoes explicitly selected fictional evidence**; it is
  not generated AI or cover-letter quality proof. The public entry point never
  returns this result. Existing SDK UI must not consume fixture mode as real AI.
- POST `/v1/staging/ai/ack` after the client has actually displayed the
  preview: exact idempotencyKey and receipt, authenticated same verified UID.
  One lifetime successful cover-letter trial is consumed only on valid
  display acknowledgment. Same ACK replay returns the same outcome without a
  second trial. Duplicate preview ID never reruns. A missing/lost preview
  expires in 120 seconds without trial charge, retry with fresh request ID
  (provider physical reservation remains charged); invalid/failure no trial
  consume. Receipt stored as SHA256 only; source, job, result, token, raw UID
  never stored. ACK is not auto-applying or saving the CV.
- `voice_to_cv` returns PRO_NOT_VERIFIED; no recording/transcription upload.
  The intended separate once-successful-voice trial/verified Pro path must use
  its own authoritative policy entitlement without consuming the cover trial.
  Existing provider adapter does not implement voice or cover letter; never
  mislabel a rewrite as a complete role-tailored cover letter.
 
## Atomic ledger and physical quota
`TrialLedger` reserves one global in-flight lease, unique UID-digest+
idempotency per attempt, 3 attempts/UTC day, 64 conservative neurons per attempt,
2,000 CV slice and 8,000 shared cap. An actual account-wide free-plan capability
meter is still required; local sharedRemaining fixture is not account proof.
Failure/timeout retains attempted physical reservation; timeout/unknown
outcome/crashed expired inference latches reconciliation, no further inference.
Successful preview reserves lifetime trial until ACK/expiry, not before.
SQLite-backed DO transactionSync primitive persists only bounded metadata in
one state row; never use separate D1/KV credit balance. 1 QA digest only and
1000-request lifetime laboratory cap (no unbounded growth). A future live
bridge must integrate with the **existing authoritative account/credit policy**
rather than promote the staging ledger as a parallel production wallet.
Free model quotas/reconciliation and actual all-project consumption need
authoritative durable validation before provider activation.
 
## Provider and deployment gate
Current Cloudflare official documentation:
- https://developers.cloudflare.com/changelog/post/2026-07-28-models-require-workers-paid/ explicitly states
  @cf/google/gemma-4-26b-a4b-it remains on Workers Free (paid-only models in
  different list; search snippet alone misleading).
- https://developers.cloudflare.com/workers-ai/platform/pricing/ — 10,000
  neurons/day on Free, daily UTC reset; no overage on Free, never activate paid,
  gateway credits, fallback or alternate account.
- https://developers.cloudflare.com/workers-ai/models/gemma-4-26b-a4b-it/
- https://developers.cloudflare.com/workers-ai/platform/data-usage/
- https://firebase.google.com/docs/auth/admin/verify-id-tokens
- https://developers.cloudflare.com/workers/runtime-apis/nodejs/crypto/
- https://developers.cloudflare.com/durable-objects/api/sqlite-storage-api/
- https://developers.cloudflare.com/durable-objects/platform/pricing/
 
Use existing `workers-ai/capability-gate.mjs` with its exact 6/6 real binding
smoke cases, 30+ bilingual reviewed holdouts, no-charge proof, shared meter,
authoritative durable reserve/permit/outcome/settlement/compensation/
reconciliation. This checkpoint does not substitute a mock for those gates.
Real role-tailored cover output requires dedicated validation and reviewed
quality tests; voice requires independent quality/privacy/entitlement/limit
proof. Use only synthetic text and dedicated approved staging identity for
first real test. No deployment config deliberately included; no user action
to create a paid service, token or account. Do not deploy from this checkpoint.
 
## Tests
`node --test worker.test.mjs` on Node24.24.0: **10/10 actual passing**.
Real RSA-signed synthetic JWTs and real Node SQLite file transactions (including
close/reopen), wrong issuer/aud/UID/provider/expired/forged/stale tokens,
public route disabled, redaction/consent/duplicate JSON/voice denial,
valid preview/ACK/replay, lost preview, malformed/fabricated output,
quota failure/retention, concurrent global lock, timeout reconciliation,
Arabic evidence and no content persistence. A prior failed fixture exposed
plural instruction injection guarding and was corrected; final 10/10.
No actual Cloudflare workerd/DO deployment or provider call, no live Firebase
token/project/real candidate data. Existing strict provider adapter tests and
true durable global account integration remain separate.
