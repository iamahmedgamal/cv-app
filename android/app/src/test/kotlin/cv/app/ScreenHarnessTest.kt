package cv.app

import android.graphics.Bitmap
import android.graphics.Canvas
import androidx.activity.ComponentActivity
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.hasTestTag
import androidx.compose.ui.test.performTextInput
import androidx.compose.ui.test.performTouchInput
import androidx.compose.ui.test.swipeUp
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import androidx.compose.ui.unit.Density
import androidx.compose.ui.unit.dp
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

/**
 * The screenshot harness: every screen of the app drawn to an image inside a test, on the host JVM (Robolectric +
 * Compose, native graphics), at 320dp in both UI languages.
 *
 * This is the only way a visual change can be seen without a device, and the CV app is judged on how it looks. The
 * frames land in `build/harness/<lang>/<screen>.png`; CI uploads that directory as an artifact, so a change can be
 * compared before and after by looking at two runs.
 *
 * What it is not: a device run, a golden-image comparison, or engine output. The PDF engine is a stub that reports a
 * fixed page count, so the fit panel and the check panel show their real layout with invented numbers. Roborazzi-style
 * golden diffing can be layered on top of the same files later; the capture itself does not depend on it.
 *
 * Every frame from here is stubbed in exactly one way: the page count and the fit level come from `StubPdf`, not from a
 * render. The layout, the text, the strings and the findings are real. When a frame from this harness is shown to
 * anyone, it is called stubbed, because the one number the design is about is the one the stub supplies.
 */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [33], qualifiers = "w320dp-h1400dp-xhdpi")
@GraphicsMode(GraphicsMode.Mode.NATIVE)
class ScreenHarnessTest {
    @get:Rule val rule = createAndroidComposeRule<ComponentActivity>()

    /** The engine, replaced: a fixed page count and fit level, so the panels that report them have something to say. */
    private class StubPdf(private val pages: Int, private val level: Int) : PdfEngine {
        override fun render(resolved: ResolvedCv, template: String) = ByteArray(0)
        override fun renderPdf(resolved: ResolvedCv, opts: PdfOptions) =
            PdfResult(ByteArray(64), pages, level, pages <= opts.target, pages)
    }

    private fun shootAll(
        lang: String,
        tag: String = "",
        fontScale: Float = 1.0f,
        pages: Int = 2,
        level: Int = 1,
        case: String = "corpus/cases/01-ar-experienced.json",
        jobText: String = "",
    ) {
        val app = RuntimeEnvironment.getApplication()
        Settings.of(app).uiLang = lang
        val corpus = File(System.getProperty("contractsDir") ?: "../../contracts", case)
        val seeded = Codec.parseDocument(corpus.readText())
        FileCvStore(File(app.filesDir, "cv")).save(seeded, seeded.cvs.first().id)
        Engines.pdf = StubPdf(pages, level)
        val vm = AppViewModel(app)
        val fonts = AppFonts(app)
        val cvId = seeded.cvs.first().id
        vm.setPages(cvId, pages)
        vm.setFit(cvId, true)
        runBlocking { vm.measure(cvId) }

        // The check path, warmed once with its duration printed. The panel's own first call is what the Check frame
        // waits on, and without a number in the log a slow runner and a stuck one look the same from outside. The call
        // is the same one the panel makes, so it warms whatever is lazy rather than faking anything.
        val warm = Thread {
            val t0 = System.currentTimeMillis()
            runCatching { vm.runChecks(cvId, jobText) }.onSuccess { r ->
                println(
                    "harness: runChecks took ${System.currentTimeMillis() - t0} ms, ${r.first.findings.size} findings, " +
                        "${r.first.completeness.percent}% complete, ${r.first.completeness.missing.size} missing, " +
                        "keyword gap ${r.first.keywordGap?.missing?.size ?: "none"}"
                )
            }
        }
        warm.start()
        warm.join(30_000)
        if (warm.isAlive) println("harness: first runChecks did not finish in 30 s")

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
            // Check mode on its own, with a page count set: this is the surface the findings work is about.
            "check" to { Box(Modifier.fillMaxSize()) { CheckPanel(vm, cvId) } },
            // The fit panel on its own. In the editor frame it sits below the fold, and it is the app's promise.
            "fit" to { Box(Modifier.fillMaxSize().padding(12.dp)) { FitPanel(vm, cvId) } },
        )

