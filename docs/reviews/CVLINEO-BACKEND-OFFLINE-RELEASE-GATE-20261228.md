# CVLineo cover backend: observed abort and persistent AR/EN release-gate integration

Exact source base `0f71583d6641079ccbfc57c723994ee394821761`. Earlier live fixture evidence `b0db53f31d3d7aa40272fc62e58927b50e73d413` was one isolated owner-approved fictional request, closed afterward. This revision **does not reopen** that service, invoke a model, create a deployed route or enable product transport.

## Concrete server change

An observed Request.signal abort is now checked (1) before product preview work, (2) after capability before reserving quota, and (3) both before and inside the provider invocation microtask. If abort is observed after reservation but before invocation, the existing atomic authority completes the request as known failed, preserving the free trial but conservatively retaining the daily reservation. A known result after an observed disconnect cannot be delivered as a proposal/receipt. An unknowable started-provider result remains unknown and globally latches the authority, even when the client disconnected. Never refund a daily attempt, guess a balance, automatically try again, or debit the lifetime trial without a valid explicit ACK.

This is a **best-effort runtime signal**, not a guarantee of remote cancel: Cloudflare compatibility/runtime must actually propagate disconnects, and a provider invocation already started cannot be recalled. Existing explicit authenticated revoke and persistent expiry/unknown handling remain authoritative. A disconnect after receipt creation but before delivery may still leave a pending receipt, with no trial debit unless acknowledged. All original origin/auth/canonical JSON/selected-whole-facts/privacy/quality gates stay in place; provider and product configuration remain null/unwired.

## Actual local verification

Node 24, genuine file-backed SQLite (`node:sqlite`) running the exact authority class with a minimal local DurableObject storage adapter; generated fictional RSA bearer signatures through the actual staged Firebase verifier; two simulated frontend handler/account paths; actual saved fictional Arabic fixture 1 and English fixture 7 model responses. No actual network/provider, no private account/CV input. Five new cases:
1. Both languages preserve exact positive and negative whole facts and choose the actual verified supported requirement R1. Same trial authority binds receipts to the account, only display ACK consumes once, duplicate ACK idempotent, cross-account ACK denied, next-day/restart cannot grant another lifetime trial; stored rows contain hashes/state not facts.
2. Disconnect observed after capability but before reservation: zero rows, zero provider calls.
3. Disconnect observed immediately after atomic reservation before provider invocation: known failed, zero provider calls or trial debit, one daily reservation consumed.
4. Known provider fixture response after observed disconnect: no proposal/receipt or debit, no retry, attempt retained.
5. Started unknown provider outcome after observed abort: unknown state latches global capacity across restart/day, no trial debit.

**70/70** existing and new local staging policy tests passed, 0 skipped (65 existing root tests + 5 new). Reproduce:
```
node --test services/ai-policy-lab/staging-ai-gate/*.test.mjs services/ai-policy-lab/staging-ai-gate/product-authority/local-sqlite-product-integration.test.mjs
```
Node local adapter is real SQL but **not** a Cloudflare runtime/concurrency proof. The prior Miniflare/workerd two-front fixture suite (9/9 on its original review) was not re-run here because Miniflare dependency is absent. Before staging, rerun it with exact lock and require green; validate real Request.signal semantics without any extra provider invocation.

## Developer integration checklist (future explicit staging permission required)
- Keep existing disabled public worker, null origins, closed QA switches, no paid tier; use one server-pinned exact allowlisted origin and verified canonical Firebase principal, no user-selectable provider, shard or entitlement.
- Use exactly one authoritative private SQLite account-wide namespace, trusted real Free-plan/provider/privacy attestation and centralized global admission. Migrate/reconcile real trial state before enabling; prove all legacy/manual/other app AI usage is routed or globally bounded. Real operational attestation source, retention/deletion and reconciliation remain a HOLD; no invented usage or live balance.
- Keep strict API version and whole-fact reviewed consent contract. Do not accept full CVs, contact fields, raw drafts, provider-selected invented facts or credentials; no raw logs, retention or storage of text. User may keep local draft; online ACK is separate from local apply.
- Do not enable billing/Pro entitlements; no checkout/Play/ads until verified server callbacks, explicit plan and terms review. No model request without a new narrow approved staging scope; begin only with disarmed route ACL checks, verified bypass denial and strict closure.
- Actual provider quality under representative AR/EN, real account-scoped release security and a verified deploy/rollback/runbook are still required. This local integration is meaningful progress, **not a release or production authorization**.
