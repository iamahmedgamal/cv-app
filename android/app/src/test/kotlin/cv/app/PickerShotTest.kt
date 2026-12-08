package cv.app

import android.graphics.Bitmap
import android.graphics.Canvas
import androidx.activity.ComponentActivity
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.width
import androidx.compose.ui.Modifier
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import androidx.compose.ui.unit.dp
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
 * Draws the look picker on the host JVM at 320dp wide (Robolectric + Compose), into a real bitmap through the view tree.
 * These are Compose draws of the picker's own preview boxes - still not engine output, and not a device run.
 */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [33], qualifiers = "w320dp-h1400dp-xhdpi")
@GraphicsMode(GraphicsMode.Mode.NATIVE)
class PickerShotTest {
    @get:Rule val rule = createAndroidComposeRule<ComponentActivity>()

    @Test
    @Config(sdk = [33], qualifiers = "w1600dp-h1200dp-xhdpi")
    fun drawsEveryCardWide() {
        val app = RuntimeEnvironment.getApplication()
        val corpus = File(System.getProperty("contractsDir") ?: "../../contracts", "corpus/cases/02-en-experienced.json")
        val seeded = cv.core.Codec.parseDocument(corpus.readText())
        FileCvStore(File(app.filesDir, "cv")).save(seeded, seeded.cvs.first().id)
        val vm = AppViewModel(app)
        val fonts = AppFonts(app)
        val cv = vm.doc.value.cvs.first()
        rule.setContent { AppTheme(vm, fonts, vm.uiLang.value, "light") { LookPicker(vm, cv) } }
        rule.waitForIdle()
        val view = rule.activity.window.decorView
        val bmp = Bitmap.createBitmap(view.width, view.height, Bitmap.Config.ARGB_8888)
        view.draw(Canvas(bmp))
        val f = File(File("build/picker-shots").apply { mkdirs() }, "picker-1600dp-en.png")
        f.outputStream().use { bmp.compress(Bitmap.CompressFormat.PNG, 100, it) }
        println("wide picker shot: ${f.absolutePath} ${bmp.width}x${bmp.height}")
    }

    @Test fun drawsThePickerAt320dp() {
        val app = RuntimeEnvironment.getApplication()
        // seed a real CV from the contracts corpus so the thumbnails draw a document, not an empty page
        val corpus = File(System.getProperty("contractsDir") ?: "../../contracts", "corpus/cases/02-en-experienced.json")
        val seeded = cv.core.Codec.parseDocument(corpus.readText())
        FileCvStore(File(app.filesDir, "cv")).save(seeded, seeded.cvs.first().id)
        val vm = AppViewModel(app)
        val fonts = AppFonts(app)
        val cv = vm.doc.value.cvs.first()
        val lang = vm.uiLang.value
        val outDir = File("build/picker-shots").apply { mkdirs() }

        rule.setContent {
            AppTheme(vm, fonts, lang, "light") {
                Box(Modifier.width(320.dp)) { LookPicker(vm, cv) }
            }
        }
        rule.waitForIdle()
        val view = rule.activity.window.decorView
        println("decorView ${view.width}x${view.height}")
        val w = if (view.width > 0) view.width else 640
        val h = if (view.height > 0) view.height else 2000
        val bmp = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888)
        view.draw(Canvas(bmp))
        val f = File(outDir, "picker-320dp-$lang.png")
        f.outputStream().use { bmp.compress(Bitmap.CompressFormat.PNG, 100, it) }
        println("picker shot: ${f.absolutePath} ${bmp.width}x${bmp.height}, families=${vm.lookFamilies.size}, looks=${vm.lookFamilies.sumOf { it.second.size }}")
        // the picker's contents and order must be exactly the contract registry (tokens.json templates.order)
        val registry = kotlinx.serialization.json.Json.parseToJsonElement(
            app.assets.open("contract/tokens.json").bufferedReader().use { it.readText() }
        ).let { it as kotlinx.serialization.json.JsonObject }
            .let { (it["templates"] as kotlinx.serialization.json.JsonObject)["order"] as kotlinx.serialization.json.JsonArray }
            .map { it.toString().trim('"') }
        val drawn = vm.lookFamilies.flatMap { it.second }
        println("registry order (${registry.size}): " + registry.joinToString(" "))
        println("picker order   (${drawn.size}): " + drawn.joinToString(" "))
        // The registry holds twenty looks; the picker shows the ones the engine template declares. institutional-1 is
        // withheld on purpose - its tile stays out until a full sweep and a promoted build - so the expectation is the
        // registry minus that one. Naming it is the point: a look that vanishes from the picker without this set
        // changing fails, and so does one that appears without being removed from it.
        // institutional-1 used to be absent from the template's table, so the picker withheld it by simply not drawing
        // it. It has its own look now, so nothing is withheld.
        val withheld = emptySet<String>()
        kotlin.test.assertEquals(withheld, registry.filterNot { it in drawn }.toSet(), "the picker withholds exactly the looks named here")
        kotlin.test.assertEquals(registry.filterNot { it in withheld }.toSet(), drawn.toSet(), "picker draws every registry look except the withheld ones")
        kotlin.test.assertEquals(registry.count { it !in withheld }, drawn.size, "no duplicates or extras")
        assertTrue(f.length() > 1000, "png written (${f.length()} bytes)")
    }
}
