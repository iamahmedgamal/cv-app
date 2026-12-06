package cv.core

import kotlin.test.*

/** The tick, end to end, against a remote that records every write it is asked to make. */
class SyncEngineTest {

    private class FakeRemote(var state: SyncState) : RemoteStore {
        val writes = mutableListOf<String>()
        override fun load() = state
        override fun pushProfile(profile: Profile, changedAtMillis: Long) {
            writes += "profile"
            state = state.copy(document = state.document.copy(profile = profile), profileChangedAt = changedAtMillis)
        }
        override fun pushCv(cv: CvView) {
            writes += "cv:${cv.id}"
            state = state.copy(document = state.document.copy(cvs = state.document.cvs.filterNot { it.id == cv.id } + cv), deletedAt = state.deletedAt - cv.id)
        }
        override fun deleteCv(cvId: String, deletedAtMillis: Long) {
            writes += "delete:$cvId"
            state = state.copy(document = state.document.copy(cvs = state.document.cvs.filterNot { it.id == cvId }), deletedAt = state.deletedAt + (cvId to deletedAtMillis))
        }
        override fun pushVersion(version: CvVersion) {
            writes += "version:${version.cvId}/${version.id}"
            state = state.copy(versions = state.versions.filterNot { it.id == version.id && it.cvId == version.cvId } + version)
        }
    }

    private fun emptyDoc() = CvDocument(1, Edit.emptyDocument("ar", "x").profile, emptyList())
    private fun cv(id: String, name: String, at: Long? = null) = Edit.emptyDocument("ar", name).cvs[0].copy(id = id, updatedAtMillis = at)

    /** A reinstall writes nothing to the account: everything moves the other way. */
    @Test fun aReinstallOnlyReads() {
        val remote = FakeRemote(SyncState(CvDocument(1, Edit.emptyDocument("ar", "x").profile, listOf(cv("a", "A", 10))), profileChangedAt = 5))
        val merged = SyncEngine.tick(SyncState(emptyDoc()), remote)
        assertEquals(listOf("a"), merged.document.cvs.map { it.id })
        assertTrue(remote.writes.isEmpty(), "a fresh device pushed ${remote.writes}")
    }

    /** A CV that only this device has is pushed once, and nothing else is. */
    @Test fun aNewCvIsPushedOnce() {
        val remote = FakeRemote(SyncState(emptyDoc()))
        SyncEngine.tick(SyncState(CvDocument(1, Edit.emptyDocument("ar", "x").profile, listOf(cv("a", "A", 10)))), remote)
        assertEquals(listOf("cv:a"), remote.writes)
    }

    /** Nothing changed on either side: not one write, which is the rule that keeps a tick from costing a request. */
    @Test fun anUnchangedPairWritesNothing() {
        val state = SyncState(CvDocument(1, Edit.emptyDocument("ar", "x").profile, listOf(cv("a", "A", 10))), profileChangedAt = 5)
        val remote = FakeRemote(state)
        SyncEngine.tick(state, remote)
        assertTrue(remote.writes.isEmpty(), "an idle tick wrote ${remote.writes}")
    }

    /** A deletion this device made is applied to the account, and the CV is not pulled back on the way. */
    @Test fun aLocalDeletionDeletesRemote() {
        val remote = FakeRemote(SyncState(CvDocument(1, Edit.emptyDocument("ar", "x").profile, listOf(cv("a", "A", 10)))))
        val merged = SyncEngine.tick(SyncState(emptyDoc(), deletedAt = mapOf("a" to 300L)), remote)
        assertEquals(listOf("delete:a"), remote.writes)
        assertTrue(merged.document.cvs.isEmpty())
    }

    @Test fun aProfilePushCarriesItsTimeAndTheSecondTickWritesNothing() {
        val remote = FakeRemote(SyncState(emptyDoc()))
        val local = SyncState(emptyDoc().copy(profile = emptyDoc().profile.copy(summary = mapOf("en" to "new"))), profileChangedAt = 88)
        val merged = SyncEngine.tick(local, remote)
        assertEquals(88L, remote.state.profileChangedAt)
        remote.writes.clear()
        SyncEngine.tick(merged, remote)
        assertTrue(remote.writes.isEmpty())
    }

    @Test fun aTombstoneCrossesEvenWhenTheRemoteHasNoCv() {
        val remote = FakeRemote(SyncState(emptyDoc()))
        val merged = SyncEngine.tick(SyncState(emptyDoc(), deletedAt = mapOf("a" to 300L)), remote)
        assertEquals(300L, remote.state.deletedAt["a"])
        remote.writes.clear()
        SyncEngine.tick(merged, remote)
        assertTrue(remote.writes.isEmpty())
        val staleDevice = SyncState(emptyDoc().copy(cvs = listOf(cv("a", "old", 100))))
        assertTrue(SyncEngine.tick(staleDevice, remote).document.cvs.isEmpty())
    }
}
