package cv.app

import android.graphics.Bitmap
import android.graphics.Canvas
import androidx.activity.ComponentActivity
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import androidx.compose.ui.unit.Density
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
 * Home screen drawn on the host JVM (Robolectric + Compose, native graphics) at 320dp in both UI languages,
 * at the normal font scale and at the largest system font scale (2.0), to see whether the Arabic labels wrap.
 * Host draw only - not a device run, not engine output.
 */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [33], qualifiers = "w320dp-h1400dp-xhdpi")
@GraphicsMode(GraphicsMode.Mode.NATIVE)
class HomeLangShotTest {
    @get:Rule val rule = createAndroidComposeRule<ComponentActivity>()

    private fun shoot(uiLang: String, fontScale: Float) {
        val app = RuntimeEnvironment.getApplication()
        val st = Settings.of(app); st.uiLang = uiLang
        val corpus = File(System.getProperty("contractsDir") ?: "../../contracts", "corpus/cases/01-ar-experienced.json")
        val seeded = Codec.parseDocument(corpus.readText())
        FileCvStore(File(app.filesDir, "cv")).save(seeded, seeded.cvs.first().id)
        val vm = AppViewModel(app)
        val fonts = AppFonts(app)
        rule.setContent {
            val d = LocalDensity.current
            CompositionLocalProvider(LocalDensity provides Density(d.density, fontScale)) {
                AppTheme(vm, fonts, vm.uiLang.value, "light") {
                    Box(Modifier.fillMaxSize()) { HomeScreen(vm) {} }
                }
            }
        }
        rule.waitForIdle()
        val view = rule.activity.window.decorView
        val bmp = Bitmap.createBitmap(view.width, view.height, Bitmap.Config.ARGB_8888)
        view.draw(Canvas(bmp))
        val f = File(File("build/home-shots").apply { mkdirs() }, "home-320dp-$uiLang-fs$fontScale.png")
        f.outputStream().use { bmp.compress(Bitmap.CompressFormat.PNG, 100, it) }
        println("home shot: ${f.absolutePath} ${bmp.width}x${bmp.height} lang=$uiLang fontScale=$fontScale")
        assertTrue(f.length() > 1000, "png written (${f.length()} bytes)")
    }

    @Test fun englishNormal() = shoot("en", 1.0f)
    @Test fun arabicNormal() = shoot("ar", 1.0f)
    @Test fun englishLargestFont() = shoot("en", 2.0f)
    @Test fun arabicLargestFont() = shoot("ar", 2.0f)
}
