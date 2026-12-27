# CVLineo hosted staging architecture review — not deployed

This folder is a local Cloudflare Workers runtime lab and a deliberately disabled hosted source candidate. It does **not** create a Cloudflare Worker, service binding, public URL, database, credentials, subscription or model request. Keep the separate temporary model-smoke Worker closed. The default export of `disabled-entry.mjs` is unconditional 503. The review Wrangler file is deliberately named `wrangler.review.toml` and has no AI binding, no public or preview URLs, no real QA UID, and no account attestation.

## Proven locally

Install from public npm registry with `npm ci --ignore-scripts --no-audit --no-fund`; then `npm test`. Miniflare 5.20261217.1 and workerd 1.20261217.1; Node 24.24.0. Actual 2/2 workerd integration tests pass; underlying 94/94 Node tests pass. Tests generate a fresh fictional RSA key pair in memory and use fake typed model results; no Internet or personal data. Actual workerd SQLite Durable Object `transactionSync` serialization and persisted ACK after full runtime shutdown/restart, one success/one 409 on concurrent requests, correct UID/JWT rejection, fixed fixture allowlist, adversarial fixtures absent, wrong shard denied, default hosted Worker and disabled DO denied. This is not a real Firebase sign-in or hosted Cloudflare proof.

## Exact routing architecture

A future authorized private Worker/service-binding ingress can call `dispatchPrivateTyped(request,env)`; it forwards only the two exact POST paths, content type, bounded content length, and Firebase bearer to the single named `ACCOUNT_LEDGER` Durable Object `cvlineo-account-ai-staging-v1`. No caller-chosen DO ID, arbitrary endpoint, raw CV, provider selection, or cross-app query. The DO enforces its actual ID versus the same namespace and uses the already-proven fixture bridge with a single TrialLedger in SQLite, mode-bound receipt, fail-closed preflight, no content persistence. Existing worker.mjs default is unchanged.

## Deployment hold — exact minimal next steps

1. Establish the real account-wide quota authority: every AI-consuming project in the Cloudflare account must use a **single** atomic reservation authority or be disabled while this staging trial is enabled, with explicit separate app budgets. The DO proven here covers only CVLineo staging. It cannot observe or reserve against bypassing workers, raw API calls or other apps. A delayed account meter is not an atomic reservation, and a fake capability boolean is not proof. No second credit balance. Obtain a current Free plan/no-overage confirmation and server-side account allowance proof; preserve headroom and fail closed on missing/stale/unknown usage.
2. Only after owner explicitly authorizes private deployment, instantiate the disabled review entry with an isolated QA Worker/DO SQLite migration and **both public and preview URLs OFF**, with no production URL. Confirm config and access before any real binding. Keep its default HTTP 503. Bind the private staging ingress exclusively via explicit service binding, use authenticated QA client origin and exact Firebase staging UID. Never expose the internal DO directly; verify real Google cert lookup, exact issuer/audience/provider/recent auth, and revocation posture. Supply QA UID as private environment config, not source.
3. Bind a verified server-owned account quota/route attestation implementation to readCapability (currently null), with no logs, no AI Gateway, no external routing. Prove that every request actually uses the same named global atomic shard; do not simply set flags. Configure exact direct hosted Clef model only after user authorization. Retain fixture-only inputs and explicit consent; do not allow real CV.
4. Run exactly the separately authorized synthetic staging sign-in→preview→display ACK and replay tests, check real meter, confirm no data persistence or unwanted public route. General quality and live personal-data privacy remain separate gates; no production deployment or model testing authorized here.

Official references:
- https://developers.cloudflare.com/durable-objects/api/sqlite-storage-api/
- https://developers.cloudflare.com/durable-objects/api/namespace/
- https://developers.cloudflare.com/workers/testing/miniflare/
- https://developers.cloudflare.com/workers-ai/platform/pricing/
