package cv.core

/**
 * Deleting an account, in the only order that cannot leave it half deleted.
 *
 * The first destructive write is a single marker document at the profile path holding nothing but a time. Every load
 * checks it before anything else, so from that instant the account reads as deleted on every device, including one
 * that still holds a valid token. Everything else - the version snapshots (which hold full copies of the CVs and so
 * cannot be hidden behind a tombstone), the CV documents, and the photos that live inside them - is deleted after the
 * marker, and can be deleted again by whoever opens the app next if the first pass was cut short.
 *
 * The marker is never removed: it is the thing that stops an offline device from pushing the account back.
 */
class AccountDeletedException(val deletedAtMillis: Long) : IllegalStateException("account deleted at $deletedAtMillis")

/** What the confirmation screen shows before anything is destroyed. */
data class DeletionInventory(
    val cvTitles: List<String>,
    val versionCount: Int,
    val hasProfile: Boolean,
) {
    val isEmpty: Boolean get() = cvTitles.isEmpty() && versionCount == 0 && !hasProfile
}

/** How many documents the wipe removed, for the report and the tests. */
data class WipeResult(val cvCount: Int, val versionCount: Int) {
    val total: Int get() = cvCount + versionCount
}

/**
 * The physical operations an account wipe needs. Kept separate from [RemoteStore] so the read/write fakes used by sync
 * tests stay small, and so a transport that cannot delete fails loudly instead of pretending.
 */
interface AccountWipe {
    /** Write the deletion marker. The first destructive step, and the only one that must never be skipped. */
    fun markDeleted(atMillis: Long)
    fun listCvIds(): List<String>
    fun listVersionIds(cvId: String): List<Long>
    fun deleteCvDocument(cvId: String)
    fun deleteVersionDocument(cvId: String, versionId: Long)
}

/** A transport that can physically delete a document. Firestore can; a read-only fake need not. */
interface DeletionTransport {
    fun delete(path: String)
}

object AccountDeletion {
    fun inventory(state: SyncState): DeletionInventory = DeletionInventory(
        cvTitles = state.document.cvs.map { it.name },
        versionCount = state.versions.size,
        hasProfile = state.document.profile != Profile(Personal(emptyMap())),
    )

    /**
     * Marks, then deletes everything the marker hides. Idempotent: calling it again after a failure finishes the job,
     * and calling it on an already wiped account does nothing but rewrite the same marker.
     */
    fun wipe(wipe: AccountWipe, nowMillis: Long): WipeResult {
        wipe.markDeleted(nowMillis)
        var cvs = 0
        var versions = 0
        for (cvId in wipe.listCvIds()) {
            for (versionId in wipe.listVersionIds(cvId)) {
                wipe.deleteVersionDocument(cvId, versionId)
                versions++
            }
            wipe.deleteCvDocument(cvId)
            cvs++
        }
        return WipeResult(cvs, versions)
    }
}
