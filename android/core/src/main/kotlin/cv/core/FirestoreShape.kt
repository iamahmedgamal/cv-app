package cv.core

/**
 * The document shapes sync writes to the remote store, and the way back. Pure mapping - no SDK, no network, no
 * provider types - so the risky part (what actually gets written, and what an older or corrupted document decodes to)
 * is provable offline, and the Firebase client over it has nothing left to decide.
 *
 * One document per CV rather than one per account: a CV is the unit the merge moves, so a tick that changes one CV
 * writes one document instead of rewriting everything the user owns. Versions live under their CV for the same reason.
 * The body is the model's own JSON in a single field, so the remote can never drift from [CvView] by a field someone
 * forgot to add here.
 */
object FirestoreShape {
    const val COLLECTION = "users"

    fun profilePath(uid: String) = "users/$uid/meta/profile"
    fun cvPath(uid: String, cvId: String) = "users/$uid/cvs/$cvId"
    fun versionPath(uid: String, cvId: String, versionId: Long) = "users/$uid/cvs/$cvId/versions/$versionId"

    /**
     * The deletion marker. A profile document carrying nothing but this field means the account was deleted; it holds
     * no content, and it is written before any other destructive step and never removed.
     */
    fun deletionMarker(atMillis: Long): Map<String, Any?> = mapOf("deletedAtMillis" to atMillis)

    /** When the account was deleted, or null if it was not. Checked before a profile is decoded. */
    fun deletedAt(doc: Map<String, Any?>?): Long? = (doc?.get("deletedAtMillis") as? Number)?.toLong()

    fun profileDocument(profile: Profile, changedAtMillis: Long): Map<String, Any?> = mapOf(
        "json" to Codec.json.encodeToString(Profile.serializer(), profile),
        "changedAtMillis" to changedAtMillis,
    )

    fun cvDocument(cv: CvView): Map<String, Any?> = mapOf(
        "json" to Codec.json.encodeToString(CvView.serializer(), cv),
        // Denormalised on purpose: a reader that only wants "is this newer" does not have to decode the CV.
        "updatedAtMillis" to cv.updatedAtMillis,
    )

    fun versionDocument(v: CvVersion): Map<String, Any?> = mapOf(
        "json" to Codec.json.encodeToString(CvView.serializer(), v.cv),
        "savedAtMillis" to v.savedAtMillis,
        "cvId" to v.cvId,
        "reason" to v.reason,
    )

    /** A document that does not decode is skipped rather than thrown: one bad document must not stop a sync. */
    fun profileFrom(doc: Map<String, Any?>?): Pair<Profile, Long>? {
        val json = doc?.get("json") as? String ?: return null
        val changed = (doc["changedAtMillis"] as? Number)?.toLong() ?: 0L
        return try { Codec.json.decodeFromString(Profile.serializer(), json) to changed } catch (_: Exception) { null }
    }

    fun cvFrom(doc: Map<String, Any?>?): CvView? {
        val json = doc?.get("json") as? String ?: return null
        return try { Codec.json.decodeFromString(CvView.serializer(), json) } catch (_: Exception) { null }
    }

    fun versionFrom(cvId: String, id: Long, doc: Map<String, Any?>?): CvVersion? {
        val json = doc?.get("json") as? String ?: return null
        val savedAt = (doc["savedAtMillis"] as? Number)?.toLong() ?: return null
        val cv = try { Codec.json.decodeFromString(CvView.serializer(), json) } catch (_: Exception) { return null }
        return CvVersion(id, cvId, savedAt, cv, doc["reason"] as? String)
    }
}
