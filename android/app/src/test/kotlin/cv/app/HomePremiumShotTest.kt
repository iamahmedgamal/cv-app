package cv.app

import android.graphics.Bitmap
import android.graphics.Canvas
import androidx.activity.ComponentActivity
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.test.assertHasClickAction
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import androidx.compose.ui.unit.Density
import cv.core.Edit
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode
import java.io.File
import kotlin.test.assertEquals
import kotlin.test.assertTrue

/** Host native-graphics screenshots and actual action callbacks, entirely synthetic, offline lab. */
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
class HomePremiumShotTest {
    @get:Rule val rule = createAndroidComposeRule<ComponentActivity>()

    private fun capture(lang: String, theme: String, scale: Float, count: Int, width: Int) {
        val app = RuntimeEnvironment.getApplication()
        Settings.of(app).uiLang = lang
        var seed = Edit.emptyDocument(lang, if (lang == "ar") "سيرة اختبار" else "QA resume")
        if (count == 0) seed = seed.copy(cvs = emptyList())
        else if (count > 1) for (i in 2..count) {
            seed = Edit.addCv(seed, if (lang == "ar") "سيرة اختبار $i" else "QA resume $i", if (i % 2 == 0) "en" else "ar").first
        }
        FileCvStore(File(app.filesDir, "cv")).save(seed, seed.cvs.firstOrNull()?.id)
        val vm = AppViewModel(app)
        assertEquals(count, vm.doc.value.cvs.size)
        val fonts = AppFonts(app)
        var destination: Screen? = null
        rule.setContent {
            val d = LocalDensity.current
            CompositionLocalProvider(LocalDensity provides Density(d.density, scale)) {
                AppTheme(vm, fonts, lang, theme) {
                    Box(Modifier.fillMaxSize()) { HomeScreen(vm) { destination = it } }
                }
            }
        }
        rule.waitForIdle()
        rule.onNodeWithTag(if (count == 0) "home.welcome" else "home.workspace").assertIsDisplayed()
        rule.onNodeWithTag(if (count == 0) "home.workspace" else "home.welcome").assertDoesNotExist()
        rule.onNodeWithTag("home.new").assertIsDisplayed().assertHasClickAction()
        val import = rule.onNodeWithTag("home.import").assertIsDisplayed().assertHasClickAction()
        val first = seed.cvs.firstOrNull()?.let { rule.onNodeWithTag("home.version.${it.id}").assertIsDisplayed().assertHasClickAction() }
        val view = rule.activity.window.decorView
        val bmp = Bitmap.createBitmap(view.width, view.height, Bitmap.Config.ARGB_8888)
        view.draw(Canvas(bmp))
        val f = File(File("build/home-premium-shots").apply { mkdirs() }, "home-$width-$lang-$theme-fs$scale-count$count.png")
        f.outputStream().use { bmp.compress(Bitmap.CompressFormat.PNG, 100, it) }
        assertTrue(f.length() > 1000)
        import.performClick()
        rule.runOnIdle { assertEquals(Screen.ImportCv, destination) }
        first?.performClick()
        if (count > 0) rule.runOnIdle { assertEquals(Screen.CvEditor(seed.cvs.first().id), destination) }
        println("home visual: $lang $theme $width dp fontScale=$scale count=$count, visible actions and exact callbacks")
    }

    @Test @Config(sdk=[33], qualifiers="w320dp-h700dp-xhdpi")
    fun returningArabicDarkLarge() = capture("ar","dark",2f,3,320)
    @Test @Config(sdk=[33], qualifiers="w320dp-h700dp-xhdpi")
    fun returningEnglishLightLarge() = capture("en","light",2f,3,320)
    @Test @Config(sdk=[33], qualifiers="w390dp-h844dp-xhdpi")
    fun returningEnglishDarkNormal() = capture("en","dark",1f,1,390)
    @Test @Config(sdk=[33], qualifiers="w390dp-h844dp-xhdpi")
    fun returningArabicLightNormal() = capture("ar","light",1f,1,390)
    @Test @Config(sdk=[33], qualifiers="w320dp-h700dp-xhdpi")
    fun emptyArabicDarkLarge() = capture("ar","dark",2f,0,320)
    @Test @Config(sdk=[33], qualifiers="w320dp-h700dp-xhdpi")
    fun emptyEnglishLightLarge() = capture("en","light",2f,0,320)
    @Test @Config(sdk=[33], qualifiers="w390dp-h844dp-xhdpi")
    fun emptyEnglishDarkNormal() = capture("en","dark",1f,0,390)
    @Test @Config(sdk=[33], qualifiers="w390dp-h844dp-xhdpi")
    fun emptyArabicLightNormal() = capture("ar","light",1f,0,390)
}
