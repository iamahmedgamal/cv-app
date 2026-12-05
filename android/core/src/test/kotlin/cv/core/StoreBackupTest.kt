package cv.core

import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFailsWith
import kotlin.test.assertNotNull

class StoreBackupTest {
    private fun doc(name: String) = Codec.parseDocument(
        """{"schemaVersion":1,"profile":{"personal":{"fullName":{"ar":"سارة"}}},"cvs":[{"id":"cv1","name":"$name","locale":"ar","templateId":"clean-1","sections":[]}]}""",
    )

    @Test fun keepsOnlyTenVersionsNewestFirst() {
        var t = 0L
        val s = InMemoryStore { ++t }
        for (i in 1..15) s.save(doc("v$i"), "cv1")
        val v = s.versions("cv1")
        assertEquals(10, v.size)
        assertEquals("v15", v.first().cv.name)
        assertEquals("v6", v.last().cv.name)
    }

    @Test fun identicalSnapshotNotDuplicated() {
        val s = InMemoryStore()
        s.save(doc("a"), "cv1"); s.save(doc("a"), "cv1")
        assertEquals(1, s.versions("cv1").size)
    }

    @Test fun restoreBringsBackOldVersion() {
        val s = InMemoryStore()
        s.save(doc("one"), "cv1"); s.save(doc("two"), "cv1")
        val old = s.versions("cv1").last()
        val r = s.restore("cv1", old.id)
        assertEquals("one", assertNotNull(r).cvs[0].name)
    }

    @Test fun backupRoundTrip() {
        val s = InMemoryStore()
        s.save(doc("one"), "cv1"); s.save(doc("two"), "cv1")
        val text = Backup.export(s.load()!!, s.versions("cv1"), 123L)
        val (d, v) = Backup.import(text)
        assertEquals(s.load(), d)
        assertEquals(s.versions("cv1"), v)
    }

    @Test fun backupRejectsGarbageAndNewer() {
        assertEquals("not_a_backup", assertFailsWith<Backup.BackupException> { Backup.import("hello") }.message)
        assertEquals("not_a_backup", assertFailsWith<Backup.BackupException> { Backup.import("{\"a\":1}") }.message)
        val text = Backup.export(doc("x"), emptyList(), 1L).replace("\"backupVersion\": 1", "\"backupVersion\": 9")
        assertEquals("newer_version", assertFailsWith<Backup.BackupException> { Backup.import(text) }.message)
    }
}
