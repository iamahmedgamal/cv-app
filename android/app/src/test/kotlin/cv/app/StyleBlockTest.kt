package cv.app

import cv.core.Codec
import cv.core.Edit
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.annotation.Config
import java.io.File
import kotlin.test.assertEquals
import kotlin.test.assertNull

/**
 * The block follows the style: a margin, accent or font-size chip is one gesture and one undo step, and the stored block
 * changes with it. Before this, the block was written on template apply and on a fit-level change only, so a document
 * that already had one would keep its old values and, the day the template reads the block, the control would stop
 * moving the page. Host JVM, Robolectric, not a device run. Written, never executed: builds are stopped.
 */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [33])
class StyleBlockTest {
    private fun vmAndCv(): Pair<AppViewModel, String> {
        val app = RuntimeEnvironment.getApplication()
        val vm = AppViewModel(app)
        val base = Codec.parseDocument(File(System.getProperty("contractsDir") ?: "../../contracts", "corpus/cases/01-ar-experienced.json").readText())
        val (d, id) = Edit.addCv(base.copy(cvs = emptyList()), "cv", "ar")
        vm.edit(null) { d }
        return vm to id
    }

    private fun block(vm: AppViewModel, id: String): JsonObject? = vm.doc.value.cvs.first { it.id == id }.render

    private fun str(b: JsonObject?, path: String): String? {
        var cur: kotlinx.serialization.json.JsonElement = b ?: return null
        for (k in path.split('.')) cur = (cur as JsonObject)[k] ?: return null
        return (cur as JsonPrimitive).content
    }

    @Test fun aStyleChangeRewritesTheBlockInTheSameUndoStep() {
        val (vm, id) = vmAndCv()
        // the undo stack keeps one step per gesture only when gestures are more than 1.2 s apart (typing stays one step)
        Thread.sleep(1300)
        vm.applyTemplate(id, "clean-1")
        assertEquals("15mm", str(block(vm, id), "margins.end"), "applying a look writes the block")

        Thread.sleep(1300)
        vm.edit(id) { Edit.setStyle(it, id, "margins", JsonPrimitive("relaxed")) }
        assertEquals("19mm", str(block(vm, id), "margins.end"), "the block follows the margin chip: 15 + relaxed 4")

        vm.edit(id) { Edit.setStyle(it, id, "accent", JsonPrimitive("#0F766E")) }
        assertEquals("#0F766E", str(block(vm, id), "accent"), "the block follows the accent chip")

        vm.edit(id) { Edit.setStyle(it, id, "fontSizeScale", JsonPrimitive(1.4)) }
        assertEquals("14.7pt", str(block(vm, id), "size.body"), "the block follows the font size chip: 10.5 * 1.4")

        // one undo returns the style and the block together, so no state exists where they disagree
        vm.undoEdit()
        assertEquals("15mm", str(block(vm, id), "margins.end"), "undo carries the block back with the style")
        assertEquals("10.5pt", str(block(vm, id), "size.body"))
    }

    @Test fun aDocumentWithoutABlockIsLeftAlone() {
        val (vm, id) = vmAndCv()
        vm.edit(id) { Edit.setStyle(it, id, "margins", JsonPrimitive("relaxed")) }
        assertNull(block(vm, id), "no block is written for a document that never had one: the template is its fallback")
    }
}
