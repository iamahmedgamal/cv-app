# CVLineo — Cross-device sync & account laboratory (HOLD for production)

**Purpose:** all users (Free/Pro alike) sign in before beginning new work, then edit locally and sync across Android and the desktop website. No recurring sign-in at every app opening: previously authenticated, cached, encrypted local work remains available offline. This laboratory contains no real users, CVs, OAuth credentials, Google/Firebase project, billing, ad integration or production deployment.

**Base:** iamahmedgamal/cv-app, exact SHA reported by the CVLineo lane `2952308727a5107e7b22e5b69e15f9749d27552a`. GitHub file connector returned 404 for that ref in this lane; no checkout or edits to the existing contracts. The CVLineo lane verified its local detached exact pin and provided its schema shape. These files are additive, isolated under `services/cv-sync-lab/` only; no lock/version changes.

## Run

Python 3.12 and cryptography 50.0.0 used; on a fresh dev environment, use a virtual environment and install `requirements.txt`; exact package availability is environment-dependent.

```sh
cd services/cv-sync-lab
python3 -B -m unittest -v test_sync.py
```

The tests start a real ephemeral HTTP server bound to 127.0.0.1, temporary SQLite database and two encrypted synthetic device stores. They exercise HTTP requests, not merely direct method mocks. Real Google/LinkedIn OIDC is deliberately not wired, and the mock fixture issuer is inaccessible via HTTP. No test depends on external providers.

To start the lab manually with ephemeral synthetic credentials:

```sh
export CV_SYNC_LAB_AES_KEY=$(python3 -c 'import secrets;print(secrets.token_hex(32))')
export CV_SYNC_LAB_MOCK_KEY=$(python3 -c 'import secrets;print(secrets.token_hex(32))')
python3 -B server.py --port 8181
```

Use `MockOIDC(bytes.fromhex(os.environ["CV_SYNC_LAB_MOCK_KEY"])).issue("https://mock-google.invalid","synthetic-a")` in local tests, never on a public service. Persistent lab DB requires the same locally held AES/keying secrets across runs; ephemeral DB is default. Never commit credentials. Mock proof is a purpose-built signed fixture, not a real JWT/OAuth implementation. Product code must replace the entire fixture authentication surface, not expose a test account seeding endpoint.

## Identity and account lifecycle

- Login gate for new users: new CV/edit tools require an initial authenticated account; no anonymous or guest path for new work. Existing pre-login/legacy files are separately recoverable/exportable, never wiped to force registration. On sign-in, show how many legacy drafts are locally present and confirm which account should receive them; bind a new stable resource UUID once, then queue offline sync. Legacy collision is a recoverable copy, not overwrite.
- Server derives one opaque UUID from a unique verified issuer+subject mapping. Free/Pro/credits ledger uses exactly this same server-generated UUID (agreed with policy lane); never trust install UUID, submitted account ID, or email as identity. Two independently registered provider identities remain separate regardless of matching email. User links a second provider only while authenticated to their existing account and after proving control of that provider. If already attached to another account, reject rather than merge. Production account-merge flow needs separate re-auth, purchase/credit reconciliation, audit, export, and explicit approval; do not auto-grant another trial.
- Lab server stores keyed subject digest, never plaintext email or provider token. The mock proof is single-use, short-lived; session token random, server stores hashed token. Lab expiry = 30 days, not a production security recommendation. New session IDs are distinct; online logout revokes that session. Explicit logout always locks the local account cache, preserves encrypted pending data for relogin, and never opens another account's drafts.
- Offline session reopening is only for an already authenticated account on that device. Offline logout cannot revoke remote tokens immediately (lab client drops local token; remote expiry/state is not asserted). Production use a device-secured local cache, short access session, rotation/revocation and a device-management page. After remote account deletion or expiry, the next online authenticated request returns 401, and reference client locks cached account. An offline second device cannot know a remote deletion before reconnect. Production must purge remotely deleted cache after secure confirmation, including stale IndexedDB/Android data and pending recovery; any retained local export requires explicit user choice.
- Export includes own documents, tombstones, conflicts, provider labels. Separate local export is available offline even with pending edits or sync quota exhaustion. The product privacy export endpoint must have a separate fair rate limit, not permanently denied by the ordinary sync cap. Account deletion requires explicit DELETE_ACCOUNT plus fresh linked-identity proof; cascades all lab user rows (documents, conflicts, receipts, sessions, audit, identity mapping). Active other sessions rejected thereafter. Local client prevents account deletion while local unsynced drafts/conflicts exist; prompt to export/recover first. Lab uses SQLite secure_delete but does not claim forensic erasure of all physical media, backups or another offline device.

