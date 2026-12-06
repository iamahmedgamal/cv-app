package cv.app

import cv.core.Codec
import cv.core.DocumentRemoteStore
import cv.core.DocumentTransport
import cv.core.CvDocument
import cv.core.Edit
import cv.core.RemoteStore
import cv.core.SyncEngine
import cv.core.SyncState
import java.io.File
import kotlin.test.*

/**
 * Two devices at the level the app actually runs at: two [FileCvStore] directories and a real [DocumentRemoteStore]
 * over an in-memory transport. The merge model is already proven on its own; this proves the wiring around it - that
 * what a device reads, merges and writes back is the same state the next tick reads - and it is where clock skew
 * becomes visible, because the clock belongs to the store.
 */
class StoreSyncTest {

    /** The remote as Firestore presents it to [DocumentRemoteStore]: a path -> fields map. */
    private class MapTransport : DocumentTransport {
        val docs = LinkedHashMap<String, Map<String, Any?>>()
        override fun get(path: String): Map<String, Any?>? = docs[path]
        // Keyed by the child id, the way Firestore's list() hands a collection back, not by the full path.
        override fun list(path: String): Map<String, Map<String, Any?>> =
            docs.filterKeys { it.startsWith("$path/") && '/' !in it.removePrefix("$path/") }
                .mapKeys { it.key.removePrefix("$path/") }
        override fun put(path: String, fields: Map<String, Any?>) { docs[path] = fields }
    }

    private fun dir(name: String): File = File.createTempFile("store-sync-$name", "dir").let { it.delete(); it.mkdirs(); it }

    /** One sync tick as the app will run it: read the device, merge with the remote, write the result back. */
    private fun sync(store: FileCvStore, remote: RemoteStore) {
        val meta = store.syncMeta()
        // An empty store is an empty document, not a document with one placeholder CV: a placeholder would look like
        // a local edit of whatever CV the account already holds, and would be kept as a conflict version of nothing.
        val state = SyncState(
            document = store.load() ?: CvDocument(1, Edit.emptyDocument("ar", "empty").profile, emptyList()),
            versions = store.allVersions(),
            profileChangedAt = meta.profileChangedAt,
            deletedAt = meta.deletedAt,
            base = meta.base,
        )
        store.applyMerged(SyncEngine.tick(state, remote))
    }

    private fun nameOf(store: FileCvStore, cvId: String): String? = store.load()?.cvs?.firstOrNull { it.id == cvId }?.name

    @Test fun aCvWrittenOnOneDeviceReachesTheOtherThroughTheStore() {
        val transport = MapTransport()
        val remote = DocumentRemoteStore("uid-one", transport)
        val phone = FileCvStore(dir("phone"))
        val tablet = FileCvStore(dir("tablet"))

        val doc = Edit.emptyDocument("ar", "CV from the phone")
        phone.save(doc, null)
        sync(phone, remote)
        sync(tablet, remote)

        val cvId = doc.cvs.single().id
        assertEquals("CV from the phone", nameOf(tablet, cvId))
        assertTrue(transport.docs.keys.any { it.startsWith("users/uid-one/cvs/") }, "the CV reached the remote")
    }

    @Test fun anEditOnADeviceWhoseClockIsBehindStillWins() {
        val transport = MapTransport()
        val remote = DocumentRemoteStore("uid-one", transport)

        // The phone's clock is right; the tablet's is five minutes behind. Real time passes at the same rate on both.
        var phoneClock = 1_000_000_000L
        var tabletClock = phoneClock - 300_000L
        val phone = FileCvStore(dir("phone-skew")) { phoneClock }
        val tablet = FileCvStore(dir("tablet-skew")) { tabletClock }

        val created = Edit.emptyDocument("ar", "before the edit")
        phone.save(created, null)
        sync(phone, remote)
        sync(tablet, remote)
        val cvId = created.cvs.single().id
        assertEquals("before the edit", nameOf(tablet, cvId))

        // A minute of real time later the tablet renames the CV. Its clock is still five minutes behind, so the edit
        // is stamped BELOW the timestamp the phone wrote when it created the CV - a stale-looking change that is in
        // fact the newest thing that happened to it.
        phoneClock += 60_000L
        tabletClock += 60_000L
        val edited = tablet.load()!!.let { d ->
            d.copy(cvs = d.cvs.map { if (it.id == cvId) it.copy(name = "edited on the tablet") else it })
        }
        tablet.save(edited, null)
        sync(tablet, remote)

        val mirror = FileCvStore(dir("mirror"))
        sync(mirror, remote)
        assertEquals(
            "edited on the tablet", nameOf(mirror, cvId),
            "the tablet's edit must reach the remote even though its clock is behind",
        )

        // And the phone sees it on its next tick instead of overwriting it with its older copy.
        sync(phone, remote)
        assertEquals("edited on the tablet", nameOf(phone, cvId))
    }

    @Test fun aConflictKeepsTheLosingEditAsAVersionTheUserCanRestore() {
        val transport = MapTransport()
        val remote = DocumentRemoteStore("uid-one", transport)
        var phoneClock = 2_000_000_000L
        var tabletClock = 2_000_000_000L
        val phone = FileCvStore(dir("phone-conflict")) { phoneClock }
        val tablet = FileCvStore(dir("tablet-conflict")) { tabletClock }

        // Both devices start from the same synced CV.
        val created = Edit.emptyDocument("ar", "shared CV")
        phone.save(created, null)
        sync(phone, remote)
        sync(tablet, remote)
        val cvId = created.cvs.single().id

        // Both edit it before either syncs again: a real conflict, not clock skew.
        fun rename(store: FileCvStore, name: String) {
            val d = store.load()!!
            store.save(d.copy(cvs = d.cvs.map { if (it.id == cvId) it.copy(name = name) else it }), null)
        }
        phoneClock += 1_000L
        rename(phone, "edited on the phone")
        tabletClock += 2_000L
        rename(tablet, "edited on the tablet")

        sync(phone, remote)
        sync(tablet, remote)
        sync(phone, remote)

        // The newer edit is the CV on both devices...
        assertEquals("edited on the tablet", nameOf(phone, cvId))
        assertEquals("edited on the tablet", nameOf(tablet, cvId))

        // ...and the edit that lost is a version on both, labelled as a conflict, not silently gone.
        for ((device, store) in listOf("phone" to phone, "tablet" to tablet)) {
            val kept = store.versions(cvId).singleOrNull { it.reason == "conflict" }
            assertNotNull(kept, "no conflict version on the $device: ${store.versions(cvId)}")
            assertEquals("edited on the phone", kept.cv.name, "the $device kept the wrong side")
        }

        // And it is recoverable: restoring it puts that edit back as the CV.
        val keptOnPhone = phone.versions(cvId).single { it.reason == "conflict" }
        phone.restore(cvId, keptOnPhone.id)
        assertEquals("edited on the phone", nameOf(phone, cvId))
    }

    @Test fun aSettledDeviceStopsWritingAfterTheFirstTick() {
        val transport = MapTransport()
        val remote = DocumentRemoteStore("uid-one", transport)
        val phone = FileCvStore(dir("phone-settled"))
        phone.save(Edit.emptyDocument("ar", "settled"), null)
        sync(phone, remote)
        val afterFirst = transport.docs.size to transport.docs.entries.joinToString { it.key + it.value.hashCode() }
        sync(phone, remote)
        val afterSecond = transport.docs.size to transport.docs.entries.joinToString { it.key + it.value.hashCode() }
        assertEquals(afterFirst, afterSecond, "a settled device must not rewrite the remote on every tick")
    }
}
