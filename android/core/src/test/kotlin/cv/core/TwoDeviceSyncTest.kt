package cv.core

import kotlin.test.*

/**
 * Two devices, one account, no network and no Firebase: the scenario the merge model exists for.
 *
 * SyncTest proves the merge one decision at a time. This proves the thing a user actually experiences - a CV written
 * on the phone shows up on the tablet, an edit made on both converges instead of duplicating or losing work, and a
 * device that is not signed in as the owner writes nothing at all. It runs entirely in memory, so it says nothing
 * about Firestore and nothing about the rules that protect it; it says what has to be true before either matters.
 */
class TwoDeviceSyncTest {

    private fun doc(vararg cvs: CvView) = CvDocument(1, Edit.emptyDocument("ar", "x").profile, cvs.toList())
    private fun cv(id: String, name: String, at: Long) = Edit.emptyDocument("ar", name).cvs[0].copy(id = id, updatedAtMillis = at)

    /** The remote store as the merge model sees it: a SyncState that accepts writes. */
    private class MemoryRemote(initial: SyncState) : RemoteStore {
        var state: SyncState = initial
            private set
        var writes = 0
            private set

        override fun load(): SyncState = state
        override fun pushProfile(profile: Profile, changedAtMillis: Long) {
            writes++
            state = state.copy(document = state.document.copy(profile = profile), profileChangedAt = changedAtMillis)
        }
        override fun pushCv(cv: CvView) {
            writes++
            state = state.copy(document = state.document.copy(cvs = state.document.cvs.filterNot { it.id == cv.id } + cv))
        }
        override fun deleteCv(cvId: String, deletedAtMillis: Long) {
            writes++
            state = state.copy(
                document = state.document.copy(cvs = state.document.cvs.filterNot { it.id == cvId }),
                deletedAt = state.deletedAt + (cvId to deletedAtMillis),
            )
        }
        override fun pushVersion(version: CvVersion) {
            writes++
            state = state.copy(versions = state.versions.filterNot { it.cvId == version.cvId && it.id == version.id } + version)
        }
    }

    private fun emptyRemote() = MemoryRemote(SyncState(doc()))

    @Test fun aCvWrittenOnOneDeviceAppearsOnTheOther() {
        val remote = emptyRemote()
        var phone = SyncState(doc(cv("a", "CV from the phone", 100)))
        var tablet = SyncState(doc())

        SyncEngine.tick(phone, remote)
        tablet = SyncEngine.tick(tablet, remote)

        assertEquals(listOf("a"), tablet.document.cvs.map { it.id })
        assertEquals("CV from the phone", tablet.cv("a")!!.name)
        assertEquals(1, remote.writes, "the tablet had nothing to push, so the only write is the phone's CV")
    }

    @Test fun twoDevicesEditingDifferentCvsBothKeepBoth() {
        val remote = emptyRemote()
        var phone = SyncState(doc(cv("a", "Phone CV", 100)))
        var tablet = SyncState(doc(cv("b", "Tablet CV", 200)))

        phone = SyncEngine.tick(phone, remote)
        tablet = SyncEngine.tick(tablet, remote)
        phone = SyncEngine.tick(phone, remote) // a second tick, because the phone had not yet seen the tablet's CV

        assertEquals(setOf("a", "b"), phone.document.cvs.map { it.id }.toSet())
        assertEquals(setOf("a", "b"), tablet.document.cvs.map { it.id }.toSet())
        assertEquals(setOf("a", "b"), remote.state.document.cvs.map { it.id }.toSet())
    }

    @Test fun theSameCvEditedOnBothConvergesOnTheNewerEditWhicheverDeviceSyncsFirst() {
        // The phone's edit is newer and the phone syncs first.
        run {
            val remote = emptyRemote()
            var phone = SyncState(doc(cv("a", "phone edit", 200)))
            var tablet = SyncState(doc(cv("a", "tablet edit", 100)))
            phone = SyncEngine.tick(phone, remote)
            tablet = SyncEngine.tick(tablet, remote)
            assertEquals("phone edit", tablet.cv("a")!!.name, "the older edit must not overwrite the newer one")
            assertEquals("phone edit", phone.cv("a")!!.name)
        }
        // The same edits, but the tablet (holding the older one) syncs first.
        run {
            val remote = emptyRemote()
            var phone = SyncState(doc(cv("a", "phone edit", 200)))
            var tablet = SyncState(doc(cv("a", "tablet edit", 100)))
            tablet = SyncEngine.tick(tablet, remote)
            phone = SyncEngine.tick(phone, remote)
            tablet = SyncEngine.tick(tablet, remote)
            assertEquals("phone edit", phone.cv("a")!!.name)
            assertEquals("phone edit", tablet.cv("a")!!.name)
        }
    }