## Wire protocol (local-only, proposed /v2)

All calls return UTF-8 JSON. Protected calls need `Authorization: Bearer <sessionToken>`. HTTP 401 lock/re-auth, 409 deliberate conflict/state mismatch, 429 retain outbox and retry with backoff, 413 local payload limit, 500 retain queue and retry. No account or CV contents sent to external analytics.

| Method/path | Body/query / response |
|---|---|
| POST /lab/v2/session | {mockProof}; {uid,sessionToken} |
| POST /lab/v2/link | {mockProof}; {uid}; rejects ownership collision |
| POST /lab/v2/logout | {}; {ok} |
| GET /lab/v2/changes | cursor=0, limit=20; {changes:[{id,rev,seq,deleted,payload}],nextCursor,hasMore} |
| POST /lab/v2/operations | {opId,docId,baseRev,operation,payload}; status=applied + rev/seq/deleted or status=conflict + conflictId/serverRev |
| GET /lab/v2/conflicts | {conflicts:[{id,docId,baseRev,serverRev,operation,payload}]} |
| POST /lab/v2/conflicts/discard | {conflictId}; {ok}, scoped/idempotent |
| GET /lab/v2/export | own account documents, conflicts & linked provider labels |
| POST /lab/v2/account/delete | {mockProof,confirmation:"DELETE_ACCOUNT"}; {ok} |

Operation and doc IDs are stable lowercase(UUID). `baseRev=0` creates a new resource; matching positive revision required for writes. Operations put/delete/restore. `delete` uses null body; tombstone is retained until explicit account deletion. Stale puts cannot resurrect deleted docs. Restore requires current tombstone revision plus explicit backup body. When a concurrent write conflicts, return the server revision and save conflicting local payload separately instead of last-write-wins; local user sees unsaved draft and remote alternative. Keep remote or preserve local copy as a new resource; later support user-chosen field merge through the exact repository's merge model. Receipt digest is keyed and same opId with altered body is rejected. Replay of same operation returns original result exactly, no extra charge or new revision. SQLite transaction commits mutation, revision, cursor, budget, conflict or receipt atomically. For ambiguous network result replay the identical operation before sending a subsequent staged edit. A synthetic interrupted response is tested after commit, including process reload. Delta uses per-user monotonic sequence, latest resource version only, no listener; pull continues page cursor until complete. Don't push before pulling first cloud profile after login, then enqueue a deliberate legacy upload.

## Exact CVLineo adapter boundary

CV lane reports locked document schema: backup envelope `{format:"cv-backup",backupVersion:1,document:{schemaVersion:1,profile:{personal:{fullName:{ar,en},links:[...]},experience:[...]},cvs:[{id,name,locale,templateId,preset,page,style,sections,fields,overrides,updatedAtMillis}]},versions:[]}`; SyncMeta has separate profileChangedAt and tombstone stamps; state includes document, version log and metadata. This lab treats payload as opaque JSON object with bounded size; fixture includes bilingual fields, hidden per-CV options, versions and forward-compatible metadata. The fixture is synthetic and schematic, not asserted to be schema-valid complete existing application backup. The adapter must serialize **losslessly** using actual locked codecs, preserving profile, CV IDs, per-field visibility and overrides, versions, conflict versions and timestamps. Never infer deletions from absence of visible fields. Treat the existing complete shared-profile workspace snapshot as one revision-protected resource until the product team deliberately introduces per-CV resource split and transactional shared-profile rules. This prototype supports multiple logical resource UUIDs but does not claim existing native/web storage wired. Do not strip hidden fields just because PDF export omits them; never send full personal information to AI providers. Actual conflict UI should allow reviewing differences and choosing which to keep; auto-merging same field is forbidden. Existing Android restore/journal lane must land transactional lifecycle fixes before wiring cross-device sync; no reading stale draft in the middle of restored profile/version/meta writes.

## Security and sync cost

