# CVLineo — integrated safety review handoff (internal source only)

This branch combines two independently verified, disjoint follow-ups above the native guard candidate. It is a review target, **not an approved production release**. No live Google account, real CV, production Firebase access or rules change, API token activation, payment, deployment, release build or workflow change occurred.

## Exact source anchors

| Checkpoint | Commit | What it proves |
|---|---|---|
| Web guarded sync + local auth harness | `0d88ab53eeb2aafff61050c9ef3352b48a417973` | Source changes and fake-SDK/pure local tests |
| Native atomic sync guard + intent metadata | `e68206424ad2ed8936d83933467b14c42ea18d3c` | Native compilation and core tests on the exact isolated source |
| Crash-safe local trash operation | `bcaa97465c435cc0c1901281502865eb259fc121` | Actual Java host journal crash tests; Android Kotlin integration still unrun |
| Official emulator test extension | `8bc0c0fd3d7c0c9ebbe3e149678fb3d6cbdac36d` | Real local Auth and Firestore SDK emulator contract |

The trash branch changes seven files. The emulator branch modifies three different files; no source collisions. Both share e682064 as ancestor. The new handoff and corrected validation chronology are documentation-only additions. No rule source modified.

## Verified test matrix (counts reflect different suites, not additive unique cases)

- Web guard: 14/14 pure and actual adapter fake-SDK tests; six legacy source diagnostics include four explicitly reproduced defects; previous onboarding 12/12, reliability 15/15, restore lock 3/3, shape round-trip passed.
- **Native e682064 only:** core 214/214 (including NativeSyncSafetyTest 7/7), Android SDK Kotlin source compiled and isolated offline debug APK assembled. Host-only optional render/import classes excluded from that count, not counted as passing. The exact tracked source blobs were verified. Actual isolated synthetic app cold restart retained all three fictional CVs; delete/restore UI not completed. No production login.
- **App full JVM suite at e682064:** 147 executed, 82 pass, 64 fail, 1 skip. 62 were missing Robolectric native graphics/render environment; 1 expected QA suffix vs hard-coded package assertion; 1 existing DeleteRecoveryCallSiteTest restart/lease failure, where the test creates a second live ViewModel while its predecessor still holds the writer lease. Do not weaken writer protection or suppress the failure. Re-run on a proper host and true process restart.
- **Trash journal bcaa974:** 31/31 actual Java host tests, including real process halt at journal arming and after each of five installed files for delete and restore, injected I/O failures, exact-byte recovery, corrupt payload and recovery retry. The five new Kotlin FileCvStore integration tests were authored but not compiled/run as of this branch; prior e682064 native results do not certify this follow-up.
- **Official local Firebase emulator 8bc0c0fd:** 18/18 Node tests (16 substantive subtests plus 2 parent groups) with official Firebase CLI 13.35.1, SDK 10.14.1, Firestore emulator 1.19.8 and literal loopback demo credentials. Auth UID reuse, cross-account denials, owner wire profile/CV/version, guarded all-or-none transactions, idempotent retry, deletion markers and logout actually tested. Plain direct offline writes deliberately demonstrate last-write-wins risk. No real Google provider/UI or Android SDK emulator proof. Client-side CAS can be bypassed by older or uncooperative owner clients until a **separately tested server-rule revision gate** exists.

## Next gates, in release order

1. Build/test the exact integrated Android source, using an isolated offline test package. Run both TrashTransactionIntegrationTest and RestoreTransactionIntegrationTest and core/app suites. Test crash/kill, delete/restore, session switch, stale callbacks and writer lease on app/device. Preserve the five-file transaction and legacy pending journal recovery; no evidence of real-device power-loss durability yet.
2. Address the existing local sync `applyMerged` multi-file crash boundary separately. Web explicit deletion journal is session-bound. Full user-friendly conflict resolution and recovery remain pending.
3. Review and independently test server-enforced guarded ownership/revision semantics with both current and legacy client behavior. The official emulator only proves the isolated client contract at this checkpoint. Never deploy rules until the compatibility migration and end-to-end proof pass.
4. Owner-approved disposable Google test identity and scoped Android/web registration using actual staging cert/origin; verify same Firebase UID, offline cached auth, cross-device persistence, logout and account deletion. Link Google/LinkedIn only through explicit reauthentication; no email-based merging. No real user records.
5. AI policy/credits remain separately isolated mock/lab and must share the verified account principal. Explicit approved provider/token setup, limited nonidentifying data and quota/billing safeguards are pending; no secret or cost changes here.
6. Only after every gate passes, review release build, signed artifact, upgrade/migration, public service safety, then seek owner approval to publish. Never interpret a branch or local test as a production rollout.

Runbooks: [Auth/guard/emulator tests](../rules-tests/auth-sync-lab/README.md) · [Trash journal host tests and native test gates](../services/trash-journal-lab/README.md).
