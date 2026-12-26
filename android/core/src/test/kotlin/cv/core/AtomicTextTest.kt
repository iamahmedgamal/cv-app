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
            assertTrue(errors.isEmpty(), errors.joinToString("\n") { it.stackTraceToString() })
            assertTrue(f.readText() in values)
            assertEquals(listOf("document.json"), dir.list()!!.toList())
        } finally { dir.deleteRecursively() }
    }
    @Test fun repeatedSimultaneousWritersThroughPathAliasesKeepExactBytes() {
        val dir = createTempDir()
        try {
            val target = File(dir,"document.json")
            val alias = File(dir,"./document.json")
            val values = (1..8).map { "$it".repeat(4096) }
            repeat(32) {
                AtomicText.write(target,"old")
                val start = java.util.concurrent.CountDownLatch(1)
                val errors = java.util.concurrent.ConcurrentLinkedQueue<Throwable>()
                val writers=values.mapIndexed { i, text -> thread {
                    try { start.await(); AtomicText.write(if(i%2==0)target else alias,text) }
                    catch(e:Throwable){errors.add(e)}
                } }
                start.countDown();writers.forEach { it.join() }
                assertTrue(errors.isEmpty(),errors.joinToString("\n") { it.stackTraceToString() })
                assertTrue(target.readText() in values)
                assertEquals(listOf("document.json"),dir.list()!!.toList())
            }
        } finally { dir.deleteRecursively() }
    }

    @Test fun differentTargetsCanCreateSameParentConcurrently() {
        val dir=createTempDir()
        try {
            val parent=File(dir,"new-parent")
            val start=java.util.concurrent.CountDownLatch(1)
            val errors=java.util.concurrent.ConcurrentLinkedQueue<Throwable>()
            val writers=(1..8).map { i->thread {
                try { start.await();AtomicText.write(File(parent,"$i.json"),"value-$i") }
                catch(e:Throwable){errors.add(e)}
            } }
            start.countDown();writers.forEach {it.join()}
            assertTrue(errors.isEmpty(),errors.joinToString("\n") {it.stackTraceToString()})
            for(i in 1..8) assertEquals("value-$i",File(parent,"$i.json").readText())
            assertEquals(8,parent.list()!!.size)
        }finally{dir.deleteRecursively()}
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
