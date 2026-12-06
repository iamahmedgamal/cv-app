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

    /**
     * Two devices each keep a version of the same CV while offline, then sync. Version ids are issued per install, so
     * both number their snapshot the same way and the union - which keys versions by (cvId, id) - can keep only one of
     * them. The person then presses Restore on a card and gets another device's snapshot under the id it showed.
     */
    @Test fun aVersionSavedOnEachDeviceKeepsItsOwnIdentity() {
        val transport = MapTransport()
        val remote = DocumentRemoteStore("uid-one", transport)
        var phoneClock = 5_000_000_000L
        var tabletClock = 5_000_000_000L
        val phone = FileCvStore(dir("phone-ids")) { phoneClock }
        val tablet = FileCvStore(dir("tablet-ids")) { tabletClock }

        val created = Edit.emptyDocument("ar", "shared CV")
        val cvId = created.cvs.single().id
        phone.save(created, cvId)
        sync(phone, remote)
        sync(tablet, remote)

        fun rename(store: FileCvStore, name: String) {
            val d = store.load()!!
            store.save(d.copy(cvs = d.cvs.map { if (it.id == cvId) it.copy(name = name) else it }), cvId)
        }

        // Both save before either syncs again.
        phoneClock += 1_000L
        rename(phone, "phone edit")
        tabletClock += 2_000L
        rename(tablet, "tablet edit")

        val phoneOwn = phone.versions(cvId).first { it.cv.name == "phone edit" }
        val tabletOwn = tablet.versions(cvId).first { it.cv.name == "tablet edit" }
        assertNotEquals(phoneOwn.id, tabletOwn.id, "two devices handed out the same version id")

        sync(phone, remote)
        sync(tablet, remote)
        sync(phone, remote)

        for ((device, store, own) in listOf(
            Triple("phone", phone, phoneOwn),
            Triple("tablet", tablet, tabletOwn),
        )) {
            val found = store.versions(cvId).firstOrNull { it.id == own.id }
            assertNotNull(found, "the $device's own version ${own.id} is gone after the sync")
            assertEquals(own.cv.name, found.cv.name, "on the $device, version ${own.id} now holds another device's snapshot")
        }
    }

    /**
     * Four rounds of the same CV being edited on both devices. Conflict copies must hold at three, oldest dropped, and
     * they must not eat into the ten ordinary versions: this is twelve versions on one CV, which only fits if the two
     * budgets are separate.
     */
    @Test fun repeatedConflictsHoldThreeCopiesWithoutEvictingOrdinaryVersions() {
        val transport = MapTransport()
        val remote = DocumentRemoteStore("uid-one", transport)
        var phoneClock = 3_000_000_000L
        var tabletClock = 3_000_000_000L
        val phone = FileCvStore(dir("phone-repeated")) { phoneClock }
        val tablet = FileCvStore(dir("tablet-repeated")) { tabletClock }

        val created = Edit.emptyDocument("ar", "shared CV")
        val cvId = created.cvs.single().id
        // changedCvId is what makes a save leave a version behind, so every save in this test passes it.
        phone.save(created, cvId)
        sync(phone, remote)
        sync(tablet, remote)

        fun rename(store: FileCvStore, name: String) {
            val d = store.load()!!
            store.save(d.copy(cvs = d.cvs.map { if (it.id == cvId) it.copy(name = name) else it }), cvId)
        }

        val losingStamps = mutableListOf<Long>()
        for (round in 1..4) {
            phoneClock += 1_000L
            rename(phone, "phone round $round")
            losingStamps += phone.load()!!.cvs.first { it.id == cvId }.updatedAtMillis!!
            tabletClock += 2_000L
            rename(tablet, "tablet round $round")
            sync(phone, remote)
            sync(tablet, remote)
            sync(phone, remote)
        }

        val versions = phone.versions(cvId)
        val conflicts = versions.filter { it.reason == "conflict" }.sortedBy { it.savedAtMillis }
        val ordinary = versions.filter { it.reason == null }

        assertEquals(3, conflicts.size, "conflict copies must stop at three, got ${conflicts.map { it.id }}")
        assertEquals(losingStamps.drop(1), conflicts.map { it.savedAtMillis }, "the oldest conflict should be the one dropped")
        // The phone made five ordinary saves (the create and four renames) and every one of them must still be here:
        // three conflict copies sitting on top of the list must not push a single ordinary save out.
        assertTrue(ordinary.size >= 5, "an ordinary save was evicted by a conflict copy: ${ordinary.map { it.id }}")
    }

    /**
     * The clock stands still between two saves. The second save is still an edit: without a strictly newer stamp the
     * next merge reads it as "unchanged" and the account keeps the old copy, which is a silent overwrite by omission.
     */
    @Test fun aSaveOnTheSameMillisecondAsTheLastOneIsStillAnEdit() {
        val transport = MapTransport()
        val remote = DocumentRemoteStore("uid-one", transport)
        val frozen = 4_000_000_000L
        val phone = FileCvStore(dir("phone-frozen")) { frozen }

        val created = Edit.emptyDocument("ar", "first name")
        phone.save(created, null)
        sync(phone, remote)
        val cvId = created.cvs.single().id

        val d = phone.load()!!
        phone.save(d.copy(cvs = d.cvs.map { if (it.id == cvId) it.copy(name = "second name") else it }), null)
        sync(phone, remote)

        val mirror = FileCvStore(dir("mirror-frozen"))
        sync(mirror, remote)
        assertEquals("second name", nameOf(mirror, cvId), "the edit made on an unmoved clock must reach the account")
    }

    /** A document holding one CV under a chosen id, which is what the old position-based id scheme produced. */
    private fun docWithCv(id: String, name: String): CvDocument {
        val d = Edit.emptyDocument("ar", name)
        return d.copy(cvs = d.cvs.map { it.copy(id = id) })
    }

    /**
     * Two collections that already exist on real devices, each holding a CV under the same id because the old scheme
     * numbered each device's own list. They have never agreed with each other, so they are two CVs and both must
     * survive, on both devices. This is the case a fix that only stops NEW collisions would have left broken.
     */
    @Test fun twoCollectionsThatEachHoldTheSameCvIdKeepBothCvs() {
        val transport = MapTransport()
        val remote = DocumentRemoteStore("uid-one", transport)
        val phone = FileCvStore(dir("phone-sameid"))
        val tablet = FileCvStore(dir("tablet-sameid"))
        phone.save(docWithCv("cv1", "on the phone"), null)
        tablet.save(docWithCv("cv1", "on the tablet"), null)

        sync(phone, remote)
        sync(tablet, remote)
        sync(phone, remote)

        for ((device, store) in listOf("phone" to phone, "tablet" to tablet)) {
            assertEquals(
                setOf("on the phone", "on the tablet"),
                store.load()!!.cvs.map { it.name }.toSet(),
                "the $device lost a CV instead of keeping both",
            )
        }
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
