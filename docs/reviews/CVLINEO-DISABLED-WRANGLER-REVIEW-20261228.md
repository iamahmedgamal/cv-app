# CVLineo complete inactive Worker bundle review (2026-12-28)

Exact source parent `2f61b1f0f12e66c82c5954211b15492043e3174d`. This review adds an explicitly named, **non-default** Wrangler configuration only for local dry-run (not `wrangler.json` or an active deployment config). No existing hosted route, account, credentials, billing, backend binding or approved inference budgets were touched.

The configuration's literal name is deliberately a review-only placeholder. It has `workers_dev:false`, `preview_urls:false`, `routes:[]`, disabled observability, and exactly one private SQLite Durable Object binding, to the local `AccountAuthority` class. The only entry is `disabled-entry.mjs`: every public request returns HTTP503/no-store and no provider client is connected. The authority obtains no attestation by default and declines a private RPC reservation even with forged proof. Do not deploy this placeholder; in particular, its hypothetical migration is not a migration of any existing real namespace. No external AI binding or public route exists in the bundle.

`disabled-review-dry-run.mjs` refuses any configuration drift via exact structure comparison (including public routes, preview, service/env overlays, binding flags, account identity, non-disabled entrypoint). It calls only an existing absolute official Wrangler CLI's dry-run, with temporary HOME and no inherited credentials, cleans temporary bundle afterwards. A maintainer who deliberately changes the code or bypasses the wrapper is outside this check: no claim of an external enforced Cloudflare account policy.

## Reproduce locally

Install the existing simulator's exact npm lock in `product-authority` (Miniflare 5.20261217.1/workerd 1.20261217.1), then use an already locally installed official Wrangler 4.177.0 executable (its `bin/wrangler.js`). Never use ordinary deploy, `--remote`, cloud login, or a provider binding during this review.

```sh
cd services/ai-policy-lab/staging-ai-gate/product-authority
npm ci --no-audit --no-fund
node disabled-review-dry-run.mjs /absolute/path/to/wrangler/bin/wrangler.js
cd ../../../..
node --test services/ai-policy-lab/staging-ai-gate/*.test.mjs services/ai-policy-lab/staging-ai-gate/product-authority/*.test.mjs
```

Actual Node v24.24.0, Wrangler 4.177.0 output: Total Upload 12.60 KiB / gzip 3.63 KiB; sole binding env.ACCOUNT_AUTHORITY (AccountAuthority), Durable Object; `--dry-run: exiting now`. This is a **bundle size**, nothing was uploaded.

Full local 83/83 passed, zero failures, skips or cancellations, 7.65 seconds. Two new tests cover eleven structural drift variants and actual local workerd returning 503/no-store on seven request routes including alleged activation, plus rejected private capability/reservation in the canonical shard. Prior 11 workerd cases and 70 policy/SQLite cases remain passing; 12 actual workerd cases total.

## Hosted activation checklist — still HOLD, explicitly not executed

1. **Isolate** a staging account/namespace, pin the exact CVLineo OAuth/Firebase project and canonical verified UID, permitted HTTPS origin, and real retention/consent. Keep public Workers routes and frontend endpoints off while checks fail. Use existing verifier and reject arbitrary user/receipt identifiers; the new disabled config cannot authenticate or enable requests at all.
2. **Canonical budget**: bind all AI consumer routes to the same trusted account-global durable namespace and named shard after migrating/reconciling existing lifetime trial state. Confirm free-only allocation (10,000 neurons/UTC day) and current account scope from official evidence, provide trusted short-lived shared remaining budget and routing/privacy/ledger proofs; never set attestation booleans manually or use a delayed chart as live authority. Internal conservative reserve stays 64 units/request, 3 admissions/account/day, max 8,000/day; unknown provider completion latches globally across restarts/day changes. Do not clear latch automatically. No approved meter/attestation integration exists yet; leave disabled.
3. **Provider**: independently verify direct model route, exact expected model, returned usage, privacy and no uncontrolled consumers. Wire approved adapter and factual preview path only once these prerequisites hold. Recheck quality, auth and consent before allowing any user data; use explicit owner permission for any future synthetic hosted request. No production or billing enablement implied by local test count; no new live inference occurred here.
4. **External proof**: check hosted denial of other accounts, blocked origins, disabled/no provider invocation, current quota and actual disconnect semantics. Any unexplained result holds activation; do not repeat inference automatically. Verify safe cleanup before proceeding. A new actual deployment or model request is not part of this review.
