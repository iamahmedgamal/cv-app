package cv.app

import android.graphics.Typeface
import app.cv.pdf.FontPack
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.annotation.Config
import kotlin.test.assertEquals
import kotlin.test.assertTrue

/**
 * The document preview's faces, tested instead of trusted.
 *
 * Preview.kt draws the CV in the same four faces the PDF engine renders with, so the preview cannot show a document the
 * PDF would not produce. Until this test the names it asked for were Inter and NotoSansArabic, which are not in this
 * tree at all, `*.ttf` would have dropped them if they were, and `AppFonts` swallowed the failure into
 * `FontFamily.Default`: the preview drew the platform default and nothing said so. That is the bug this file exists to
 * keep closed.
 *
 * What it proves: every face AppFonts names is a file in the bundle, its bytes hash to the value `fonts.lock.json`
 * pins, and it is one of the faces the engine itself renders with. What it does not prove: that a device draws with
 * them, which needs the device.
 */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [33])
class PreviewFontsTest {
    private val app get() = RuntimeEnvironment.getApplication()

    private fun readFace(name: String): ByteArray =
        app.assets.open("${AppFonts.PREVIEW_DIR}/$name").use { it.readBytes() }

    @Test
    fun everyPreviewFaceIsInTheBundleAndHashesToTheLock() {
        val lock = app.assets.open("${AppFonts.PREVIEW_DIR}/fonts.lock.json").bufferedReader().use { it.readText() }
        // verified() throws on a missing file and on any byte that differs from the lock, so this is the same check the
        // engine runs before it renders, pointed at the faces the preview draws with.
        FontPack.verified(lock, { readFace(it) }, AppFonts.PREVIEW_FACES)
        assertEquals(4, AppFonts.PREVIEW_FACES.size, "four preview faces: latin regular and bold, arabic regular and bold")
    }

    @Test
    fun everyPreviewFaceIsOneTheEngineRendersWith() {
        val strangers = AppFonts.PREVIEW_FACES.filterNot { it in FontPack.REQUIRED }
        assertTrue(strangers.isEmpty(), "the preview may only use faces the PDF uses; not in FontPack.REQUIRED: $strangers")
    }

    @Test
    fun everyPreviewFaceLoads() {
        val failed = AppFonts.PREVIEW_FACES.filter { name ->
            try {
                Typeface.createFromAsset(app.assets, "${AppFonts.PREVIEW_DIR}/$name")
                false
            } catch (e: Exception) {
                true
            }
        }
        assertTrue(failed.isEmpty(), "these faces would silently draw the platform default instead: $failed")
    }
}
