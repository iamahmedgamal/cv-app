package cv.app

import android.graphics.Bitmap
import android.graphics.Canvas
import androidx.activity.ComponentActivity
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.ui.Modifier
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import cv.core.Codec
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode
import java.io.File
import kotlin.test.assertTrue

/**
 * The export screen at 320dp, drawn on the host JVM (Robolectric + Compose), for the two states that matter in 1.0.63:
 * a CV that carries harakat (the ui.export.marks notice must be visible) and one that does not (no notice).
 * Host draw only - not a device run.
 */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [33], qualifiers = "w320dp-h1400dp-xhdpi")
@GraphicsMode(GraphicsMode.Mode.NATIVE)
class ExportShotTest {
    @get:Rule val rule = createAndroidComposeRule<ComponentActivity>()

    private fun shoot(caseFile: String, name: String, uiLang: String? = null, theme: String? = null) {
        val app = RuntimeEnvironment.getApplication()
        if (uiLang != null || theme != null) {
            val st = Settings.of(app)
            uiLang?.let { st.uiLang = it }
            theme?.let { st.theme = it }
        }
        val corpus = File(System.getProperty("contractsDir") ?: "../../contracts", "corpus/cases/$caseFile")
        val seeded = Codec.parseDocument(corpus.readText())
        FileCvStore(File(app.filesDir, "cv")).save(seeded, seeded.cvs.first().id)
        val vm = AppViewModel(app)
        val fonts = AppFonts(app)
        val cvId = seeded.cvs.first().id
        rule.setContent {
            AppTheme(vm, fonts, vm.uiLang.value, vm.theme.value) {
                Box(Modifier.fillMaxSize()) { ExportScreen(vm, cvId) {} }
            }
        }
        rule.waitForIdle()
        val view = rule.activity.window.decorView
        val bmp = Bitmap.createBitmap(view.width, view.height, Bitmap.Config.ARGB_8888)
        view.draw(Canvas(bmp))
        val f = File(File("build/export-shots").apply { mkdirs() }, "$name.png")
        f.outputStream().use { bmp.compress(Bitmap.CompressFormat.PNG, 100, it) }
        println("export shot: ${f.absolutePath} ${bmp.width}x${bmp.height}")
        assertTrue(f.length() > 1000, "png written (${f.length()} bytes)")
    }

    @Test fun exportScreenWithMarks() = shoot("01-ar-experienced.json", "export-320dp-ar-marks")

    @Test fun exportScreenWithoutMarks() = shoot("02-en-experienced.json", "export-320dp-en-nomarks")

    /** Arabic UI + dark theme: the app follows the device by default ("system") and has an Arabic UI locale. */
    @Test fun exportScreenArabicUiDark() = shoot("01-ar-experienced.json", "export-320dp-ar-ui-dark", uiLang = "ar", theme = "dark")
}
