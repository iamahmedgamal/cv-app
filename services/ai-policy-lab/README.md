# CVLineo AI credit policy laboratory (v2 draft)
Independent source-only supplement targeting local unpublished CVLineo base `2952308727a5107e7b22e5b69e15f9749d27552a` (iamahmedgamal/cv-app). Base/path existence checked by owner-assigned CV agent: neither services/ nor dashboard/ existed in git ls-tree. The remote connector returned 422 for that unpublished SHA; no remote checkout or git mutation made. This package contains only new directories services/ai-policy-lab and dashboard/ai-policy-lab; no existing contract or app/engine changed. Existing v1 worker contract remains locked and unchanged.

## Run locally
Python 3.12+ stdlib, timezone data for Africa/Cairo, no npm install. From repository root:
```sh
cd services/ai-policy-lab
python -m unittest -v test_policy
python server.py --db ./local-lab.sqlite --port 8765
```
Open http://127.0.0.1:8765/ in your own browser. The server prints a randomly generated admin token; enter it locally. You may supply a private environment variable CVLINEO_LAB_ADMIN (min 24 chars) rather than generate. Never use real credentials. Server binds loopback only; keep it there. No outward network requests. The token is never bundled or saved to browser storage. All provider, rewards, sales default OFF; toggles enable **synthetic mocks only**, no actual model, advertising, purchase, revenue, cloud, account sign-in or payment. To exercise create synthetic user, activate all 3 simulated switches and Android placement, save with reason, seed a synthetic user, claim trial, simulate reward/purchases/run, rollback to v1. No real data. Database files not included; delete disposable DB after lab. Arabic RTL default, EN toggle for LTR. English digits.

Browser regression: test_browser.py requires installed Playwright Chromium (or CVLINEO_TEST_CHROMIUM=/absolute/path). Running it here failed because /usr/bin/chromium symlink pointed to missing binary; official browser-only download was blocked HTTP 403 and stopped. Browser test script included for a verified environment; no screenshots or runtime visual pass claimed. Node syntax PASS. Python 18/18 actual suite, log test-results.txt. HTTP test uses actual localhost stdlib HTTP server. No screenshots claimed.

## Draft v2 API for existing independent Native/Web fixtures
Authorization: verified backend canonical opaque UUID account principal, same identity as sync lab, NOT install ID, email, or client-provided account. Lab seeds only via admin. New onboarding requires sign-in (Google, LinkedIn when actually configured). Offline returning session can edit/export locally; preserve legacy local drafts migration/recovery. No real auth implementation here.

GET /v2/ai/status with user bearer:
```json
{
 "version":1,"balance":0,"trial_claimed":false,
 "reward":{"enabled":false,"remaining_today":3,"reset_at":"2026-12-27T22:00:00+00:00","credit_amount":1,"web_available":false},
 "actions":{"paragraph":{"cost":1,"enabled":false},"bullets":{"cost":1,"enabled":false},"draft":{"cost":3,"enabled":false},"tailor":{"cost":3,"enabled":false},"cover_letter":{"cost":1,"enabled":false},"interview":{"cost":1,"enabled":false}},
 "provider":{"available":false,"reason":"AI unavailable; core editing/export stays available"},
 "offers":{"pack":{"credits":10,"sku":"lab_credit10","price_hypothesis_egp":39},"pass":{"credits":35,"days":30,"sku":"lab_pass30","price_hypothesis_egp":49},"mock_enabled":false},
 "local_core_free":true,"lab":true
}
```
reset_at is calculated next Cairo midnight in UTC, above illustrative. POST /v2/ai/trial {}: {granted:boolean,balance:int}. POST /v2/ai/reward-intent {placement:"android"}: {intent,expires(epoch seconds)}. Android reward client never grants itself; mock admin simulates verified server callback. POST /v2/ai/run {idempotency_key,action} returns {request_id,action,credits,status,mock:true,balance}; reserve/settle are server-private. No CV text accepted and no actual AI output. Catch 401/403 authentication, 402 balance, 409 conflict, 429 cap, 503 disabled. Retries use same request ID for same action/account; no duplicate debit. Do not infer success from HTTP 200 unless status committed. Payload and outputs are lab fixtures only, not frozen production schema.

