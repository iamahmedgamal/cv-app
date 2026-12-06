package cv.core

import kotlin.test.*

/** The remote document shapes: what gets written, and what comes back out of a document this build did not write. */
class FirestoreShapeTest {

    private fun cv(id: String, name: String, at: Long? = 10) = Edit.emptyDocument("ar", name).cvs[0].copy(id = id, updatedAtMillis = at)

    @Test fun aCvSurvivesTheRoundTrip() {
        val original = cv("a", "سيرة")
        val doc = FirestoreShape.cvDocument(original)
        assertEquals(10L, (doc["updatedAtMillis"] as Number).toLong())
        assertEquals(original, FirestoreShape.cvFrom(doc))
    }

    /** A document written before the change time existed still decodes: the merge then reads it as 0, not as missing. */
    @Test fun anOlderDocumentStillDecodes() {
        val older = mapOf("json" to Codec.json.encodeToString(CvView.serializer(), cv("a", "قديمة", at = null)))
        val back = FirestoreShape.cvFrom(older)
        assertNotNull(back)
        assertNull(back.updatedAtMillis)
        assertEquals(0L, SyncState(CvDocument(1, Edit.emptyDocument("ar", "x").profile, listOf(back))).changedAt("a"))
    }

    /** A corrupted or half-written document is skipped, not thrown: one bad CV must not stop a sync for the rest. */
    @Test fun aCorruptDocumentIsSkipped() {
        assertNull(FirestoreShape.cvFrom(mapOf("json" to "{not json")))
        assertNull(FirestoreShape.cvFrom(emptyMap()))
        assertNull(FirestoreShape.cvFrom(null))
    }

    @Test fun theProfileAndAVersionSurviveTheRoundTrip() {
        val profile = Edit.emptyDocument("ar", "x").profile.copy(summary = mapOf("ar" to "نبذة"))
        val back = FirestoreShape.profileFrom(FirestoreShape.profileDocument(profile, 77))
        assertNotNull(back)
        assertEquals(profile, back.first)
        assertEquals(77L, back.second)

        val v = CvVersion(3, "a", 500, cv("a", "نسخة"))
        assertEquals(v, FirestoreShape.versionFrom("a", 3, FirestoreShape.versionDocument(v)))
    }

    /** Paths are per CV and per version, so a tick that changes one CV writes one document. */
    @Test fun pathsArePerCv() {
        assertEquals("users/u1/cvs/a", FirestoreShape.cvPath("u1", "a"))
        assertEquals("users/u1/cvs/a/versions/3", FirestoreShape.versionPath("u1", "a", 3))
        assertEquals("users/u1/meta/profile", FirestoreShape.profilePath("u1"))
    }
}
