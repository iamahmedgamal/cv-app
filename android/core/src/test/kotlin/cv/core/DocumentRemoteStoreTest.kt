package cv.core

import kotlin.test.*

class DocumentRemoteStoreTest {
    private class Memory : DocumentTransport {
        val docs = linkedMapOf<String, Map<String, Any?>>()
        var writes = 0
        override fun get(path: String) = docs[path]
        override fun list(path: String) = docs.filterKeys { it.startsWith("$path/") && '/' !in it.removePrefix("$path/") }
            .mapKeys { it.key.removePrefix("$path/") }
        override fun put(path: String, fields: Map<String, Any?>) { writes++; docs[path] = fields }
    }
    private fun doc() = Edit.emptyDocument("ar", "test")

    @Test fun writeReadAndSecondTickRetainVersionIdentity() {
        val wire = Memory()
        val remote = DocumentRemoteStore("u", wire)
        val cv = doc().cvs.first().copy(updatedAtMillis = 10)
        val version = CvVersion(321, cv.id, 9, cv)
        val local = SyncState(doc().copy(cvs = listOf(cv)), listOf(version), profileChangedAt = 7)
        val merged = SyncEngine.tick(local, remote)
        val read = remote.load()
        assertEquals(listOf(321L), read.versions.map { it.id })
        assertEquals(7L, read.profileChangedAt)
        wire.writes = 0
        SyncEngine.tick(merged, remote)
        assertEquals(0, wire.writes)
    }

    @Test fun deletionIsStoredEvenAfterTheCvBodyIsGone() {
        val wire = Memory(); val remote = DocumentRemoteStore("u", wire)
        remote.deleteCv("a", 40)
        assertEquals(mapOf("a" to 40L), remote.load().deletedAt)
        assertTrue(remote.load().document.cvs.isEmpty())
    }

    @Test fun photoReferenceNeverLeavesTheDevice() {
        val wire = Memory(); val remote = DocumentRemoteStore("u", wire)
        remote.pushProfile(doc().profile.copy(personal = doc().profile.personal.copy(photo = "blob:private")), 9)
        assertNull(remote.load().document.profile.personal.photo)
        assertTrue(wire.docs.values.none { it.toString().contains("blob:private") })
    }

    @Test fun corruptRemoteFailsInsteadOfBecomingAnEmptyAccount() {
        val wire = Memory(); wire.docs["users/u/cvs/a"] = mapOf("json" to "broken")
        assertFails { DocumentRemoteStore("u", wire).load() }
    }

    @Test fun accountsHaveDistinctPathsAndInvalidSegmentsAreRejected() {
        val wire = Memory(); val one = DocumentRemoteStore("one", wire); val two = DocumentRemoteStore("two", wire)
        one.pushCv(doc().cvs.first())
        assertEquals(1, one.load().document.cvs.size)
        assertTrue(two.load().document.cvs.isEmpty())
        assertFails { DocumentRemoteStore("bad/id", wire) }
        assertFails { one.pushCv(doc().cvs.first().copy(id = "bad/id")) }
    }
}