    @Test fun aSecondSyncWithNothingNewWritesNothing() {
        val remote = emptyRemote()
        val phone = SyncState(doc(cv("a", "only CV", 100)))
        SyncEngine.tick(phone, remote)
        val writesAfterFirst = remote.writes
        SyncEngine.tick(phone, remote)
        assertEquals(writesAfterFirst, remote.writes, "a settled device must not rewrite what is already there")
    }

    @Test fun aDeletionOnOneDeviceReachesTheOtherAndStaysDeleted() {
        val remote = emptyRemote()
        var phone = SyncState(doc(cv("a", "doomed", 100), cv("b", "kept", 100)))
        var tablet = SyncState(doc())
        phone = SyncEngine.tick(phone, remote)
        tablet = SyncEngine.tick(tablet, remote)
        assertEquals(setOf("a", "b"), tablet.document.cvs.map { it.id }.toSet())

        // Delete on the phone: the document drops the CV and a tombstone records when.
        phone = phone.copy(
            document = phone.document.copy(cvs = phone.document.cvs.filterNot { it.id == "a" }),
            deletedAt = phone.deletedAt + ("a" to 300L),
        )
        SyncEngine.tick(phone, remote)
        tablet = SyncEngine.tick(tablet, remote)
        assertEquals(listOf("b"), tablet.document.cvs.map { it.id }, "the tablet must drop the CV the phone deleted")
        tablet = SyncEngine.tick(tablet, remote)
        assertEquals(listOf("b"), tablet.document.cvs.map { it.id }, "and it must not come back on the next tick")
    }

    @Test fun aRealConflictKeepsTheLosingSideAsAVersion() {
        val remote = emptyRemote()
        // Both devices last agreed on this CV at 100, then both edited it.
        var phone = SyncState(doc(cv("a", "phone edit", 200)), base = mapOf("a" to 100L))
        var tablet = SyncState(doc(cv("a", "tablet edit", 150)), base = mapOf("a" to 100L))

        phone = SyncEngine.tick(phone, remote)
        tablet = SyncEngine.tick(tablet, remote)

        assertEquals("phone edit", tablet.cv("a")!!.name, "the newer edit wins")
        val keptOnTablet = tablet.versions.single { it.cvId == "a" && it.reason == "conflict" }
        assertEquals("tablet edit", keptOnTablet.cv.name, "the losing edit is kept, not dropped")

        // The version travels: the device that won the conflict can restore it too.
        phone = SyncEngine.tick(phone, remote)
        assertTrue(
            phone.versions.any { it.reason == "conflict" && it.cv.name == "tablet edit" },
            "the kept copy must reach the other device, or it is only recoverable on one of them: ${phone.versions}",
        )
    }

    @Test fun aDeviceThatIsNotTheOwnerNeverUploads() {
        // Signed out: no owner, nothing may go up.
        assertFalse(SyncOwnership().permitsUpload(null), "a signed-out device must never upload")
        // Signed in, but the local collection was never claimed for this account.
        assertFalse(SyncOwnership().permitsUpload("uid-one"), "signing in alone must not grant an upload")
        // Claimed for one account, a different account signed in.
        val claimed = SyncOwnership().claim("uid-one", consent = true)
        assertTrue(claimed.permitsUpload("uid-one"))
        assertFalse(claimed.permitsUpload("uid-two"))
        assertFalse(claimed.permitsUpload(null))
        // Claiming needs explicit consent, and a second account cannot take an owned collection.
        assertFailsWith<IllegalStateException> { SyncOwnership().claim("uid-one", consent = false) }
        assertFailsWith<IllegalStateException> { claimed.claim("uid-two", consent = true) }
        // Signing out never relabels the collection: the owner is still the owner.
        assertEquals("uid-one", claimed.afterSignOut().ownerUid)
    }
}
