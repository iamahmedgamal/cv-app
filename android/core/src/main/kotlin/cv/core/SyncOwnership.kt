package cv.core

import kotlinx.serialization.Serializable

/** Local CV ownership is separate from Google authentication. Login alone never grants an upload. */
@Serializable
data class SyncOwnership(val ownerUid: String? = null) {
    /** Only the owner can transfer data. Unclaimed local data also requires an explicit claim. */
    fun permitsUpload(authenticatedUid: String?): Boolean =
        !ownerUid.isNullOrBlank() && ownerUid == authenticatedUid

    /** Called only after explicit consent to associate this local collection with an account. */
    fun claim(uid: String, consent: Boolean): SyncOwnership {
        require(uid.isNotBlank() && '/' !in uid)
        check(consent) { "local CV ownership requires explicit consent" }
        check(ownerUid == null || ownerUid == uid) { "this local collection belongs to another account" }
        return copy(ownerUid = uid)
    }

    /** A session change never relabels the local collection. */
    fun afterSignOut(): SyncOwnership = this
}

object SyncOwnershipCodec {
    fun encode(value: SyncOwnership): String = Codec.json.encodeToString(SyncOwnership.serializer(), value)
    fun decode(text: String): SyncOwnership = Codec.json.decodeFromString(SyncOwnership.serializer(), text)
}
