# CVLineo actual Cloudflare account read-only review (2026-12-28)

Observed approximately 12:56 UTC through the already signed-in owner's Cloudflare dashboard. This is a point-in-time private account metadata observation, deliberately redacted: no account ID, external service URL, user identity, secret value, token, or payload is recorded. Exact source parent `d044c35a99ba52175ba7b366357bcc4b45480808`, local bundle still disabled, 83/83 tests and Wrangler dry-run already complete. No account setting, code, deploy, auth, billing, route, secret, database record or provider request was changed.

## Observed state

| Site | Actual dashboard observation |
|---|---|
| Older CVLineo QA Worker (Dec 26) | Both Production and Preview Worker URL switches OFF; no custom domains or routes; QA_ENABLED=false. Bound to Workers AI and its original D1 fixture database. Logs enabled with invocation logging/persistence; do not reuse for user data. |
| Newer CVLineo smoke Worker (Dec 27) | Both Production and Preview Worker URL switches OFF; no custom domains/routes; QA_ARMED=false. Loopback test origin, old time-limited QA window, per-account secret remained encrypted (not retrieved). Workers AI plus private FixtureQuota SQLite Durable Object; logs/traces/issues OFF. No cron or queue consumers. |
| Workers current plan | Free $0 current. 100,000 worker requests/day; 10ms CPU/request. AI 10,000 neurons/day, resets at 00:00 UTC. |
| Workers AI Usage | Today 0/10,000 neurons displayed. Separate last-24h text generation chart 148.05 neurons; multiple model categories historically. Do not conflate rolling chart with UTC-day meter or claim absence of other AI consumers. |
| Durable Objects | 2 SQLite namespaces in account. Existing CVLineo fixture namespace 20.48 kB; account combined SQL storage 32.77 kB. Today's DO requests, errors shown in table, duration, SQL reads/writes all zero at check. Free limits 5 GB SQL storage, 100,000 requests/day, 13,000 GB-s/day, 5,000,000 SQL rows read/day, 100,000 SQL rows written/day. |
| Older fixture D1 DB | 28.67 kB storage, 2 tables, 0 queries/rows read/written last 24h in metrics dashboard. No table contents queried. |

No endpoint probe was made. Both prior test services remain administratively disarmed and inaccessible through their configured public Worker/Preview URLs. Bound AI still exists on those closed services, so closure is not proof that every account AI path uses a shared budget.

## What can and cannot be attested

- **Confirmed now only:** account is on Free, provider's dashboard reports daily allowance and then-current consumption, storage headroom and QA closure. This can support a bounded future synthetic test preflight. It is not a trusted real-time unattended quota feed or persistent permission.
- **Not confirmed:** canonical shared AccountAuthority namespace/class is not present in the dashboard namespace list; existing FixtureQuota is different and must not be silently reused, copied, reset or substituted. Account-wide AI consumer routing/retention/trial migration/real transport identity and hosted model quality not proved.
- Existing `readAttestation` must still return null. Source code must not turn the above observation into a hardcoded `sharedRemaining`, fresh timestamps, or true global routing/privacy/trial assertions. Existing attestation TTL is at most 60 seconds. Keep production HOLD and frontend endpoint disabled.

## Future isolated one-shot staging sequence (not executed / not authorization)

1. Obtain a fresh explicit scope covering any future hosted deployment/test. Preserve currently closed routes, existing private fixture data and other apps. Keep new private authority and consumer separate from QA fixtures, production and unrelated account services. Use the inactive dry-run as structure only, never deploy the dummy review namespace.
2. Establish one canonical private SQLite authority, shared across *all* approved AI consumers with the one named shard after reconciled ledger migration. Ensure no untracked AI callers and no provider logging/external exports; actual authoritative quota/meter reconciliation. Prove exact Firebase UID/project, pinned origin, data minimization and fail-closed default without an AI model request. Do not enable anything while missing trusted attestation.
3. Only with a separately approved fictional request and fresh Free-plan/day-meter verification, apply the conservative pre-admission budget (64 reserved units, 3 per account daily, 8,000 global ceiling). No auto-retry or real CV data. Use one synthetic selected whole-facts case with factual validation, explicit displayed-preview ACK, and record redacted evidence. Unknown completion latches the authority, no automatic reconciliation.
4. Immediately disarm and close any temporary staging public/preview route; verify both switches OFF, disabled flag, no custom routes, and actual usage afterward. Production rollout remains a separate decision.

No follow-up provider call or deploy is authorized by this evidence file. Existing review code is unchanged.
