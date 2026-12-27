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

## 2026-12-27 real provider smoke and source-only binding seam (still HOLD)
The approved isolated Worker `cvlineo-ai-smoke-20261227` used authenticated
Cloudflare dashboard *draft preview* (the AI fixture code was never deployed).
The initial inert Hello World URL was disabled before AI binding; before and
after the test both production and version-preview URLs were off, and no custom
routes existed. The account was Workers Free, daily meter 20.66/10,000;
three actual direct binding calls returned HTTP 200, finish `stop`, JSON, and
response-reported 3.23636365 + 2.44545460 + 3.11818171 = 8.80 neurons. The
account meter did not immediately refresh, so no claim of accounted delta.
The final active deployed version 3d5f6771 is unconditional HTTP 404; the
original QA Worker and secret were not changed. Only fictional snippets used.
No additional live model request has been made in this source checkpoint.

| Fixture | Content outcome | Returned model ID | Strict gate |
|---|---|---|---|
| Arabic rewrite, helped review 15 invoices per week | Role changed from assistance to sole review; added financial qualifier and nonliteral missing info | exact Gemma4 | reject |
| English rewrite, weekly Excel stock list for 3 stores; explicitly not managing staff | Main facts preserved; changed digit to word and omitted explicit negative scope | Gemma4 `-external` | reject |
| English cover, volunteered at event for 20, registration support | Faithful aspiration and evidence | Gemma4 `-external` | reject pending routing/privacy |

Transport/inference passed 3/3. Human content sanity review 2/3 (strict
validation 0/3); this is not the 6+30 gate, nor a real user-data release.
The new `provider-binding.mjs` consumes the selected-text staging contract.
It invokes only `env.AI.run(exactModel, {messages, ...})`, no gateway, fallback,
retry, stream, function call, user identifier, or body logging. Preview validation
requires a single final assistant JSON, exact model ID, bounded reported token
and neuron usage, evidence literal in source, missing requirements literal in
job only, numeric and known role/negation/tool/time anchors plus explicit
financial-qualifier guard. Any unexpected model (including `-external`) or
unverified billing telemetry denies and latches reconciliation; no trial debit
or output. The heuristics catch specific audited errors, **not arbitrary semantic
fabrication**. User must compare and explicitly choose Apply after preview;
ACK confirms display only and must never itself apply/save the draft.

The existing synthetic handler remains `mode:synthetic-fixture`; actual-binding
contract seam returns `mode:ai_preview`, top-level proposed/evidence/missingInfo,
receipt, expiresAt, trialState pending_delivery_ack, requiresUserReview=true,
autoApply=false. ACK uses the same body and `mode:ai_preview` response, receipts
are bound to the server mode so fixture receipts cannot be renamed real. A
server-owned literal synthetic fixture allowlist prevents arbitrary submitted
snippets from reaching the seam, even with a valid staging JWT. The public
Worker and DO fetch are still unconditional 503. All proof conditions must be
supplied by a trusted server capability bridge, not client flags. Current proof
is **insufficient** and not stored as ready. No real account/global durable
meter, route attestation, capability provider or hosted HTTP activation is wired.
The staging ledger is not a separate production wallet, and the current
loopback evaluator is not a substitute for atomic account-wide permit+settlement.

### Routing/privacy decision
- https://developers.cloudflare.com/workers-ai/platform/data-usage/ (Oct 16):
  standard stateless Workers AI inference has no content retention after serving
  and no model training, subject to legal/security exceptions; customer-directed
  storage, prompt logging/caching and third parties are different cases. Metadata
  can be retained. This is not a blanket guarantee for external routing.
- https://developers.cloudflare.com/changelog/post/2026-08-07-workers-ai-unified-billing/
  documents a unified binding/API for hosted or supported third-party models;
  https://developers.cloudflare.com/ai-gateway/features/routing/multi-provider-routing/
  (Dec 24) describes routing and allowlist headers for AI Gateway, not a guarantee
  that a direct Workers AI `-external` suffix is safe or a hosted-only pin.
  No primary documentation located that explains this exact returned suffix or
  proves exclusive Cloudflare-hosted processing on this direct binding. Do not
  infer a particular external processor or automatically use a gateway. A
  post-response model check cannot protect data already sent; no real applicant
  text while routing is unresolved. Require verified hosted-only routing and
  applicable privacy/retention terms BEFORE any user-provided text can leave app.
