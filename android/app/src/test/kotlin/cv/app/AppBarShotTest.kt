package cv.app

import android.graphics.Bitmap
import android.graphics.Canvas
import androidx.activity.ComponentActivity
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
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
 * Every screen's app bar at the largest system font scale (2.0), in both UI languages, drawn on the host JVM
 * (Robolectric + Compose, native graphics). Host draws only - not a device run, not engine output.
 */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [33], qualifiers = "w320dp-h1400dp-xhdpi")
@GraphicsMode(GraphicsMode.Mode.NATIVE)
class AppBarShotTest {
    @get:Rule val rule = createAndroidComposeRule<ComponentActivity>()

    private fun shootAll(uiLang: String) {
        val app = RuntimeEnvironment.getApplication()
        Settings.of(app).uiLang = uiLang
        val corpus = File(System.getProperty("contractsDir") ?: "../../contracts", "corpus/cases/01-ar-experienced.json")
        val seeded = Codec.parseDocument(corpus.readText())
        FileCvStore(File(app.filesDir, "cv")).save(seeded, seeded.cvs.first().id)
        val vm = AppViewModel(app)
        val fonts = AppFonts(app)
        val cvId = seeded.cvs.first().id
        val noGo: (Screen) -> Unit = {}
        val screens: List<Pair<String, @Composable () -> Unit>> = listOf(
            "home" to { HomeScreen(vm, noGo) },
            "settings" to { SettingsScreen(vm, noGo) {} },
            "profile" to { ProfileHub(vm, noGo) {} },
            "editor" to { CvEditorScreen(vm, cvId, noGo) {} },
            "export" to { ExportScreen(vm, cvId) {} },
            "ats" to { AtsScreen(vm, cvId) {} },
            "versions" to { VersionsScreen(vm, cvId) {} },
            "snapshots" to { SnapshotsScreen(vm, cvId) {} },
            "trash" to { TrashScreen(vm) {} },
            "covers" to { CoverListScreen(vm, noGo) {} },
            "website" to { WebsiteScreen(vm) {} },
            "backup" to { BackupScreen(vm) {} },
            "import" to { ImportScreen(vm, noGo) {} },
        )
        var current by mutableStateOf<@Composable () -> Unit>({})
        rule.setContent {
            val d = LocalDensity.current
            CompositionLocalProvider(LocalDensity provides Density(d.density, 2.0f)) {
                AppTheme(vm, fonts, uiLang, "light") {
                    Box(Modifier.fillMaxSize()) { current() }
                }
            }
        }
        val outDir = File("build/appbar-shots").apply { mkdirs() }
        for ((name, screen) in screens) {
            current = screen
            rule.waitForIdle()
            val view = rule.activity.window.decorView
            val bmp = Bitmap.createBitmap(view.width, view.height, Bitmap.Config.ARGB_8888)
            view.draw(Canvas(bmp))
            val f = File(outDir, "fs2.0-$uiLang-$name.png")
            f.outputStream().use { bmp.compress(Bitmap.CompressFormat.PNG, 100, it) }
            println("appbar shot: ${f.name} ${bmp.width}x${bmp.height} ${f.length()} bytes")
            assertTrue(f.length() > 1000, "png written for $name")
        }
    }

    @Test fun everyAppBarAtLargestFontEnglish() = shootAll("en")
    @Test fun everyAppBarAtLargestFontArabic() = shootAll("ar")
}
