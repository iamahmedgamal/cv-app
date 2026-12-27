# Hosted fixture-only replay diagnosis (offline)

This is a test-only snapshot, not a deployable Worker. No Cloudflare or Firebase credential, account, endpoint, production flag, raw CV or user data. The actual temporary QA route remains closed/disarmed. No model requests were made during this reproduction.

- Hosted worker source snapshot matches the actual previously deployed QA core SHA-256 `ac232b0b1582fe605694e61684f45be559e91f16dfb9814ee16b366119fd820c` (private approved QA source; contains no UID). Original fixed fixtures and renderer from provider source `f24f424d3ea9002aa35c7d7860ced76e12a30712`; actual diagnostic harness from `e59fe7d45ff154e3516baca5d6c7b23183aff828`. Existing exact Google JWT verifier is used with a generated fictional RSA key; no real credentials. Recorded fictional Clef responses from committed `clef-final-eval-20261227.json` are replayed, never an online provider.
- Actual local Miniflare 5.20261217.1/workerd 1.20261217.1 uses the real SQLite Durable Object, exact request/response schema, explicit CORS preflight, client token/session lifecycle, strict preview renderer, ACK, caps and unknown latch. Local transport emulates browser abort: server may still finish.
- Owner's actual one generic preview attempt at 18:34 remains unconfirmed; no sanitized HTTP status was captured. Replay is evidence of two possible mechanisms, not a diagnosis of live attempt or billing. Earlier owner authenticated disarmed503 and external GET404, origin403, no-auth401 had passed.

## Baseline and minimal change

Actual baseline **5/5** diagnostic integration tests pass when the delayed case expects the original client failure: fake cold certificate lookup 4.8s + offline replay 11s causes client `TIMEOUT_UNCONFIRMED` at 15,012 ms; underlying server completes, next same fixture 409 (no double admission). This can consume a QA attempt without visible preview. Production certificate timeout is 5s and provider timeout 12s, so the previous 15-second client deadline was shorter than the bounded server work (17s before transit/DO/SQL). A 30-second client deadline adds margin; cloud latency can still exceed it and remains unknown, never retry or assume credit.

Actual patched run **5/5** passes: same delayed replay returns accepted preview at 15,942 ms, explicit no-credit QA ACK succeeds, duplicate remains 409. The recorded final-2 and final-8 low optional-confidence response still gives exact HTTP422 `UNCERTAIN_CHOICE` and no ACK; final-1 accepted response preserves negative mandatory fact; third admitted fixture hits daily cap and fourth rejects. Unexpected model response gets 503 and future fixture 409. Stale auth/wrong UID deny 401, CORS transport denial remains unconfirmed, token failure distinguished. No auth, consent, renderer, quota or trial logic relaxed. No endpoint pin introduced.

Reproduce from this directory with Node24:

```
npm ci --no-audit --no-fund
node --test hosted-harness.test.mjs
```

The optional `EXPECT_BASELINE_TIMEOUT=true` switches the delayed test's expected outcome for the unmodified e59 client, not server behavior; only use on exact old client. A passing patched run proves local integrated behavior, not hosted provider or real user success. No further hosted request is authorized by this checkpoint.
