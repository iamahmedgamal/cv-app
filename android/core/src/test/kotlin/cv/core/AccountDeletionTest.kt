package cv.core

import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFailsWith
import kotlin.test.assertTrue

/** A transport that records every call, so the order of a destructive sequence is provable and not just assumed. */
private class RecordingTransport(
    val docs: MutableMap<String, Map<String, Any?>> = linkedMapOf(),
    private val failOnDeleteOf: String? = null,
) : DocumentTransport, DeletionTransport {
    val calls = mutableListOf<String>()
    private var alreadyFailed = false

    override fun get(path: String): Map<String, Any?>? { calls += "get $path"; return docs[path] }

    override fun list(path: String): Map<String, Map<String, Any?>> {
        calls += "list $path"
        val prefix = "$path/"
        // The transport contract keys by document id, not by full path.
        return docs.entries
            .filter { it.key.startsWith(prefix) && '/' !in it.key.removePrefix(prefix) }
            .associate { it.key.removePrefix(prefix) to it.value }
    }

    override fun put(path: String, fields: Map<String, Any?>) { calls += "put $path"; docs[path] = fields }

    override fun delete(path: String) {
        calls += "delete $path"
        // One dropped connection: the first attempt fails, the retry succeeds.
        if (path == failOnDeleteOf && !alreadyFailed) { alreadyFailed = true; throw IllegalStateException("network gone") }
        docs.remove(path)
    }
}

private fun cv(id: String, name: String) = CvView(
    id = id, name = name, locale = "ar", templateId = "classic", sections = emptyList(),
)

class AccountDeletionTest {
    private val uid = "uid-1"
    private fun profilePath() = FirestoreShape.profilePath(uid)
    private fun cvPath(id: String) = FirestoreShape.cvPath(uid, id)
    private fun versionPath(cvId: String, v: Long) = FirestoreShape.versionPath(uid, cvId, v)

    private fun seeded() = RecordingTransport(linkedMapOf(
        profilePath() to FirestoreShape.profileDocument(Profile(Personal(emptyMap())), 1L),
        cvPath("a") to FirestoreShape.cvDocument(cv("a", "سيرة أولى")),
        cvPath("b") to FirestoreShape.cvDocument(cv("b", "سيرة تانية")),
        versionPath("a", 10L) to mapOf("savedAtMillis" to 10L, "cvId" to "a"),
        versionPath("a", 11L) to mapOf("savedAtMillis" to 11L, "cvId" to "a"),
        versionPath("b", 20L) to mapOf("savedAtMillis" to 20L, "cvId" to "b"),
    ))

    @Test fun the_marker_is_written_before_anything_is_deleted() {
        val t = seeded()
        AccountDeletion.wipe(DocumentRemoteStore(uid, t), 999L)
        val firstDestructive = t.calls.first { it.startsWith("put ") || it.startsWith("delete ") }
        assertEquals("put ${profilePath()}", firstDestructive)
    }

    @Test fun everything_is_gone_except_the_marker() {
        val t = seeded()
        val result = AccountDeletion.wipe(DocumentRemoteStore(uid, t), 999L)
        assertEquals(2, result.cvCount)
        assertEquals(3, result.versionCount)
        assertEquals(mapOf("deletedAtMillis" to 999L), t.docs[profilePath()])
        assertTrue(t.docs.keys.none { it.contains("/cvs/") }, "no CV or version document may survive")
    }

    @Test fun a_wiped_account_reads_as_deleted_and_cannot_be_loaded() {
        val t = seeded()
        AccountDeletion.wipe(DocumentRemoteStore(uid, t), 999L)
        val e = assertFailsWith<AccountDeletedException> { DocumentRemoteStore(uid, t).load() }
        assertEquals(999L, e.deletedAtMillis)
    }

    @Test fun a_failure_halfway_keeps_the_marker_and_a_second_pass_finishes() {
        val t = seeded()
        t.docs.remove(versionPath("a", 10L))
        val store = DocumentRemoteStore(uid, t)
        val failing = RecordingTransport(t.docs, failOnDeleteOf = versionPath("a", 11L))
        assertFailsWith<IllegalStateException> { AccountDeletion.wipe(DocumentRemoteStore(uid, failing), 999L) }
        assertTrue(failing.docs.containsKey(profilePath()), "the marker must survive a failure")

        // Next launch: the account already reads as deleted, and a resume pass finishes the job.
        assertFailsWith<AccountDeletedException> { DocumentRemoteStore(uid, failing).load() }
        val resumed = AccountDeletion.wipe(DocumentRemoteStore(uid, failing), 1000L)
        assertEquals(2, resumed.cvCount)
        assertTrue(failing.docs.keys.none { it.contains("/cvs/") })
        assertEquals(mapOf("deletedAtMillis" to 1000L), failing.docs[profilePath()])
    }

    @Test fun a_second_pass_on_a_finished_wipe_does_nothing() {
        val t = seeded()
        AccountDeletion.wipe(DocumentRemoteStore(uid, t), 999L)
        assertEquals(0, AccountDeletion.wipe(DocumentRemoteStore(uid, t), 1000L).total)
    }

    @Test fun the_inventory_lists_what_the_person_will_lose() {
        val state = SyncState(
            CvDocument(1, Profile(Personal(emptyMap())), listOf(cv("a", "سيرة أولى"), cv("b", "سيرة تانية"))),
            versions = listOf(CvVersion(10L, "a", 10L, cv("a", "سيرة أولى"))),
        )
        val inv = AccountDeletion.inventory(state)
        assertEquals(listOf("سيرة أولى", "سيرة تانية"), inv.cvTitles)
        assertEquals(1, inv.versionCount)
        assertEquals(false, inv.isEmpty)
    }
}
