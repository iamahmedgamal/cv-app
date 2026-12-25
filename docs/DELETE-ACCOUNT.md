# Deleting an account

The user-visible promise: one screen, a list of exactly what will go, one destructive confirm, and afterwards the
first-run screen with nothing left behind. Anything still in Firestore after a deletion is a defect.

## The protocol, in order

1. **Inventory** (`AccountDeletion.inventory`, core): the CV names, the number of version snapshots, whether a profile
   exists. This is what the confirm screen shows. Nothing is destroyed to produce it.
2. **Refuse without a network.** If the device is offline, the screen says it needs a connection and offers a retry.
   Deleting locally and leaving the server copy alive is the half-deleted state this whole design exists to avoid.
3. **Marker first** (`AccountDeletion.wipe`): the profile document becomes `{deletedAtMillis: <now>}` and nothing else.
   From this instant every device that loads the account sees it as deleted (`AccountDeletedException`).
4. **Then the wipe**: every version snapshot document, then every CV document, both listed from the server so a second
   device's documents go too. Photos live inside those documents and go with them.
5. **Local clear**: the document store, the draft file, the photo files. The Firestore listener is detached before the
   clear so nothing writes during it.
6. **The auth account itself**: `FirebaseUser.delete()`. On `FirebaseAuthRecentLoginRequiredException`, re-authenticate
   with a fresh Google ID token and retry once. If that fails, the data is gone and the account could not be removed
   yet; the app says exactly that, retains the verified UID-bound recovery checkpoint and offers an auth-only retry. It never claims success it did not get.
7. **Sign out** both Firebase and Google Sign-In, so no token keeps trying to sync.
8. **Land on first-run**: signed out, empty, no crash, no retry loop.

## If it is cut short

The cloud marker is already written, so the account reads as deleted everywhere. If data deletion was interrupted,
the person can sign in to the same account and explicitly retry its idempotent wipe. If **both** the cloud and local
data wipes completed, Android preserves a minimal private per-UID hashed checkpoint outside the erased account
folder. A verified matching account receives “Finish account deletion” and retries the auth-only phase, even after a
process restart. Cancelling or failing reauthentication keeps that checkpoint; it never repeats the data wipe or
uses a different account. A corrupt checkpoint does not authorize skipping the wipe. Auth success clears the
checkpoint. Guest data and other account collections are not part of this deletion. A partial cloud wipe still
requires an explicit retry; it is not claimed as automatically resumed.

## Rules side

`firestore.rules` + `rules-tests/` (7 cases, all green on the emulator):
- the marker cannot be deleted or nulled, so protection cannot be undone by one request;
- a deleted account takes no creates or updates, so a stale token cannot push a CV back;
- deletes are allowed only while the marker exists, which is exactly what the wipe needs.

## Where the code goes

- core: `AccountDeletion.kt` (done), `DocumentRemoteStore` implements `AccountWipe` (done).
- app: `GoogleAccountController.deleteAccount()` for the auth half and the reauth flow, `AppViewModel` for the wipe
  and the local clear, a confirm screen in the account area, strings in `UiStrings.kt`.
- Not done yet: the app half and the screen. The rules are written and tested but not deployed.
