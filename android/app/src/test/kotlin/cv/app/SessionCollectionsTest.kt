package cv.app

import cv.core.Edit
import java.nio.file.Files
import org.junit.Test
import kotlin.test.*

/**
 * The reload boundary: what a session change may and may not carry across it.
 *
 * These are the rules the owner set: guest data never moves into an account on its own, and an account's data never
 * shows in guest mode. The switch order is what enforces both, so it is what these tests pin.
 */
class SessionCollectionsTest {
    private fun collections() = SessionCollections(LocalCollectionRouter(Files.createTempDirectory("session").toFile()))

    @Test fun aSwitchFlushesIntoTheCollectionBeingLeftNotTheOneArriving() {
        val c = collections()
        c.cvs.save(Edit.emptyDocument("ar", "guest CV"))
        val switched = c.switchTo("uid-one") { old -> old.save(Edit.emptyDocument("ar", "guest edit"), null) }
        assertTrue(switched)
        assertNull(c.cvs.load(), "the flush must not land in the collection the session just moved to")
        c.switchTo(null) {}
        assertEquals("guest edit", c.cvs.load()!!.cvs.single().name)
    }

    @Test fun accountDataNeverAppearsInGuestMode() {
        val c = collections()
        c.switchTo("uid-one") {}
        c.cvs.save(Edit.emptyDocument("en", "account CV"))
        c.switchTo(null) {}
        assertNull(c.cvs.load())
        assertTrue(c.covers.load().isEmpty())
    }

    @Test fun aSecondAccountCannotReadTheFirst() {
        val c = collections()
        c.switchTo("uid-one") {}
        c.cvs.save(Edit.emptyDocument("en", "first private CV"))
        c.switchTo("uid-two") {}
        assertNull(c.cvs.load())
        c.switchTo("uid-one") {}
        assertEquals("first private CV", c.cvs.load()!!.cvs.single().name)
    }

    @Test fun theSameUidIsNotASwitchAndDoesNotFlush() {
        val c = collections()
        c.switchTo("uid-one") {}
        var flushes = 0
        assertFalse(c.switchTo("uid-one") { flushes++ })
        assertEquals(0, flushes)
    }

    @Test fun aHandleTakenBeforeTheSwitchStaysOnTheOldCollection() {
        val c = collections()
        c.cvs.save(Edit.emptyDocument("ar", "guest CV"))
        val guestStore = c.cvs
        c.switchTo("uid-one") {}
        assertNotSame(guestStore, c.cvs)
        assertEquals("guest CV", guestStore.load()!!.cvs.single().name)
        assertNull(c.cvs.load())
    }
}
