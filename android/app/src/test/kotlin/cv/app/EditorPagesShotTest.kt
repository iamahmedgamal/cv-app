package cv.app

import android.graphics.Bitmap
import android.graphics.Canvas
import androidx.activity.ComponentActivity
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.assertHasClickAction
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import androidx.compose.ui.unit.Density
import cv.core.Codec
import cv.core.PdfEngine
import cv.core.PdfOptions
import cv.core.PdfResult
import cv.core.ResolvedCv
import kotlinx.coroutines.runBlocking
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode
import java.io.File
import kotlin.test.assertTrue
import kotlin.test.assertEquals

/**
 * The page-count label at the top of the editor, at the widths and font scales where it could overflow.
 *
 * Patch 22 argues from arithmetic that no shipped width can make a 999-page label ellipsise: the label scales with the
 * font, the 144dp of icon buttons beside it does not, so the label has 176dp at 320dp and needs 147dp at fontScale 2.0.
 * These four frames put that claim on screen instead of leaving it as an argument. 240dp is narrower than anything the
 * app ships to and is here only as the case where overflow should be certain.
 *
 * Same stubbed engine as the screen harness: the page count is a fact the stub supplies, so the label has something
 * to print. The editor is drawn alone, because 240dp is narrower than the rest of the harness is laid out for.
 */
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
class EditorPagesShotTest {
    @get:Rule val rule = createAndroidComposeRule<ComponentActivity>()

    /** The engine, replaced: a fixed page count, so the app bar has a number to print. */
    private class StubPdf(private val pages: Int) : PdfEngine {
        override fun render(resolved: ResolvedCv, template: String) = ByteArray(0)
        override fun renderPdf(resolved: ResolvedCv, opts: PdfOptions) =
            PdfResult(ByteArray(64), pages, 1, true, pages)
    }

    private fun shoot(tag: String, lang: String, fontScale: Float, pages: Int = 999, assertActions: Boolean = false) {
        val app = RuntimeEnvironment.getApplication()
        Settings.of(app).uiLang = lang
        val corpus = File(System.getProperty("contractsDir") ?: "../../contracts", "corpus/cases/01-ar-experienced.json")
        val seeded = Codec.parseDocument(corpus.readText())
        FileCvStore(File(app.filesDir, "cv")).save(seeded, seeded.cvs.first().id)
        Engines.pdf = StubPdf(pages)
        val vm = AppViewModel(app)
        val fonts = AppFonts(app)
        val cvId = seeded.cvs.first().id
        vm.setPages(cvId, pages)
        vm.setFit(cvId, true)
        runBlocking { vm.measure(cvId) }

        var destination: Screen? = null
        rule.setContent {
            val d = LocalDensity.current
            CompositionLocalProvider(LocalDensity provides Density(d.density, fontScale)) {
                AppTheme(vm, fonts, lang, "light") {
                    Box(Modifier.fillMaxSize()) { CvEditorScreen(vm, cvId, { destination = it }) {} }
                }
            }
        }
        rule.waitForIdle()

        val view = rule.activity.window.decorView
        val bmp = Bitmap.createBitmap(view.width, view.height, Bitmap.Config.ARGB_8888)
        view.draw(Canvas(bmp))
        val dir = File("build/harness/overflow").apply { mkdirs() }
        val f = File(dir, "$tag.png")
        f.outputStream().use { bmp.compress(Bitmap.CompressFormat.PNG, 100, it) }
        println("harness: ${f.absolutePath} ${bmp.width}x${bmp.height} ${f.length()} bytes")
        assertTrue(f.length() > 1000, "png written for $tag")
        if (assertActions) {
            val edit = rule.onNodeWithTag("cv.editor.edit.personal").assertIsDisplayed().assertHasClickAction()
            val export = rule.onNodeWithTag("cv.editor.export").assertIsDisplayed().assertHasClickAction()
            edit.performClick()
            rule.runOnIdle { assertEquals(Screen.ProfilePersonalFromCv(seeded.cvs.first().locale), destination) }
            export.performClick()
            rule.runOnIdle { assertEquals(Screen.Export(cvId), destination) }
        }
    }

    /**
     * The export screen for a CV with no sections: the guard's own frame. The CV keeps its name and its contact fields,
     * because that is exactly the case the guard is about, a document that would otherwise export as a name and an email.
     */
    private fun shootEmptyExport(tag: String, lang: String) {
        val app = RuntimeEnvironment.getApplication()
        Settings.of(app).uiLang = lang
        val corpus = File(System.getProperty("contractsDir") ?: "../../contracts", "corpus/cases/01-ar-experienced.json")
        val seeded = Codec.parseDocument(corpus.readText())
        val empty = seeded.cvs.first().copy(sections = emptyList())
        val doc = seeded.copy(cvs = listOf(empty))
        FileCvStore(File(app.filesDir, "cv")).save(doc, empty.id)
        Engines.pdf = StubPdf(1)
        val vm = AppViewModel(app)
        val fonts = AppFonts(app)
        vm.setPages(empty.id, 1)
        runBlocking { vm.measure(empty.id) }
        rule.setContent {
            AppTheme(vm, fonts, lang, "light") { Box(Modifier.fillMaxSize()) { ExportScreen(vm, empty.id) {} } }
        }
        rule.waitForIdle()
        val view = rule.activity.window.decorView
        val bmp = Bitmap.createBitmap(view.width, view.height, Bitmap.Config.ARGB_8888)
        view.draw(Canvas(bmp))
        val dir = File("build/harness/overflow").apply { mkdirs() }
        val f = File(dir, "$tag.png")
        f.outputStream().use { bmp.compress(Bitmap.CompressFormat.PNG, 100, it) }
        println("harness: ${f.absolutePath} ${bmp.width}x${bmp.height} ${f.length()} bytes")
        assertTrue(f.length() > 1000, "png written for $tag")
    }

    @Test @Config(sdk = [33], qualifiers = "w240dp-h1400dp-xhdpi")
    fun w240FontScale2English() = shoot("w240-fs2-en", "en", 2.0f)

    @Test @Config(sdk = [33], qualifiers = "w240dp-h1400dp-xhdpi")
    fun w240FontScale2Arabic() = shoot("w240-fs2-ar", "ar", 2.0f)

    @Test @Config(sdk = [33], qualifiers = "w240dp-h1400dp-xhdpi")
    fun w240FontScale1English() = shoot("w240-fs1-en", "en", 1.0f)

    @Test @Config(sdk = [33], qualifiers = "w320dp-h1400dp-xhdpi")
    fun w320FontScale2English() = shoot("w320-fs2-en", "en", 2.0f)

    @Test @Config(sdk = [33], qualifiers = "w320dp-h700dp-xhdpi")
    fun w320TypicalHeightFontScale2EnglishActions() = shoot("w320-h700-fs2-en-actions", "en", 2.0f, assertActions = true)

    @Test @Config(sdk = [33], qualifiers = "w320dp-h700dp-xhdpi")
    fun w320TypicalHeightFontScale2ArabicActions() = shoot("w320-h700-fs2-ar-actions", "ar", 2.0f, assertActions = true)

    @Test @Config(sdk = [33], qualifiers = "w320dp-h1400dp-xhdpi")
    fun emptyCvExportEnglish() = shootEmptyExport("empty-export-en", "en")

    @Test @Config(sdk = [33], qualifiers = "w320dp-h1400dp-xhdpi")
    fun emptyCvExportArabic() = shootEmptyExport("empty-export-ar", "ar")
}
