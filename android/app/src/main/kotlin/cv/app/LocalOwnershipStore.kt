package cv.app

import cv.core.SyncOwnership
import cv.core.SyncOwnershipCodec
import java.io.File

/** Metadata only. Does not authorize account switching or enable any cloud transfer. */
class LocalOwnershipStore(private val directory: File) {
    private val file = File(directory, "ownership.json")
    fun read(): SyncOwnership = if (!file.exists()) SyncOwnership() else {
        // Corruption must fail closed. Treating it as unclaimed could hand somebody else's collection to a new account.
        SyncOwnershipCodec.decode(file.readText())
    }
    @Synchronized fun claim(uid: String, explicitConsent: Boolean) {
        val claimed = read().claim(uid, explicitConsent)
        atomicWrite(file, SyncOwnershipCodec.encode(claimed))
    }
    /**
     * A verified session has its own isolated directory. Only explicit consent may repair a corrupted record in it.
     * Preserve the unreadable bytes for recovery; a valid record belonging to another UID is never overwritten.
     */
    @Synchronized fun claimVerifiedCollection(uid: String, explicitConsent: Boolean) {
        check(explicitConsent) { "local CV ownership requires explicit consent" }
        val existing = try { read() } catch (_: Exception) {
            val backup = File(directory, "ownership.corrupt.${java.util.UUID.randomUUID()}.json")
            check(file.renameTo(backup)) { "could not preserve damaged ownership metadata" }
            SyncOwnership()
        }
        atomicWrite(file, SyncOwnershipCodec.encode(existing.claim(uid, explicitConsent)))
    }
    fun requireUploadOwner(uid: String?) {
        check(read().permitsUpload(uid)) { "local collection ownership does not match the authenticated account" }
    }
}