- https://developers.cloudflare.com/workers-ai/platform/pricing/ (Dec 23): Free
  10k/day UTC reset; over-limit requests fail. Gemma4 remains Free per July 28
  changelog above. Do not activate paid, credits, automatic fallback or add keys.

Node v24.24.0: focused 72/72 passing (16 staging gate tests, 28 existing adapter,
28 existing capability gate), including deterministic replay of observed Arabic
role/financial error and returned `-external` IDs; exact staging authorization,
synthetic allowlist, stale/missing capability, receipt mode isolation, live
adapter seam mocked binding, reconciliation latch and no persistence. No actual
additional provider execution or app integration/deployment. The report records
actual smoke separately from all later deterministic tests.

## Alternative GLM real smoke (2026-12-27) and safer cover candidate
The owner explicitly approved six further fictional tests on alternative
`@cf/zai-org/glm-4.7-flash`. Official model page
https://developers.cloudflare.com/workers-ai/models/glm-4.7-flash/ lists
Cloudflare-hosted, zero retention and 100+ languages; the July 28 changelog
explicitly lists Free. These claims do not prove alternate routing impossible.
Same already-closed private QA Worker; both public URL switches verified off
before draft, only direct binding authenticated dashboard HTTP preview; no
provider draft deployed. Six actual distinct responses HTTP200, `stop`, exact
returned model ID all 6, no `-external` observed. `store:false`, reasoning off,
320 max completion tokens, direct binding and no gateway. The pre-test account
meter was 29.46/10k, which confirms previous Gemma +8.80 neurons; GLM total
21.72160077 response-reported neurons, immediate account meter unchanged
(account meter delay, no claim of later delta). Closed final version c3c66d33
has only unconditional404, production and preview URL switches off, no routes.
No old QA credential, real CV, payment/plan change, or additional model call.
The complete sanitized actual prompt/output/token/quality evidence is
`glm-smoke-20261227.json`, omitting account/user/response IDs. Human fact sanity
3/6, good useful faithful rewrite 1/6, cover pass 0/2; strict schema/style/task/
role/evidence 0/6 (English `3` → `three` is style only, not fabrication).
The English cover fabricated scheduling experience and placed job text into
its evidence; Arabic cover lost voluntary status and failed the requested task.
This is why a polished-sounding unrestricted model must not create facts.

`cover-selection.mjs` is a new **source-only, no-transport** candidate, not a
new product feature or second job-packet implementation. Current local client
already has `reviewedCoverFacts`, `buildReviewedCoverLetter`, explicit visible
fact check and independent draft packet (`docs/reviews/CV-LOCAL-JOB-PACKET-20261227.md`,
web client checkpoint 343fd6e). That remains free. The candidate takes only
whole already-visible summary/example facts explicitly confirmed by user, plus
individually reviewed literal job requirement phrases; no full profile/JD,
contact/hidden field, name/role/company/identifier sent. Partial substring of a
fact (which could silently remove a negation) is rejected. User can mark facts
optional individually; all required facts mandatory. A frozen plan stores local
revision and trusted source snippets. Future client must derive that revision from
active UID/session epoch, CV ID + content revision, and invalidate on any change.
Local view-model must supply actual visibility-filtered facts; module itself
cannot prove a CV's contents true or a field visible. `fixtureOnly` is a lab
flag, not a data privacy promise.

A prospective model may select/reorder IDs only. It sees bounded descriptions
of confirmed facts/requirements as untrusted data (no arbitrary entire job
posting or user identifiers); it cannot return factual prose, numerical scores,
new claims or tool requests in the strict two-array result. Unknown, duplicate,
missing required, malformed or extra IDs/keys cause `existing-local-fallback`.
Immutable renderer emits source facts byte-for-byte in a bilingual fixed shell;
selected requirements appear as items offered for interview discussion, never
claimed as credentials. The output is always `selection-contract-fixture`,
`requiresUserReview:true`, `autoApply:false`, `creditState:unchanged`. It is not
AI quality proof, no application submission, no save, no external send; local
packet/editor should offer explicit preview and user apply only once integrated.
No preview ACK, trial ledger, routing or HTTP handler is wired for this new
selection schema. Existing secure free-only capability, authenticated staging
identity, atomic account-wide meter/credit and explicit eventual display ACK
remain mandatory before any real transport; don't conflate existing text route
with this separate proposed ID-based route. Need actual reviewed quality and
repeated verified hosted-only routing, not simply the six exact-ID observations.
No automatic sending even if provider label says Cloudflare-hosted. No actual
model selection for this candidate has been run; pure deterministic tests only.
