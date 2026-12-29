# Isolated CVLineo staging rules compatibility review — NOT deployed
The genuine staging APK is built, but the staging Firestore project remains
deny-all. Google login is independent of Firestore. First authenticate an
explicitly approved disposable test identity; verify UID privately without
reading or creating a CV. No UID or token should be placed in GitHub/chat.
A later separately authorized test window may use the exact UID only.
The fixture in this directory is a .txt document, deliberately absent from
firebase.json and any deployment config. Its gate is false, so it denies all
even if copied verbatim. Do not deploy this fixture or alter production.

Why the fixture mirrors current firestore.rules: Android FirestoreTransport
reads server-only profile and CV collections and uses a transaction reading
the profile deletion marker and exact baseline before writing desired
documents. Web saveRemote does the same with runTransaction and an identity
epoch guard. Both use existing wire schema and the exact UID owner path:
users/{uid}/meta/profile, users/{uid}/cvs/{cvId},
users/{uid}/cvs/{cvId}/versions/{versionId}. A private test-window copy may
restrict isOwner to the approved one UID AND matching auth.uid. Do not grant
anonymous, all authenticated users, other accounts, collection-wide admin,
or production access. Ordinary CV deletion is a tombstone. Account deletion
must only be tested on an explicitly disposable identity (not owner account);
it writes marker first, wipes documents/versions, removes auth last.

The strict server revision prototype tested separately at
aab64131d62f090d1682c7b7768125774a508701 expects outer syncSeq/syncRev/
syncParentRev fields and immutable markers, which actual current staging
clients do not generate. **Do not use the strict prototype directly with
this APK.** A one-UID compatibility test confirms actual client CAS, not
server-enforced universal revision or old-client safety. Before production,
introduce versioned outer metadata adapters with native+web tests, exact
retry-safe timestamp/marker behavior, migrate existing docs metadata-only,
verify actual official emulator and staging, rule-access budget, explicit
minimum version/write maintenance gate and reversible backup. Core embedded
CV format and existing local data must not change.

Test-window plan, only after owner approval and rule backup/rollback proven:
1. Verify exact dedicated staging project/UID authorized; save existing
   deny-all rules version and rollback point; any mismatch means stop.
2. Use private copy of current owner/tombstone rules restricted to just that
   UID, not this publicly disabled fixture. Deploy only if separately
   authorized and with the original exact rule restored at end. Verify
   unauthenticated and different UID still denied; no personal CV.
3. With disposable account and fictional CV, test Android-to-web and reverse,
   edit concurrent same CV and verify conflict, offline close/open/reconnect,
   sign-out then sign-in same/different identity with no leak. The current
   transport observes server-only snapshots; denied/failed sync must be
   visible without deleting drafts. Do not test actual account deletion
   unless the disposable account was explicitly approved to be deleted.
4. Capture only pass/fail, sanitized data, no token, UID or real CV. Revert
   test rule to deny-all and verify read/write denied again. No production
   or commercial account integration. Actual device proof still required.

This source-level compatibility review does not prove a live rule deployment
or authenticated sync. The previously tested official emulator suite
(18/18 synthetic SDK cases, same current owner/tombstone rules) and separate
strict 9/9 fixture are prior independent evidence; no new emulator run here.