Admin bearer endpoints GET /lab/admin/policy, /audit, /metrics; POST /policy with {policy,expected_version,reason}, /rollback {target_version,expected_version,reason}, /seed-user {uid}, /mock-reward {tx,intent,user,placement,amount:1}, /mock-purchase {tx,user,sku,state:"PURCHASED"}. All admin endpoints lab-only. HMAC mock callbacks are not Google SSV. No production endpoint shares these mock handlers.

## Tested safeguards and limitations
- SQLite BEGIN IMMEDIATE serializes account/outstanding state, one verified trial once, 1 per completed reward with unique tx and intent, at most one pending intent/account. Default 3/day and cooldown; new policies affect future grants; legitimate existing intent honored until 10-minute expiry. Unique purchase tx/owner, no grant for pending, permanent 10-credit and 35-credit/30-day lots, earlier expiry spent first, no subscription auto-renew. Price hypotheses 39/49 EGP only.
- Atomic reservation allocates lots, commits on simulated success only, releases on failure/outage/timeout, idempotent repeat, no negative balances, expiry cannot be revived. Ledger counts **all** attempts conservatively toward day/month/global and user capacity (including failures, simulator never calls provider). Disable new trial/reward/sales when global budget unavailable; honor prior valid callback; preserve credits and local core. Mock usage budget units are action credits, not real provider token billing. Production must reserve actual tokens/requests/concurrency from provider's approved hard limits before issue/use, not merely count credits.
- Validated policy shape, bounds, fixed 1 credit trial/reward, locked local core and same model/feature cost across tiers, web rewards cannot be switched on, optimistic revision, immutable history and rollback as new revision. Corrupt policy returns safe OFF defaults; no private runtime config exposed. Auditing records synthetic actor/reason/version. Current API has no production revenue/refunds/revocations, no real payment or provider.
- HTML/CSS/JS dashboard source, RTL/LTR toggle, labels/minimum input size/contrast intent and responsive layout; actual visual/accessibility pass on a real browser remains pending.
- Mock admin fixtures trust local administrator and HMAC secret; no generic unauthenticated seed/settle. No production secrets embedded. Loopback host/origin/CSP protections; never expose this server to public internet.
- Mandatory sign-in and shared OAuth subject mapping, merge/recovery, encrypted storage/backups, access token expiration/rotation, cross-device ledger storage, provider and receipt verification are future integration gates. Production SQLite equivalent must support atomic durable transactions; no claim distributed multi-instance correctness from lab. Native/web clients currently independent synthetic fixtures, not live service.
- A user may purchase repeated packs or 30-day nonrenewing passes; production must freeze credit amount/terms per offer revision, validate product/account from store, preserve existing purchases, handle refund/revocation and secure restore; don't accept client SKU amount/price. Mock transaction only grants current explicit plan and does not simulate charge/refund money.
- Real AdMob callbacks require ECDSA/key-id verification, transaction_id uniqueness, nonce bound account/placement, authorized inventory, validity and no clicks incentivized. Web reward inventory unapproved, remain disabled. App uses native approved billing with actual localized ProductDetails; web payment not designed/activated. [Play security](https://developer.android.com/google/play/billing/security), [payments policy](https://support.google.com/googleplay/android-developer/answer/9858738), [AdMob SSV](https://developers.google.com/admob/android/ssv).
- Raw CV/PII must never be passed through free Gemini per [terms](https://ai.google.dev/gemini-api/terms); only genuinely nonidentifying user-approved minimal text under compatible terms, preferably on-device. Age and region limits also apply. No paid tier or API activation. [Remote Config](https://firebase.google.com/docs/remote-config/) only public policy hints, never API keys/ledger authority. Provider down disables AI only, no charge/no lost draft, no core PDF gate.
- Actual eCPM and revenue are null until a verified report exists. Break-even use observed rewarded eCPM/1000, actual verified credit issuance, usage and provider costs; no Egypt RPM guess.

No main pushes, deployment, account creation, billing activation or user PC access. Test source/results contain only synthetic data.
