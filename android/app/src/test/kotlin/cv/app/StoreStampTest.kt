package cv.app

import cv.core.Edit
import java.io.File
import org.junit.Assert.assertEquals
import org.junit.Test

/**
 * The store half of sync: a save writes the CV's change time in the same operation as the change, and the metadata the
 * merge needs after a restart (profile time, deletion tombstones) is written beside the documents.
 */
class StoreStampTest {

    private fun dir(): File = File.createTempFile("store-stamp", "dir").let { it.delete(); it.mkdirs(); it }

    @Test
    fun savingStampsTheCvAndWritesTheSyncMeta() {
        val d = dir()
        var now = 1_000L
        val store = FileCvStore(d) { now }
        val doc = Edit.emptyDocument("ar", "first")
        val cvId = doc.cvs[0].id

        store.save(doc, cvId)
        assertEquals(1_000L, store.load()!!.cvs[0].updatedAtMillis ?: -1L)

        now = 2_000L
        store.save(doc.copy(cvs = doc.cvs.map { it.copy(name = "renamed") }), cvId)
        assertEquals(2_000L, store.load()!!.cvs[0].updatedAtMillis ?: -1L)
        assertEquals(0L, store.syncMeta().profileChangedAt) // a CV edit is not a profile change

        now = 3_000L
        val profileChanged = doc.copy(cvs = store.load()!!.cvs, profile = doc.profile.copy(summary = mapOf("ar" to "x")))
        store.save(profileChanged, null)
        assertEquals(3_000L, store.syncMeta().profileChangedAt)

        now = 4_000L
        store.save(profileChanged.copy(cvs = emptyList()), null)
        assertEquals(mapOf(cvId to 4_000L), store.syncMeta().deletedAt)
        // A restart must not forget the deletion, or the next pull brings the CV back.
        assertEquals(mapOf(cvId to 4_000L), FileCvStore(d).syncMeta().deletedAt)
    }
}
