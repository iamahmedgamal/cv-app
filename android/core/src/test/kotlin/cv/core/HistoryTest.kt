package cv.core

import kotlin.test.*

class HistoryTest {
    @Test fun undoRedoBasics() {
        val u = UndoStack("a"); u.push("b"); u.push("c")
        assertEquals("b", u.undo()); assertEquals("a", u.undo()); assertEquals("a", u.undo())
        assertEquals("b", u.redo()); u.push("x")
        assertFalse(u.canRedo); assertEquals("x", u.current)
    }
    @Test fun limit200() {
        val u = UndoStack(0); for (i in 1..300) u.push(i)
        assertEquals(200, u.undoSteps); repeat(250) { u.undo() }; assertEquals(100, u.current)
    }
    @Test fun trash30Days() {
        val t = Trash<String>(); val day = 86_400_000L
        t.delete("1", "cv", 0); t.delete("2", "cv2", 0)
        assertEquals("cv", t.restore("1", 29 * day))
        assertNull(t.restore("2", 30 * day)); assertTrue(t.list(30 * day).isEmpty())
    }

    @Test fun replaceCurrentKeepsOneStep() {
        val u = UndoStack("a"); u.push("b"); u.replaceCurrent("bb"); u.replaceCurrent("bbb")
        assertEquals(1, u.undoSteps); assertEquals("a", u.undo()); assertEquals("bbb", u.redo())
    }
    @Test fun trashAndSnapshotFilesRoundTrip() {
        val cv = Edit.emptyDocument("ar", "x").cvs[0]
        val t = listOf(TrashedCv("1", 1000, cv), TrashedCv("2", 0, cv))
        assertEquals(t, HistoryCodec.decodeTrash(HistoryCodec.encodeTrash(t)))
        assertEquals(listOf("1"), HistoryCodec.purge(t, 30L * 86_400_000).map { it.id })
        assertEquals(emptyList(), HistoryCodec.purge(t, 1000 + 30L * 86_400_000))
        val s = listOf(NamedSnapshot(5, cv.id, "before interview", 7, cv))
        assertEquals(s, HistoryCodec.decodeSnapshots(HistoryCodec.encodeSnapshots(s)))
    }
}
