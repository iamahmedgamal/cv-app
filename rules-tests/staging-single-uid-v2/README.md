# CVLineo isolated staging single-UID rules v2 (review only)

Exact base: 9919043c70a8279a718e37814f4769c08cb1d786. All files additive.
No edits to production `firestore.rules`, SDK clients, package, credentials,
workflows, Firebase remote rules or deployment settings. Do not deploy this
template to production. The initial template denies all requests even from a
Google account; generate privately only after actual owner-approved QA identity
sign-in and verified Firebase UID from exact staging Authentication Users.
The earlier single-UID compatibility fixture (unchanged production rule
semantics) remains distinct and previously passed isolated emulator tests.
 
## Wire compatibility and limitations
Current Web shape.js, sync-guard.js and Kotlin FirestoreShape.kt/NativeSyncSafety.kt
use plain outer envelopes, NO server revision sequence/token:
- profile: json string + changedAtMillis integer >=0
- CV: json string + updatedAtMillis integer >=0 or null (Kotlin initial unstamped CV)
- version: json string + savedAtMillis integer >=0 + matching cvId + nullable/string reason
- CV/account deletion: only deletedAtMillis positive int.

Rule v2 accepts those exact envelopes and owner-only reads. Profile/CV changed
payload must have a strictly greater client stamp; same bytes at equal stamp
remain idempotent. Stale smaller stamp, equal stamp mutation, unknown added
revision fields, stale CV resurrection and mutated version snapshots fail.
Account deletion marker is permanent and may be retried as a positive marker;
only after committed account marker are physical CV/version deletes allowed.
Check both current and post-batch profile marker for CV/version writes to block
a same-batch account deletion plus new data. Other UID or provider and unrelated
paths deny even with valid authenticated user.
 
**Not server-enforced CAS.** An authenticated owner could craft a higher
client timestamp; clocks can disagree, same-timestamp changed layout
normalization/legacy edits can be denied. Current clients' transaction guards
and local preservation remain necessary. This fixture does not add revision
fields, validate nested opaque JSON semantics, certify old clients or migrate
production. If actual staging clients encounter a legitimate write rejection,
capture the exact envelope, keep the local draft and adjust only with evidence;
do not weaken owner/tombstone guards. A full server-enforced revision migration
still requires coordinated protocol/compatibility and tests. This stricter
fixture is NOT approved for live use until the official emulator matrix and
actual staging client tests pass.

## Verify without a live project
Generator host tests and JS syntax:
 
    python3 -B -m unittest discover -s rules-tests/staging-single-uid-v2 -p 'test_generator.py' -v
    node --check rules-tests/staging-single-uid-v2/rules.test.mjs
 
Official synthetic loopback rule tests (uses existing exact npm lockfile, not
installed in this checkpoint). Run from repo root, after restoring the existing
official Firebase CLI 13.35.1 + Firestore emulator 1.19.8 toolchain. Create a private
temporary Firebase config, never production config, binding Firestore only to
127.0.0.1:18119; use explicit demo project ID. Example config:
 
    {"emulators":{"firestore":{"host":"127.0.0.1","port":18119},"ui":{"enabled":false}}}
 
    CV_STAGE_RULES_TEST=synthetic-only FIRESTORE_EMULATOR_HOST=127.0.0.1:18119 GCLOUD_PROJECT=demo-cv-stage-singleuid-v2 \
      rules-tests/node_modules/.bin/firebase emulators:exec --config /path/to/private-loopback-config.json \
      --only firestore --project demo-cv-stage-singleuid-v2 \
      'node --test --test-timeout=30000 --test-force-exit rules-tests/staging-single-uid-v2/rules.test.mjs'
 
Test fixture only creates fictional identities and payloads, refuses non-loopback
or non-demo configuration. No actual Google user. Default-deny, matching
Google owner, other UID/unauth/wrong provider, schema checks, timestamp gate,
immutable versions, tombstone, same-batch marker and data rejection,
post-marker wipe/retry. **Authored but not executed against the official
emulator in this checkpoint**, as the prior emulator artifact/cache was lost in
cloud reset and genuine Android build had priority. The earlier emulator
results cannot certify new rules.
 
## Later staged real test (not authorized by this source checkpoint)
Once root explicitly confirms dedicated QA Google identity from exact
cvlineo-staging Authentication console, put the Firebase UID in a private
process/stdin (not email, OAuth subject, token, chat or GitHub):
 
    python3 rules-tests/staging-single-uid-v2/generate.py --project cvlineo-staging --output /private/path/firestore.staging.generated.rules
 
Generator expects UID on stdin; it cannot deploy, refuses other project/output
name/overwrite, generated file mode 0600. It never echoes UID. Verify exact
project in console before separately authorized rule activation. Keep deny-all
until then. Test two isolated clients with fictional CVs, normal/unchanged
save, competing edits, restart/reconnect, deletion and wipe only with explicit
disposable identity authorization, then restore deny-all. No real user data.