- Production must use HTTPS only, verified ID tokens on trusted backend, correct state/nonce/PKCE where applicable, exact redirect allowlist, proper CSRF+secure HttpOnly web session or OS-secure Android token storage, rate limiting, anti-replay, revocation and re-auth; no refresh tokens in CV payload or dashboard. Use Google GIS web and Credential Manager Android; provider verification via vetted SDK or standard JWT/OIDC library, public key rotation, issuer/audience/expiry/nonce checks, normalize Google issuer variants only after verification. Never hand-roll actual OIDC based on fixture.
- AES-GCM random nonce with record AAD protects payloads, conflicts, receipts and local device files in lab. Keyed subject/operation digests avoid plaintext email/raw hashes. Production key management/key rotation, per-account DEK, OS-protected local key, IndexedDB origin isolation, CSP, server encrypted backups, audited deletion and data residency remain gates; service-side encryption is not end-to-end encryption. SQLite host file metadata and row IDs are visible without payload decryption. No raw CVs in logs, audit events contain uid, event, sequence and timestamp only. Restrict diagnostics to aggregate counts.
- Bounds: 96 KiB per opaque object (reject explicitly, never truncate; actual legitimate large workspace must be handled via tested chunked/encrypted storage), maximum 100 resource rows including persistent tombstones, 25 unresolved conflicts, 10k receipts per account and 20 results per pull. Per-account 100 new writes and 40 pull/export/conflict reads/day; global 3000 writes and 3000 pull-type operations/day. These are lab limits, not equivalent to Firestore billing or final quotas. When capped, local edits and export/recovery remain usable; no loss, queue retained. Offline autosave every edit, coalesce writes until sync after edit idle (e.g. 30–60 sec), startup/resume/manual sync, no continuous listeners or automatic full fetches. Perform load test on actual backend and meter physical reads+writes, storage, auth and egress before choosing production free-tier envelope; rate-limit auth endpoints separately and budget conflict storage, backups, metadata and retries. Do not enforce quota by silently dropping or deleting existing CVs. Server ceilings must be configurable with tested conservative defaults, and reset/retention rules explicitly agreed. Lab max is fail-closed; receipt retention and tombstone GC require known device acknowledgments/retirement policy so stale devices never resurrect deleted resources.

## Official documentation checked 2026-12-26

- [Google OpenID Connect](https://developers.google.com/identity/openid-connect/openid-connect): Google recommends its web identity library and Android Credential Manager; credentials, exact redirect and consent branding required.
- [Google server token verification](https://developers.google.com/identity/sign-in/web/backend-auth): verify signature with rotated keys, issuer, audience, expiry and derive identity server-side, not client-submitted account ID.
- [LinkedIn OpenID Connect](https://learn.microsoft.com/linkedin/consumer/integrations/self-serve/sign-in-with-linkedin-v2): product access must be provisioned; scopes openid/profile/email provide lite identity, not detailed employment history. User may separately import their own PDF/export from LinkedIn. Never imply that identity login verifies CV credentials or guarantees full profile import. Provider email may be absent and is not a merge key.
- [Google Play account deletion requirements](https://support.google.com/googleplay/android-developer/answer/13327111): in-app delete route and external web request route for account and associated data, plus Play Data Safety update. Local deletion test doesn't prove compliance; actual privacy policy and web URL required before release.
- [Firebase offline behavior](https://firebase.google.com/docs/firestore/manage-data/enable-offline): when choosing Firebase, its default same-document last-write-wins alone is unacceptable here. Use revision-aware backend transaction; confirm current actual free-tier quota and configuration before enabling. No Firebase calls were made in this lab.

## Release gate

No production release until: actual repository codecs validated for full multilingual CV and hidden fields; schema and version mapping reviewed with Instinct; authenticated web + Android account-linked flows and account deletion tested with authorized **test** provider credentials; real secure session/cookie/PKCE flows tested; durable server DB transaction + idempotency and deletion/retention tests run; local restore atomic lifecycle verified; offline edits tested on two actual devices (including process death, logout, expired token and overlapping edits); default local encryption and key lifecycle reviewed; backup/restore audit performed; actual API performance/read/write/storage limits measured; shared canonical user ID proven with credits ledger; no paid services enabled without owner's explicit authority. This lab did not configure, access, or modify any live accounts or projects.
