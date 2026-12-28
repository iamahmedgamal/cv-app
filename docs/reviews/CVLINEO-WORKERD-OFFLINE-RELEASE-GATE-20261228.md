# CVLineo real local workerd release-gate evidence (2026-12-28)

Exact starting remote source c816574a7bd3b2fdd301b2f7684842ff704d89ef was fetched and checked out before installing the existing repository lockfile with `npm ci --no-audit --no-fund` in `services/ai-policy-lab/staging-ai-gate/product-authority`. Node v24.24.0, npm 11.21.3, pinned Miniflare 5.20261217.1/workerd 1.20261217.1. Existing nine actual runtime cases passed, 9/9; no skipped tests.

Two additional cases replay saved fictional Arabic and English responses (fixtures 1 and 7 in clef-final-eval-20261227.json) through real local workerd front Worker A and the canonical private SQLite Durable Object, then send explicit acknowledgement through front Worker B. A generated fictional RSA bearer is validated by the actual staging verifier. The fixture adapter checks input state, facts, requirements, language and model before returning the existing saved response. Tests check exact original facts (including negative qualification), only R1 selected, review required, autoApply false, cross-account receipt rejection, one lifetime trial ACK, valid idempotent ACK replay, no second preview after UTC day change and runtime restart, and another account retains its own trial. No provider binding or new inference, production account, or external hosted service.

Full local run from repository root after adding both cases:

```sh
node --test services/ai-policy-lab/staging-ai-gate/*.test.mjs services/ai-policy-lab/staging-ai-gate/product-authority/*.test.mjs
```

81/81 passed, 0 failed/cancelled/skipped/todo, duration 17.06s. Includes 11 actual workerd cases and 70 other policy/Node SQLite cases. The latter continue to prove observed local abort branches; they do not establish that a remote Cloudflare disconnect always propagates to Request.signal. Actual workerd tests prove the shared SQLite Durable Object cross-worker scheduling, persistence, account/receipt uniqueness and saved bilingual route replay locally. No live model quality or real production account claims.

Release status: **HOLD production access**. This resolves missing local workerd verification, not hosted account-wide attestation or transport cancellation proof. Before actual launch: establish canonical shared private namespace and verified global admission/Free-plan/meter attestation, migration/deletion/retention/reconciliation, exact origin/auth/privacy boundaries, model quality, and controlled hosted integration proof. Public routes remain disabled; no provider secrets, billing, production activation, or additional live model call were performed.