        var current by mutableStateOf<@Composable () -> Unit>({})
        rule.setContent {
            val d = LocalDensity.current
            CompositionLocalProvider(LocalDensity provides Density(d.density, fontScale)) {
                AppTheme(vm, fonts, lang, "light") {
                    Box(Modifier.fillMaxSize()) { current() }
                }
            }
        }
        val outDir = File("build/harness/$lang$tag").apply { mkdirs() }
        for ((name, screen) in screens) {
            current = screen
            rule.waitForIdle()
            // Check mode runs its checks on Dispatchers.Default behind a 500ms delay, and waitForIdle does not see that
            // work. This waits for the panel's own content instead of for a stopwatch: a fixed sleep is how the frame
            // came out as a screenshot of the waiting state, looking like a design that had not been drawn yet. If the
            // checks never land the test fails here, which is the answer worth having.
            if (name == "check") {
                try {
                    rule.waitUntil(30_000) {
                        rule.onAllNodes(hasTestTag("check.percent")).fetchSemanticsNodes().isNotEmpty()
                    }
                } catch (e: Throwable) {
                    // Capture the state the panel is actually in, then fail: the frame is the evidence.
                    val view = rule.activity.window.decorView
                    val bmp = Bitmap.createBitmap(view.width, view.height, Bitmap.Config.ARGB_8888)
                    view.draw(Canvas(bmp))
                    File("build/harness/$lang$tag").apply { mkdirs() }
                        .resolve("check-nochecks.png").outputStream().use { bmp.compress(Bitmap.CompressFormat.PNG, 100, it) }
                    throw AssertionError("the checks never arrived: Check mode was still showing its waiting or failed state after 30 s", e)
                }
                if (jobText.isNotEmpty()) {
                    // The keyword gap only exists once a posting is pasted, and pasting is a UI action, so the frame
                    // does the action instead of the panel taking a test-only parameter.
                    rule.onAllNodes(hasSetTextAction())[0].performTextInput(jobText)
                    rule.waitUntil(30_000) {
                        rule.onAllNodes(hasTestTag("check.keywords")).fetchSemanticsNodes().isNotEmpty()
                    }
                }
                rule.waitForIdle()
            }
            val view = rule.activity.window.decorView
            val bmp = Bitmap.createBitmap(view.width, view.height, Bitmap.Config.ARGB_8888)
            view.draw(Canvas(bmp))
            val f = File(outDir, "$name.png")
            f.outputStream().use { bmp.compress(Bitmap.CompressFormat.PNG, 100, it) }
            println("harness: ${f.absolutePath} ${bmp.width}x${bmp.height} ${f.length()} bytes")
            assertTrue(f.length() > 1000, "png written for $name")
            // A frame that does not contain the control is no evidence about the control. In the collapsed list the
            // "Show all" button sits below the fold, so the show-all variant gets a second frame taken at the bottom of
            // the panel. Swipes, not a scroll-to-node: the panel is a plain scrolling Column and a drag cannot fire a
            // click on the way past.
            if (name == "check" && tag == "-showall") {
                val scroller = rule.onAllNodes(hasTestTag("check.scroll"))
                repeat(8) {
                    scroller[0].performTouchInput { swipeUp() }
                    rule.waitForIdle()
                }
                val v2 = rule.activity.window.decorView
                val b2 = Bitmap.createBitmap(v2.width, v2.height, Bitmap.Config.ARGB_8888)
                v2.draw(Canvas(b2))
                val f2 = File(outDir, "check-bottom.png")
                f2.outputStream().use { b2.compress(Bitmap.CompressFormat.PNG, 100, it) }
                println("harness: ${f2.absolutePath} (scrolled to the end of the panel)")
                assertTrue(f2.length() > 1000, "scrolled png written for check")
            }
        }
    }

    /**
     * How many findings each corpus case produces, printed for every case and then used to choose the one that can
     * actually show the show-all branch. Findings come from the real engine (one Assist, the same data the app loads);
     * only the page count is the stub's.
     */
    private fun findingsPerCase(app: android.app.Application): List<Triple<String, Int, Int>> {
        val assist = cv.core.assist.Assist(cv.core.assist.AssistData { n ->
            app.assets.open("assist/$n").bufferedReader(Charsets.UTF_8).use { it.readText() }
        })
        val dir = File(System.getProperty("contractsDir") ?: "../../contracts", "corpus/cases")
        return dir.listFiles().orEmpty().filter { it.name.endsWith(".json") }.sortedBy { it.name }.map { f ->
            val doc = Codec.parseDocument(f.readText())
            val json = cv.core.Codec.json.encodeToJsonElement(cv.core.CvDocument.serializer(), doc)
                as kotlinx.serialization.json.JsonObject
            val r = runCatching { assist.runChecks(json, doc.cvs.first().id, 2, null) }
            Triple(f.name, r.getOrNull()?.findings?.size ?: -1, r.getOrNull()?.completeness?.percent ?: -1)
        }
    }

    @Test fun everyScreenEnglish() = shootAll("en")

    @Test fun everyScreenArabic() = shootAll("ar")

    /** The two fit-panel states the design work is about: a CV that fits one page, and one that does not. */
    @Test fun fitPanelOnePage() = shootAll("en", tag = "-onepage", pages = 1, level = 0)

    @Test fun fitPanelNotReached() = shootAll("ar", tag = "-notreached", pages = 2, level = 3)

    /**
     * Check mode with something to check: a minimal CV and a pasted posting, so the frame has a completeness under 100,
     * a keyword gap, and findings to lay out as cards. Stubbed in the same way as every frame here: the page count.
     */
    @Test fun checkWithFindings() = shootAll(
        "en", tag = "-findings",
        case = "corpus/cases/05-ar-minimal.json",
        jobText = "Backend engineer, Kotlin, PostgreSQL, Kubernetes, Terraform, observability and on-call rotation.",
    )

    /**
     * The show-all branch: more findings than the three the panel shows, so the frame has to have "Show all (n)" in it.
     * The case is chosen from the printed counts rather than guessed, and the choice is printed too. Stubbed like every
     * frame here: the page count.
     */
    @Test fun checkShowAll() {
        val counts = findingsPerCase(RuntimeEnvironment.getApplication())
        counts.forEach { println("harness: case ${it.first} findings=${it.second} completeness=${it.third}%") }
        val over = counts.filter { it.second > 3 }
        val pick = over.maxByOrNull { it.second } ?: counts.maxByOrNull { it.second }!!
        println("harness: show-all case ${pick.first} with ${pick.second} findings (${over.size} cases have more than three)")
        shootAll(
            "en", tag = "-showall",
            case = "corpus/cases/${pick.first}",
            jobText = "Backend engineer, Kotlin, PostgreSQL, Kubernetes, Terraform, observability and on-call rotation.",
        )
    }

    /**
     * The same findings in the Arabic interface. The fix sentence is Arabic text carrying Latin tokens - "Power BI",
     * "SQL", "CRM", a percentage - which is where a paragraph without direction isolation falls apart: the frame exists
     * to show that sentence in the direction it will actually be read in.
     */
    @Test fun checkFindingsArabic() {
        val counts = findingsPerCase(RuntimeEnvironment.getApplication())
        val over = counts.filter { it.second > 3 }
        val pick = over.maxByOrNull { it.second } ?: counts.maxByOrNull { it.second }!!
        println("harness: arabic findings case ${pick.first} with ${pick.second} findings")
        shootAll(
            "ar", tag = "-arfindings",
            case = "corpus/cases/${pick.first}",
            jobText = "\u0645\u0647\u0646\u062f\u0633 \u0628\u0627\u0643 \u0627\u0646\u062f\u060c Kotlin\u060c PostgreSQL\u060c Kubernetes\u060c Terraform\u060c \u0645\u0631\u0627\u0642\u0628\u0629 \u0627\u0644\u0623\u0646\u0638\u0645\u0629 \u0648\u0627\u0644\u0645\u0646\u0627\u0648\u0628\u0627\u062a.",
        )
    }

    /** The largest system font scale, where Arabic labels wrap and the layouts have to hold. */
    @Test fun everyScreenAtLargestFont() = shootAll("ar", tag = "-fs2", fontScale = 2.0f)
}
