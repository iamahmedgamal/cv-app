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
    fun requireUploadOwner(uid: String?) {
        check(read().permitsUpload(uid)) { "local collection ownership does not match the authenticated account" }
    }
}
