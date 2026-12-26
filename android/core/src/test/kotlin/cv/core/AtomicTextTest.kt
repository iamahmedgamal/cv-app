package cv.core

import java.io.File
import java.io.IOException
import kotlin.concurrent.thread
import kotlin.test.*

class AtomicTextTest {
    @Test fun sequentialReplacementOfExistingFileKeepsOnlyNewestBytes() {
        val dir = createTempDir()
        try {
            val f = File(dir, "document.json")
            AtomicText.write(f, "old")
            AtomicText.write(f, "new")
            assertEquals("new", f.readText())
            assertEquals(listOf("document.json"), dir.list()!!.toList())
        } finally { dir.deleteRecursively() }
    }

    @Test fun replaceAndConcurrentWritersNeverLeavePartialFile() {
        val dir = createTempDir()
        try {
            val f = File(dir, "document.json")
            AtomicText.write(f, "old")
            val values = (1..8).map { "$it".repeat(4096) }
            val errors = java.util.concurrent.ConcurrentLinkedQueue<Throwable>()
            values.map { text -> thread { runCatching { AtomicText.write(f, text) }.exceptionOrNull()?.let { errors.add(it) } } }.forEach { it.join() }
            assertTrue(errors.isEmpty())
            assertTrue(f.readText() in values)
            assertEquals(listOf("document.json"), dir.list()!!.toList())
        } finally { dir.deleteRecursively() }
    }
    @Test fun failedRenameDoesNotDeleteExistingTargetOrLeaveTemporaryFile() {
        val dir = createTempDir()
        try {
            val target = File(dir, "document.json").apply { mkdir() }
            File(target, "keep").writeText("old")
            assertFailsWith<IOException> { AtomicText.write(target, "new") }
            assertEquals("old", File(target, "keep").readText())
            assertEquals(listOf("document.json"), dir.list()!!.toList())
        } finally { dir.deleteRecursively() }
    }
}
