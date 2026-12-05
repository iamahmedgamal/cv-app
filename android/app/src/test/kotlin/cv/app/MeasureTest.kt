package cv.app

import cv.core.Codec
import cv.core.Edit
import cv.core.PdfEngine
import cv.core.PdfOptions
import cv.core.PdfResult
import cv.core.ResolvedCv
import kotlinx.coroutines.runBlocking
import org.junit.After
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.annotation.Config
import java.io.File
import kotlin.test.assertEquals
import kotlin.test.assertTrue

/**
 * The two properties the crash fix claims, tested instead of asserted: one engine compile per document change even
 * though the preview and the hidden page counter both ask for a measurement, and a native failure (an Error, not an
 * Exception) turning into a state instead of taking the process down. Host JVM, stub engine, not a device run.
 */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [33])
class MeasureTest {
    private class Counting(val result: () -> PdfResult) : PdfEngine {
        var calls = 0
        override fun render(resolved: ResolvedCv, template: String) = ByteArray(0)
        override fun renderPdf(resolved: ResolvedCv, opts: PdfOptions): PdfResult { calls++; return result() }
    }

    @After fun restore() { Engines.pdf = app.cv.pdf.UnavailablePdfEngine("test done") }

    private fun vmAndCv(): Pair<AppViewModel, String> {
        val app = RuntimeEnvironment.getApplication()
        val vm = AppViewModel(app)
        val base = Codec.parseDocument(File(System.getProperty("contractsDir") ?: "../../contracts", "corpus/cases/01-ar-experienced.json").readText())
        val (d, id) = Edit.addCv(base.copy(cvs = emptyList()), "cv", "ar")
        vm.edit(null) { d }
        return vm to id
    }

    @Test fun oneCompilePerDocumentChange() = runBlocking {
        val (vm, id) = vmAndCv()
        val eng = Counting { PdfResult(ByteArray(64), 2, 0, true) }
        Engines.pdf = eng
        vm.measure(id)
        assertEquals(1, eng.calls, "first measurement compiles once")
        vm.measure(id) // the second call site asks for the same document
        assertEquals(1, eng.calls, "the same document is not compiled twice")
        val st = vm.measure.value[id]
        assertTrue(st is AppViewModel.MeasureState.Done, "state is Done, was $st")
        assertEquals(2, (st as AppViewModel.MeasureState.Done).pageCount, "page count carried")
        assertEquals(2, vm.pages.value[id], "page count reaches the Check mode rule")
        vm.edit(id) { d -> d.copy(cvs = d.cvs.map { if (it.id == id) it.copy(locale = "en") else it }) }
        vm.measure(id)
        assertEquals(2, eng.calls, "a changed document compiles again")
    }

    @Test fun aNativeErrorBecomesAState() = runBlocking {
        val (vm, id) = vmAndCv()
        Engines.pdf = Counting { throw OutOfMemoryError("native alloc failed") }
        vm.measure(id) // must not throw
        assertTrue(vm.measure.value[id] is AppViewModel.MeasureState.Failed, "state is Failed, was ${vm.measure.value[id]}")
        vm.measure(id) // a retry after failure also survives, and compiles again
        assertTrue(vm.measure.value[id] is AppViewModel.MeasureState.Failed, "still Failed")
    }
}
