package cv.core

import java.io.File
import kotlin.test.*

class DraftTest {
    private fun tmp() = java.nio.file.Files.createTempDirectory("draft").toFile()

    @Test fun draftReplacesStoredDocAfterRestart() {
        val dir = tmp(); val stored = Edit.emptyDocument("ar", "a")
        val edited = Edit.setPersonalText(stored, "fullName", "ar", "أحمد")
        Draft.write(dir, edited)                       // app killed before autosave
        assertEquals(edited, Draft.recover(dir, stored)) // restart
        assertFalse(File(dir, Draft.FILE).exists())
        assertNull(Draft.recover(dir, edited))         // nothing left to recover
    }
    @Test fun draftEqualToStoredIsDroppedQuietly() {
        val dir = tmp(); val d = Edit.emptyDocument("en", "a")
        Draft.write(dir, d); assertNull(Draft.recover(dir, d)); assertFalse(File(dir, Draft.FILE).exists())
    }
    @Test fun corruptDraftIsKept() {
        val dir = tmp(); File(dir, Draft.FILE).writeText("{not json")
        assertNull(Draft.recover(dir, Edit.emptyDocument("en", "a")))
        assertTrue(File(dir, Draft.CORRUPT).exists()); assertFalse(File(dir, Draft.FILE).exists())
        assertEquals("{not json", File(dir, Draft.CORRUPT).readText())
    }
    @Test fun clearRemovesDraft() {
        val dir = tmp(); Draft.write(dir, Edit.emptyDocument("en", "a")); Draft.clear(dir); assertFalse(File(dir, Draft.FILE).exists())
    }
}
