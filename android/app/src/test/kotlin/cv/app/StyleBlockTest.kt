package cv.app

import cv.core.Codec
import cv.core.Edit
import cv.core.LayoutVersion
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
 * moving the page. Host JVM, Robolectric, not a device run.
 *
 * The block is derived off the calling thread since the render work moved to a background dispatcher, so every assertion
 * about it waits for the write (awaitStr) rather than reading on the next line. The undo assertions at the end are what
 * still prove the guarantee this test is named for: one undo takes the style and the block back together.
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

    /**
     * The block is derived off the calling thread, so the write lands after the gesture returns. This waits for it instead
     * of asserting on the next line: the main looper is idled so the launched coroutine can resume, and the loop gives the
     * background derivation time to finish. It still fails with the caller's own message when the block never arrives, so a
     * block that is never rewritten is a failure, not a timeout.
     */
    private fun awaitStr(vm: AppViewModel, id: String, path: String, expected: String, why: String) {
        val deadline = System.currentTimeMillis() + 10_000
        var seen: String? = null
        while (System.currentTimeMillis() < deadline) {
            org.robolectric.shadows.ShadowLooper.idleMainLooper()
            seen = str(block(vm, id), path)
            if (seen == expected) return
            Thread.sleep(10)
        }
        assertEquals(expected, seen, why)
    }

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
        awaitStr(vm, id, "margins.end", "15mm", "applying a look writes the block")

        Thread.sleep(1300)
        vm.edit(id) { Edit.setStyle(it, id, "margins", JsonPrimitive("relaxed")) }
        awaitStr(vm, id, "margins.end", "19mm", "the block follows the margin chip: 15 + relaxed 4")

        vm.edit(id) { Edit.setStyle(it, id, "accent", JsonPrimitive("#0F766E")) }
        awaitStr(vm, id, "accent", "#0F766E", "the block follows the accent chip")

        vm.edit(id) { Edit.setStyle(it, id, "fontSizeScale", JsonPrimitive(1.4)) }
        awaitStr(vm, id, "size.body", "14.7pt", "the block follows the font size chip: 10.5 * 1.4")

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

    /**
     * A block belongs to the gesture that produced it. The derivation runs off the calling thread, so an edit can push a
     * new undo step while it is still running, and the block must not be written into that newer step: undo would then
     * hand back a document carrying a block derived from a different one. The gesture's own step keeps the block it had,
     * and the next style gesture or fit change derives one for the document as it stands.
     */
    @Test fun aBlockIsNotWrittenIntoAnUndoStepThatReplacedItsOwn() {
        val (vm, id) = vmAndCv()
        vm.applyTemplate(id, "clean-1")
        awaitStr(vm, id, "margins.end", "15mm", "applying a look writes the block")

        Thread.sleep(1300)
        // The gesture queues the derivation on the main looper, which this test does not idle yet, so the coroutine is
        // still pending when the next edit lands. That is the window a slow device opens on its own.
        vm.edit(id) { Edit.setStyle(it, id, "margins", JsonPrimitive("relaxed")) }
        Thread.sleep(1300)
        // A text-only edit more than 1.2 s later is a new undo step, and it changes nothing the block is derived from.
        vm.edit(id) { Edit.renameCv(it, id, "renamed") }

        // Let every pending write run.
        val deadline = System.currentTimeMillis() + 3_000
        while (System.currentTimeMillis() < deadline) {
            org.robolectric.shadows.ShadowLooper.idleMainLooper()
            Thread.sleep(10)
        }
        assertEquals(
            "relaxed",
            vm.doc.value.cvs.first { it.id == id }.style?.get("margins")?.let { (it as JsonPrimitive).content },
            "the style gesture landed",
        )
        assertEquals(
            "15mm",
            str(block(vm, id), "margins.end"),
            "the block derived for the style gesture was written into the newer undo step",
        )
    }
    @Test fun candidateLayoutChoiceWritesMatchingHashVariantAndKeepsProfile() {
        org.junit.Assume.assumeTrue(BuildConfig.CV_VERSIONED_EXPORT)
        val (vm,id)=vmAndCv()
        val original=vm.doc.value.profile
        vm.chooseLayout(id,"ats-v3","b")
        val cv=vm.doc.value.cvs.first{it.id==id}
        assertEquals(original,vm.doc.value.profile)
        assertEquals("ats-v3",(cv.style?.get("layoutVersion") as JsonPrimitive).content)
        assertEquals("b",(cv.style?.get("variant") as JsonPrimitive).content)
        assertEquals(LayoutVersion.hashes.getValue("ats-v3").take(12),str(cv.render,"templateHash"))
        assertEquals("#1F3A5F",vm.resolved(id).style["accent"]?.let{(it as JsonPrimitive).content})
    }

}
