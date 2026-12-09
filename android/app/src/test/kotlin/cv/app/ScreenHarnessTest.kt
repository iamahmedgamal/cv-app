package cv.app

import android.graphics.Bitmap
import android.graphics.Canvas
import androidx.activity.ComponentActivity
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.runtime.Composable
import androidx.compose.material3.MaterialTheme
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.semantics.getOrNull
import androidx.compose.ui.test.hasTestTag
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.performTextInput
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.test.hasScrollToNodeAction
import androidx.compose.ui.test.performScrollToNode
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import androidx.compose.ui.unit.Density
import androidx.compose.ui.unit.dp
import cv.core.Account
import cv.core.AccountController
import cv.core.AccountState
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

    /**
     * Every frame carries the build it was shot from, drawn into the image. A frame that cannot be tied to a build is
     * not evidence: a shot taken at 03:25 showed a defect the source does not produce, and nothing on the image said
     * which classes it came from.
     */
    /** A controller that only reports a state: the screen is what is being proven, not the provider. */
    private class ShownAccount(private val shown: AccountState) : AccountController {
        override fun state() = shown
        override fun signIn() {}
        override fun signOut() {}
    }

    private companion object {
        /** One `git rev-parse` per run, not per frame: the answer cannot change while this JVM runs. */
        val HEAD: String by lazy {
            ProcessBuilder("git", "rev-parse", "--short", "HEAD")
                .redirectErrorStream(true).start().inputStream.bufferedReader().use { it.readText() }.trim()
        }

        /**
         * Whether the tree the frames are drawn from actually matches the commit the stamp names, read from git rather
         * than from the flag passed in. `buildDirty=0` over a tree with uncommitted changes is a claim nobody made, and
         * it was accepted for a whole run on 2026-12-06: the property was trusted, so the stamp understated the tree.
         */
        val TREE_DIRTY: Boolean by lazy {
            val out = ProcessBuilder("git", "status", "--porcelain", "--untracked-files=all")
                .redirectErrorStream(true).start().inputStream.bufferedReader().use { it.readText() }.trim()
            out.isNotEmpty()
        }
    }

    private fun stamped(bmp: Bitmap, label: String): Bitmap {
        val dirty = System.getProperty("buildDirty")
        val build = System.getProperty("buildStamp")
        // Absence is not a pass. A frame reading build=UNSTAMPED is the empty-directory failure one layer up: it looks
        // like evidence and names nothing, and a guard that permits absence is not a guard.
        if (build.isNullOrBlank()) {
            throw IllegalStateException("refusing to write an unstamped frame: a frame that does not name the build it came from is not evidence")
        }
        if (dirty == null) {
            throw IllegalStateException("buildStamp without buildDirty: a stamp is only provenance if the tree it was shot from is known clean")
        }
        // A truthful dirty flag still cannot tie uncommitted bytes to a clean commit.
        if (TREE_DIRTY || dirty != "0") {
            throw IllegalStateException("refusing to stamp any dirty tree: git must be clean and buildDirty must be 0")
        }
        // "Stamped" and "stamped by this build" are different claims. The stamp is compared against the tree the test is
        // running in, so a stamp copied from elsewhere - or a build directory left over from an earlier commit - fails
        // instead of annotating a frame with a commit that did not draw it.
        val head = HEAD
        if (head.isEmpty() || build != "build=$head") {
            throw IllegalStateException("the stamp names \"$build\" but this tree is at \"build=$head\": a frame must name the commit that drew it")
        }
        val paint = android.graphics.Paint().apply {
            isAntiAlias = true
            color = android.graphics.Color.rgb(160, 0, 0)
            textSize = 24f
            typeface = android.graphics.Typeface.MONOSPACE
        }
        val text = "$build | $label"
        val canvas = Canvas(bmp)
        canvas.drawRect(0f, 0f, paint.measureText(text) + 16f, 34f,
            android.graphics.Paint().apply { color = android.graphics.Color.argb(235, 255, 255, 255) })
        canvas.drawText(text, 8f, 26f, paint)
        return bmp
    }

    /**
     * Stamp first, then write through a temp name and rename. A refused shot must leave NO file, not a 0-byte one: a
     * 0-byte png is a file that reads as an artifact to anything globbing the directory, which is the same failure as
     * an empty frame one layer down. Writing to the target first truncated it before the guard could refuse.
     */
    private fun writeFrame(target: File, bmp: Bitmap, label: String) {
        val stampedBitmap = stamped(bmp, label) // throws before anything on disk is touched
        val tmp = File(target.parentFile, target.name + ".tmp")
        tmp.outputStream().use { stampedBitmap.compress(Bitmap.CompressFormat.PNG, 100, it) }
        if (!tmp.renameTo(target)) {
            target.delete()
            if (!tmp.renameTo(target)) throw IllegalStateException("could not write the frame to $target")
        }
    }

    private fun shootAll(
        lang: String,
        tag: String = "",
        fontScale: Float = 1.0f,
        pages: Int = 2,
        level: Int = 1,
        case: String = "corpus/cases/01-ar-experienced.json",
        jobText: String = "",
        doc: cv.core.CvDocument? = null,
        only: Set<String> = emptySet(),
        capturePlaces: Boolean = false,
        theme: String = "light",
        fitDetail: Boolean = false,
        accountState: AccountState = AccountState.SignedOut,
        withConflictVersion: Boolean = false,
        confirmDeleteFrame: Boolean = false,
        scrollToKey: String? = null,
        openTabKey: String? = null,
    ) {
        val app = RuntimeEnvironment.getApplication()
        Settings.of(app).uiLang = lang
        val corpus = File(System.getProperty("contractsDir") ?: "../../contracts", case)
        val seeded = doc ?: Codec.parseDocument(corpus.readText())
        val store = FileCvStore(File(app.filesDir, "cv"))
        store.save(seeded, seeded.cvs.first().id)
        if (withConflictVersion) {
            // A conflict copy the way sync leaves one: the same CV, kept with a reason. Seeded rather than merged here
            // because this harness does not run a sync; the merge that produces it is proven in StoreSyncTest.
            val cvOnScreen = seeded.cvs.first()
            store.replaceVersions(
                store.allVersions() +
                    cv.core.CvVersion(-1L, cvOnScreen.id, System.currentTimeMillis(), cvOnScreen, "conflict"),
            )
        }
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
            // Check mode, framed the way the app frames it: CheckPanel lives inside CvEditor's Page, and a frame shot
            // outside Page leaves the area below the panel unpainted, so the window shows through and the frame stops
            // being a picture of the app. That is exactly why check was the one chrome frame the theme did not change.
            "check" to {
                val doc = vm.doc.value
                val cv = doc.cvs.firstOrNull { it.id == cvId }
                val localeName = cv?.let { c -> vm.strings.locales.firstOrNull { it.code == c.locale }?.name }
                val title = cv?.let { c -> cvDisplayTitle(c.name, localeName, doc.profile.personal.headline?.get(c.locale)) } ?: ""
                Page(title, {}) { pad -> Column(Modifier.padding(pad)) { CheckPanel(vm, cvId) } }
            },
            // The panel alone, for component-level assertions. It paints the theme background itself: an isolation that
            // leaves the window showing through claims a colour no composable set. Excluded from the default run by
            // its `-isolated` suffix and shot by name.
            "check-panel-isolated" to {
                Box(Modifier.fillMaxSize().background(MaterialTheme.colorScheme.background)) { CheckPanel(vm, cvId) }
            },
            // The fit panel on its own. In the editor frame it sits below the fold, and it is the app's promise.
            "fit" to { Box(Modifier.fillMaxSize().padding(12.dp)) { FitPanel(vm, cvId) } },
        )

        // The default run is the app's own screens; an entry that composes differently from the app carries `-isolated`
        // in its name and is only shot when it is asked for by name. Every entry renders the screen the way the app
        // renders it, or says in its own name that it does not.
        val shoot = if (only.isEmpty()) screens.filterNot { it.first.endsWith("-isolated") } else screens.filter { it.first in only }

        var current by mutableStateOf<@Composable () -> Unit>({})
        rule.setContent {
            val d = LocalDensity.current
            CompositionLocalProvider(LocalDensity provides Density(d.density, fontScale)) {
                AppTheme(vm, fonts, lang, theme) {
                    Box(Modifier.fillMaxSize()) { current() }
                }
            }
        }
        val outDir = File("build/harness/$lang$tag").apply { mkdirs() }
        for ((name, screen) in shoot) {
            current = screen
            rule.waitForIdle()
            // The app bar prints the save state, and this harness writes to the store while setting a case up, so a
            // frame taken mid-write says "Saving…": a state that lasts milliseconds on a phone and reads as a lie in
            // a still. Wait for the badge to leave SAVING before anything is drawn.
            runCatching { rule.waitUntil(10_000) { vm.saveState.value != SaveState.SAVING } }
            // A control below the fold cannot be in a frame unless the frame scrolls to it, and scrolling by the label
            // the app itself prints keeps the shot tied to what a person would look for.
            if (openTabKey != null) {
                val tabLabel = vm.t(openTabKey)
                val tabs = rule.onAllNodes(hasText(tabLabel))
                if (tabs.fetchSemanticsNodes().isEmpty()) {
                    throw AssertionError("no \"$tabLabel\" tab on the ${name} screen: the frame would not show what it is named for")
                }
                tabs[0].performClick()
                rule.waitForIdle()
            }
            if (scrollToKey != null) {
                val label = vm.t(scrollToKey)
                // The design tab is a lazy list: the row is not composed until the list is scrolled to it, so the
                // scroll has to happen through the scrollable node rather than by finding the text first.
                val scrollables = rule.onAllNodes(hasScrollToNodeAction())
                val count = scrollables.fetchSemanticsNodes().size
                var reached = false
                for (i in 0 until count) {
                    if (runCatching { scrollables[i].performScrollToNode(hasText(label)) }.isSuccess) { reached = true; break }
                }
                if (!reached) {
                    throw AssertionError("could not scroll to \"$label\" on the ${name} screen: the frame would not show the control it is named for")
                }
                rule.waitForIdle()
            }
            // Check mode runs its checks on Dispatchers.Default behind a 500ms delay, and waitForIdle does not see that
            // work. This waits for the panel's own content instead of for a stopwatch: a fixed sleep is how the frame
            // came out as a screenshot of the waiting state, looking like a design that had not been drawn yet. If the
            // checks never land the test fails here, which is the answer worth having.
            // The fit card's level bar lives inside the collapsed details, so a frame of it needs the details opened.
            if (name == "fit" && fitDetail) {
                val label = vm.strings.find(lang, "ui.fit.detail") ?: ""
                rule.onNode(hasText(label)).performClick()
                rule.waitForIdle()
            }
            if (name.startsWith("check")) {
                try {
                    rule.waitUntil(30_000) {
                        rule.onAllNodes(hasTestTag("check.percent")).fetchSemanticsNodes().isNotEmpty()
                    }
                } catch (e: Throwable) {
                    // Capture the state the panel is actually in, then fail: the frame is the evidence.
                    val view = rule.activity.window.decorView
                    val bmp = Bitmap.createBitmap(view.width, view.height, Bitmap.Config.ARGB_8888)
                    view.draw(Canvas(bmp))
                    writeFrame(File("build/harness/$lang$tag").apply { mkdirs() }.resolve("check-nochecks.png"), bmp, "$lang$tag/check-nochecks.png")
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
            // The save badge is live state and composition effects start writes, so a wait at the top of the loop can
            // pass before the write this frame would catch has begun. Settle it immediately before the draw and require
            // the settled state twice: the English frame kept its "Saving…" badge through a single clean read.
            run {
                // The save is debounced 400 ms on the main dispatcher, so the write cannot even start until the test
                // clock moves: a real sleep leaves the badge on "Saving…" for the whole run, and the frame then prints
                // a state a phone holds for 400 ms at most. Advance the clock past the debounce, then give the IO
                // write a moment to land.
                val deadline = System.currentTimeMillis() + 10_000
                while (System.currentTimeMillis() < deadline) {
                    org.robolectric.shadows.ShadowLooper.idleMainLooper(450, java.util.concurrent.TimeUnit.MILLISECONDS)
                    rule.waitForIdle()
                    if (vm.saveState.value != SaveState.SAVING) return@run
                    Thread.sleep(20)
                }
            }
            val view = rule.activity.window.decorView
            val bmp = Bitmap.createBitmap(view.width, view.height, Bitmap.Config.ARGB_8888)
            view.draw(Canvas(bmp))
            val f = File(outDir, "$name.png")
            writeFrame(f, bmp, "$lang$tag/$name.png")
            println("harness: ${f.absolutePath} ${bmp.width}x${bmp.height} ${f.length()} bytes")
            assertTrue(f.length() > 1000, "png written for $name")
            if (name == "check" && tag == "-showall") {
                // The control this frame is about has to be on screen in the frame that claims to show it.
                val showAll = rule.onNode(hasTestTag("check.showAll"))
                showAll.performScrollTo()
                rule.waitForIdle()
                showAll.assertIsDisplayed()
                val v4 = rule.activity.window.decorView
                val b4 = Bitmap.createBitmap(v4.width, v4.height, Bitmap.Config.ARGB_8888)
                v4.draw(Canvas(b4))
                val f4 = File(outDir, "check-showall.png")
                writeFrame(f4, b4, "$lang$tag/check-showall.png")
                println("harness: ${f4.absolutePath} (Show all on screen)")
            }
            // A frame that does not contain the control is no evidence about the control. The earlier attempt at this
            // frame swiped eight times and captured whatever was on screen, and the file came out byte-identical to the
            // frame above: a second capture that cannot show the change proves nothing. This one opens the card's places
            // and asserts the frame actually changed before writing it.
            if (name == "check" && capturePlaces) {
                fun shot(): ByteArray {
                    val v = rule.activity.window.decorView
                    val b = Bitmap.createBitmap(v.width, v.height, Bitmap.Config.ARGB_8888)
                    v.draw(Canvas(b))
                    stamped(b, "$lang$tag/check-places.png")
                    val bos = java.io.ByteArrayOutputStream()
                    b.compress(Bitmap.CompressFormat.PNG, 100, bos)
                    return bos.toByteArray()
                }
                var baseline = f.readBytes()
                var places = rule.onAllNodes(hasTestTag("check.places"))
                // The card that carries places can sit below the first three: until the list is expanded the panel shows
                // three cards and a "Show all" control, so a places control that is in the list can still be off screen.
                // The frame expands the list first and compares against that frame, so the change asserted below is the
                // card opening and not the list growing.
                if (places.fetchSemanticsNodes().isEmpty()) {
                    val expand = rule.onAllNodes(hasTestTag("check.showAll"))
                    if (expand.fetchSemanticsNodes().isNotEmpty()) {
                        expand[0].performScrollTo()
                        expand[0].performClick()
                        rule.waitForIdle()
                        baseline = shot()
                        places = rule.onAllNodes(hasTestTag("check.places"))
                    }
                }
                // Required, not optional: a run that asks for the places frame and cannot find the control has produced
                // no evidence, and writing nothing would look the same as a frame nobody opened.
                assertTrue(
                    places.fetchSemanticsNodes().isNotEmpty(),
                    "the check frame has no check.places control, so there is no places frame to write",
                )
                places[0].performScrollTo()
                places[0].performClick()
                rule.waitForIdle()
                val opened = shot()
                val rows = rule.onAllNodes(hasTestTag("check.place.row"), useUnmergedTree = true).fetchSemanticsNodes().map { n ->
                    n.config.getOrNull(androidx.compose.ui.semantics.SemanticsProperties.Text)?.joinToString(" ") { it.text } ?: ""
                }
                rows.forEach { println("harness: place row: [$it]") }
                assertTrue(rows.isNotEmpty(), "the places card opened with no place rows")
                if (lang == "en" && tag == "-enplaces-del") {
                    assertTrue(rows.any { it.contains("job 2") }, "no row names the second entry, so the e1/e3 numbering is untested: $rows")
                    assertTrue(rows.none { it.contains("job 3") }, "a row names a third job on a document with two entries left: $rows")
                }
                val f3 = File(outDir, "check-places.png")
                f3.outputStream().use { it.write(opened) }
                assertTrue(f3.length() > 1000, "the places frame is empty: a failed run left a file that reads as a frame")
                assertTrue(
                    !opened.contentEquals(baseline),
                    "opening the places produced the same frame: the card did not open",
                )
                println("harness: ${f3.absolutePath} (places open)")
            }
        }
        // The preview is never an entry in the screens list: eleven frame sets shoot that whole list and a sixteenth
        // entry would change every one of them. It is captured only when a test names it.
        if ("preview" in only) {
                current = { Box(Modifier.fillMaxSize().padding(12.dp)) { CvPreview(vm.resolved(cvId)) } }
                rule.waitForIdle()
                val vp = rule.activity.window.decorView
                val bp = Bitmap.createBitmap(vp.width, vp.height, Bitmap.Config.ARGB_8888)
                vp.draw(Canvas(bp))
                val fp = File(outDir, "preview.png")
                writeFrame(fp, bp, "$lang$tag/preview.png")
                println("harness: ${fp.absolutePath} ${bp.width}x${bp.height} ${fp.length()} bytes")
                assertTrue(fp.length() > 1000, "the preview frame is empty: a failed run left a file that reads as a frame")
            }
        // The account screen is not in the screens list either: it has no provider yet, so the app cannot reach it, and
        // it is shot with a fake controller so its states are proven before the client exists.
        if ("account" in only) {
                current = { AccountScreen(vm, ShownAccount(accountState), {}) }
                rule.waitForIdle()
                val va = rule.activity.window.decorView
                val ba = Bitmap.createBitmap(va.width, va.height, Bitmap.Config.ARGB_8888)
                va.draw(Canvas(ba))
                val fa = File(outDir, "account.png")
                writeFrame(fa, ba, "$lang$tag/account.png")
                println("harness: ${fa.absolutePath} ${ba.width}x${ba.height} ${fa.length()} bytes")
                assertTrue(fa.length() > 1000, "the account frame is empty: a failed run left a file that reads as a frame")
                if (confirmDeleteFrame) {
                    // The confirm dialog is the last thing between a tap and a real account being wiped, and it lives in
                    // its own window: the activity's decorView does not contain it, so it is captured from the dialog
                    // node itself. Without this frame the one irreversible screen in the app has no picture at all.
                    rule.onNode(hasText(vm.t("ui.account.delete"))).performClick()
                    rule.waitForIdle()
                    // captureToImage cannot be used here: it forces a redraw through the hardware pipeline, which
                    // Robolectric never completes, and the wait times out. The dialog is its own window, so its
                    // decorView is drawn directly instead - the same draw the activity frame uses, one window over.
                    val dlgWin = org.robolectric.shadows.ShadowDialog.getLatestDialog()?.window
                        ?: throw IllegalStateException("the delete dialog never opened: a frame here would be a picture of the screen behind it")
                    val dv = dlgWin.decorView
                    if (dv.width == 0 || dv.height == 0) {
                        dv.measure(
                            android.view.View.MeasureSpec.makeMeasureSpec(va.width, android.view.View.MeasureSpec.EXACTLY),
                            android.view.View.MeasureSpec.makeMeasureSpec(va.height, android.view.View.MeasureSpec.EXACTLY),
                        )
                        dv.layout(0, 0, dv.measuredWidth, dv.measuredHeight)
                    }
                    val img = Bitmap.createBitmap(dv.width.coerceAtLeast(1), dv.height.coerceAtLeast(1), Bitmap.Config.ARGB_8888)
                    dv.draw(Canvas(img))
                    val fd = File(outDir, "account-delete.png")
                    writeFrame(fd, img, "$lang$tag/account-delete.png")
                    println("harness: ${fd.absolutePath} ${img.width}x${img.height} ${fd.length()} bytes")
                    assertTrue(fd.length() > 1000, "the delete-confirm frame is empty: the dialog was not captured")
                }
            }
        // The artifact assertion. A test that can pass while producing nothing turns "not run" into "green", and nobody
        // looks again: it is checked here, after every write, outside the loop that decides what gets written.
        val expected = shoot.map { it.first } + listOfNotNull(
            if ("preview" in only) "preview" else null,
            if ("account" in only) "account" else null,
            if (confirmDeleteFrame) "account-delete" else null,
            if (capturePlaces) "check-places" else null,
            if (tag == "-showall") "check-showall" else null,
        )
        assertTrue(expected.isNotEmpty(), "this run expected no frames at all: only=$only tag=$tag")
        for (n in expected) {
            val f = File(outDir, "$n.png")
            assertTrue(
                f.isFile && f.length() > 1000,
                "expected frame ${f.absolutePath} is missing or empty (${if (f.isFile) f.length() else -1} bytes)",
            )
        }
    }

    /**
     * How many findings each corpus case produces, printed for every case and then used to choose the one that can
     * actually show the show-all branch. Findings come from the real engine (one Assist, the same data the app loads);
     * only the page count is the stub's.
     */
    private fun findingsPerCase(app: android.app.Application, onlyLocale: String? = null): List<Triple<String, Int, Int>> {
        val assist = cv.core.assist.Assist(cv.core.assist.AssistData { n ->
            app.assets.open("assist/$n").bufferedReader(Charsets.UTF_8).use { it.readText() }
        })
        val dir = File(System.getProperty("contractsDir") ?: "../../contracts", "corpus/cases")
        return dir.listFiles().orEmpty().filter { it.name.endsWith(".json") }
            .filter { onlyLocale == null || Codec.parseDocument(it.readText()).cvs.firstOrNull()?.locale == onlyLocale }
            .sortedBy { it.name }.map { f ->
            val doc = Codec.parseDocument(f.readText())
            val json = cv.core.Codec.json.encodeToJsonElement(cv.core.CvDocument.serializer(), doc)
                as kotlinx.serialization.json.JsonObject
            val r = runCatching { assist.runChecks(json, doc.cvs.first().id, 2, null) }
            Triple(f.name, r.getOrNull()?.findings?.size ?: -1, r.getOrNull()?.completeness?.percent ?: -1)
        }
    }

    /**
     * The Show all fixture, from this module's own test resources: a CV with several different problems in it, so the
     * panel has more than three cards to show. It is not a corpus case on purpose - the corpus is a parity contract with
     * its own expected output, and this is a harness fixture whose only job is to make one branch of the panel exist.
     */
    private fun showAllFixture(): cv.core.CvDocument {
        val url = javaClass.classLoader!!.getResource("harness/showall-multi-problem.json")
            ?: error("harness/showall-multi-problem.json is missing from the test resources")
        return Codec.parseDocument(url.readText())
    }

    /**
     * The distinct problems a document's findings make, keyed the way the panel keys them: the rendered sentence, plus
     * the section it sits in. The section half only ever splits a problem further, so the sentences alone are a lower
     * bound: four sentences here are four cards there, whatever the sections turn out to be.
     */
    /** The same sentences with the number of places each was found in, so a frame can assert it has places to open. */
    private fun problemCounts(app: android.app.Application, doc: cv.core.CvDocument, lang: String): List<Pair<String, Int>> {
        val assist = cv.core.assist.Assist(cv.core.assist.AssistData { n ->
            app.assets.open("assist/$n").bufferedReader(Charsets.UTF_8).use { it.readText() }
        })
        val json = cv.core.Codec.json.encodeToJsonElement(cv.core.CvDocument.serializer(), doc)
            as kotlinx.serialization.json.JsonObject
        val strings = UiStrings(app)
        val findings = runCatching { assist.runChecks(json, doc.cvs.first().id, 2, null) }.getOrNull()?.findings.orEmpty()
        return findings.map { f ->
            val ps = f.params.orEmpty().map { (k, v) -> k to v }.toTypedArray()
            strings.get(lang, f.messageKey, *ps)
        }.groupingBy { it }.eachCount().toList().sortedByDescending { it.second }
    }

    private fun distinctProblems(app: android.app.Application, doc: cv.core.CvDocument, lang: String): List<String> {
        val assist = cv.core.assist.Assist(cv.core.assist.AssistData { n ->
            app.assets.open("assist/$n").bufferedReader(Charsets.UTF_8).use { it.readText() }
        })
        val json = cv.core.Codec.json.encodeToJsonElement(cv.core.CvDocument.serializer(), doc)
            as kotlinx.serialization.json.JsonObject
        val strings = UiStrings(app)
        val findings = runCatching { assist.runChecks(json, doc.cvs.first().id, 2, null) }.getOrNull()?.findings.orEmpty()
        return findings.map { f ->
            val ps = f.params.orEmpty().map { (k, v) -> k to v }.toTypedArray()
            strings.get(lang, f.messageKey, *ps)
        }.distinct()
    }

    /**
     * The versions screen with a copy kept from a conflict. The card has to say where that copy came from: a version
     * nobody can explain is the same as losing it, which is the whole reason it is kept.
     */
    @Test fun versionsKeptFromAConflictEnglish() =
        shootAll("en", tag = "-conflict", only = setOf("versions"), withConflictVersion = true)

    @Test fun versionsKeptFromAConflictArabic() =
        shootAll("ar", tag = "-conflict", only = setOf("versions"), withConflictVersion = true)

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
     * The show-all branch: more than three *problems*, because that is the number the panel counts. It shows three cards
     * and then "Show all (n)", and the control only exists when the cards number more than three.
     *
     * It is also the English frame that opens a problem's places, so the fixture carries one problem twice: two one-word
     * bullets in the same entry, "Managed" and "Owned", both of which the checks call "Very short. Say what you did and
     * the result." The places control exists only for a problem found in more than one place, so a fixture with one place
     * per problem would render no control and the capture would be refused - which is what happened before the second
     * bullet was added. The repeat is asserted below, not assumed.
     *
     * A corpus case cannot supply this frame. The panel's problem is the rendered sentence plus the section it sits in,
     * and the corpus tops out at three of those: 06-ar-multi-page's eighteen findings are one repeated word in one
     * section, which is one problem. So the fixture is the harness's own, built to carry several different problems at
     * once, and the count is asserted before the frame is taken rather than discovered in the failure.
     *
     * What this frame proves is that the branch exists and that the control is on screen when the frame is written. It
     * proves nothing about how good the control is: the document behind it was written to trip six checks at once and no
     * real CV looks like it. And the six problems are predicted from the check code, not observed - the assertion below
     * is what turns the prediction into a fact, and it fails with the sentences if it is wrong.
     */
    @Test fun checkShowAll() {
        val app = RuntimeEnvironment.getApplication()
        val doc = showAllFixture()
        val problems = distinctProblems(app, doc, "en")
        problems.forEach { println("harness: show-all problem: $it") }
        assertTrue(
            problems.size > 3,
            "the show-all fixture yields ${problems.size} distinct problem(s) and the control needs four: $problems",
        )
        val counts = problemCounts(app, doc, "en")
        counts.filter { it.second > 1 }.forEach { println("harness: show-all repeated: ${it.second}x ${it.first}") }
        assertTrue(
            counts.any { it.second > 1 },
            "no problem in the show-all fixture is found in more than one place, so the places control has nothing to open: $counts",
        )
        shootAll(
            "en", tag = "-showall", doc = doc,
            jobText = "Backend engineer, Kotlin, PostgreSQL, Kubernetes, Terraform, observability and on-call rotation.",
            capturePlaces = true,
        )
    }

    /**
     * The same findings in the Arabic interface. The fix sentence is Arabic text carrying Latin tokens - "Power BI",
     * "SQL", "CRM", a percentage - which is where a paragraph without direction isolation falls apart: the frame exists
     * to show that sentence in the direction it will actually be read in.
     */
    @Test fun checkFindingsArabic() {
        // Arabic frame, Arabic content. The places this frame exists to show are the CV's own words, so the case has to
        // be an Arabic one: picking the highest-finding case from the whole corpus let an English case win, which made an
        // Arabic-labelled frame quote English words.
        val counts = findingsPerCase(RuntimeEnvironment.getApplication(), onlyLocale = "ar")
        check(counts.isNotEmpty()) { "no Arabic corpus case was found to shoot the Arabic findings frame from" }
        val over = counts.filter { it.second > 3 }
        val pick = over.maxByOrNull { it.second } ?: counts.maxByOrNull { it.second }!!
        println("harness: arabic findings case ${pick.first} with ${pick.second} findings")
        shootAll(
            "ar", tag = "-arfindings",
            case = "corpus/cases/${pick.first}",
            jobText = "\u0645\u0647\u0646\u062f\u0633 \u0628\u0627\u0643 \u0627\u0646\u062f\u060c Kotlin\u060c PostgreSQL\u060c Kubernetes\u060c Terraform\u060c \u0645\u0631\u0627\u0642\u0628\u0629 \u0627\u0644\u0623\u0646\u0638\u0645\u0629 \u0648\u0627\u0644\u0645\u0646\u0627\u0648\u0628\u0627\u062a.",
        )
    }

    /**
     * The Arabic places frame that 09 owes. `check-places.png` is written only for a run that asks for it, and the only
     * one that did was the English show-all run, so the Arabic frame the delivery list requires did not exist at all:
     * `checkFindingsArabic` never opens the card. This run does, on the Arabic case with the most findings, so the places
     * it quotes are the CV's own Arabic words.
     */
    @Test fun checkPlacesArabic() {
        val counts = findingsPerCase(RuntimeEnvironment.getApplication(), onlyLocale = "ar")
        check(counts.isNotEmpty()) { "no Arabic corpus case was found to shoot the Arabic places frame from" }
        val pick = counts.maxByOrNull { it.second }!!
        println("harness: arabic places case ${pick.first} with ${pick.second} findings")
        shootAll(
            "ar", tag = "-arplaces",
            case = "corpus/cases/${pick.first}",
            jobText = "\u0645\u0647\u0646\u062f\u0633 \u0628\u0627\u0643 \u0627\u0646\u062f\u060c Kotlin\u060c PostgreSQL\u060c Kubernetes\u060c Terraform\u060c \u0645\u0631\u0627\u0642\u0628\u0629 \u0627\u0644\u0623\u0646\u0638\u0645\u0629 \u0648\u0627\u0644\u0645\u0646\u0627\u0648\u0628\u0627\u062a.",
            capturePlaces = true,
        )
    }

    /**
     * The editor at the smallest width together with the largest font scale. Either alone leaves a row room to breathe;
     * together they are where a label, its strike and its switch share about 230dp, and it is the combination nobody
     * shoots. The device is narrowed for this test only - the rest of the harness stays at 320dp.
     */
    /**
         * The places frames for 09, on a document with an entry deleted from the middle. Neither existing places fixture
     * can show that: the show-all document carries two experience entries and no deletion, and no corpus case deletes
     * one, so a places control that still lines up after something in the middle is gone had never been shot. The
     * fixture experience ids run e1, e3 because e2 was deleted, so the labels must follow the ids that remain and not
     * the positions they used to hold. One language per test: the compose rule allows one setContent per test.
     */
    private fun middleDeletionDoc(): cv.core.CvDocument {
        val url = javaClass.classLoader!!.getResource("harness/places-after-middle-deletion.json")
            ?: error("harness/places-after-middle-deletion.json is missing from the test resources")
        return Codec.parseDocument(url.readText())
    }

    @Config(sdk = [33], qualifiers = "w320dp-h2400dp-xhdpi")
    @Test fun checkPlacesAfterMiddleDeletionEnglish() = shootAll(
        "en", tag = "-enplaces-del", doc = middleDeletionDoc(),
        jobText = "Backend engineer, Kotlin, PostgreSQL, Kubernetes, Terraform, observability and on-call rotation.",
        capturePlaces = true,
    )

    @Config(sdk = [33], qualifiers = "w320dp-h2400dp-xhdpi")
    @Test fun checkPlacesAfterMiddleDeletionArabic() = shootAll(
        "ar", tag = "-arplaces-del", doc = middleDeletionDoc(),
        jobText = "\u0645\u0647\u0646\u062f\u0633 \u0628\u0627\u0643 \u0627\u0646\u062f\u060c Kotlin\u060c PostgreSQL\u060c Kubernetes\u060c Terraform\u060c \u0645\u0631\u0627\u0642\u0628\u0629 \u0627\u0644\u0623\u0646\u0638\u0645\u0629 \u0648\u0627\u0644\u0645\u0646\u0627\u0648\u0628\u0627\u062a.",
        capturePlaces = true,
    )

    /**
     * 05's frames: the findings panel at 320dp in both languages on the case with the most findings, and the
     * single-finding and two-finding cases at displaySmall, where the count line has the least room and the Arabic
     * singular may wrap. The count each frame was shot from is printed, so the frame and the number travel together.
     */
    @Test fun checkFindingsAt320Arabic() {
        val counts = findingsPerCase(RuntimeEnvironment.getApplication(), onlyLocale = "ar")
        val pick = counts.maxByOrNull { it.second } ?: error("no Arabic case")
        println("harness: 320dp ar findings case ${pick.first} with ${pick.second} findings")
        shootAll("ar", tag = "-arfindings320", case = "corpus/cases/${pick.first}", only = setOf("check"))
    }

    @Test fun checkFindingsAt320English() {
        val counts = findingsPerCase(RuntimeEnvironment.getApplication(), onlyLocale = "en")
        val pick = counts.maxByOrNull { it.second } ?: error("no English case")
        println("harness: 320dp en findings case ${pick.first} with ${pick.second} findings")
        shootAll("en", tag = "-enfindings320", case = "corpus/cases/${pick.first}", only = setOf("check"))
    }

    @Config(sdk = [33], qualifiers = "w320dp-h426dp-xhdpi")
    @Test fun checkOneFindingAtDisplaySmall() {
        val counts = findingsPerCase(RuntimeEnvironment.getApplication())
        val pick = counts.firstOrNull { it.second == 1 } ?: error("no case with exactly one finding: $counts")
        println("harness: displaySmall one-finding case ${pick.first} with ${pick.second} findings")
        shootAll("ar", tag = "-arfindings1", case = "corpus/cases/${pick.first}", only = setOf("check"))
    }


    /**
     * 05s two-finding frame. No corpus case has exactly two findings (the counts are 0, 1 or 18), so this document is
     * the minimal case plus a first-person summary: the empty experience section and the first-person sentence are the
     * two problems, and displaySmall is where the count line has the least room.
     */
    private fun twoFindingsDoc(): cv.core.CvDocument {
        val url = javaClass.classLoader!!.getResource("harness/two-findings.json")
            ?: error("harness/two-findings.json is missing from the test resources")
        return Codec.parseDocument(url.readText())
    }

    /** The findings count for a document the harness owns, so the frame's count line is asserted, not assumed. */
    private fun findingsFor(doc: cv.core.CvDocument): Int {
        val app = RuntimeEnvironment.getApplication()
        val assist = cv.core.assist.Assist(cv.core.assist.AssistData { n ->
            app.assets.open("assist/$n").bufferedReader(Charsets.UTF_8).use { it.readText() }
        })
        val json = cv.core.Codec.json.encodeToJsonElement(cv.core.CvDocument.serializer(), doc)
            as kotlinx.serialization.json.JsonObject
        return assist.runChecks(json, doc.cvs.first().id, 2, null).findings.size
    }

    @Config(sdk = [33], qualifiers = "w320dp-h426dp-xhdpi")
    @Test fun checkTwoFindingsAtDisplaySmall() {
        val doc = twoFindingsDoc()
        val n = findingsFor(doc)
        check(n == 2) { "the two-finding fixture produced $n findings, not 2: the frame would show a count it does not have" }
        println("harness: displaySmall two-finding fixture with $n findings")
        shootAll("ar", tag = "-arfindings2", doc = doc, only = setOf("check"))
    }


    /**
     * The Compose preview at two widths in both themes. This is the preview composable, not the block's render: the
     * block's PDF page needs the arm64 library and stays a device item, so no frame here is a page render and none of
     * them should be read as one. Every other frame this project has produced is light-only, which is why dark is shot
     * for real here rather than assumed.
     */
    @Config(sdk = [33], qualifiers = "w360dp-h1400dp-xhdpi")
    /**
     * The Codex design pass, five surfaces as they stand at w360 light. One frame per point, each with the setup that
     * makes the point visible: home with three CVs so the row title has something to distinguish, the fit card on a
     * document that does not fit so the level bar is partway, the editor at the largest text scale, the editor bar with
     * a page count, and the check screen. None of these is a before/after: they are the current build, so a frame that
     * contradicts the source check is the frame winning.
     */
    private fun homeThreeCvs(): cv.core.CvDocument {
        val url = javaClass.classLoader!!.getResource("harness/home-three-cvs.json")
            ?: error("harness/home-three-cvs.json is missing from the test resources")
        return Codec.parseDocument(url.readText())
    }

    @Config(sdk = [33], qualifiers = "w360dp-h1400dp-xhdpi")
    @Test fun designPassHome() = shootAll("ar", tag = "-dp-home", only = setOf("home"), doc = homeThreeCvs())

    @Config(sdk = [33], qualifiers = "w360dp-h1400dp-xhdpi")
    @Test fun designPassFit() = shootAll("ar", tag = "-dp-fit", pages = 2, level = 3, only = setOf("fit"))

    @Config(sdk = [33], qualifiers = "w360dp-h1400dp-xhdpi")
    @Test fun designPassEditorAtLargestFont() = shootAll("ar", tag = "-dp-editor-fs2", fontScale = 2.0f, only = setOf("editor"))

    @Config(sdk = [33], qualifiers = "w360dp-h1400dp-xhdpi")
    @Test fun designPassEditorBar() = shootAll("ar", tag = "-dp-bar", pages = 3, only = setOf("editor"))

    @Config(sdk = [33], qualifiers = "w360dp-h1400dp-xhdpi")
    @Test fun designPassHomeAtLargestFont() = shootAll("ar", tag = "-dp-home-fs2", fontScale = 2.0f, only = setOf("home"), doc = homeThreeCvs())

    @Config(sdk = [33], qualifiers = "w360dp-h1400dp-xhdpi")
    @Test fun designPassFitDetails() = shootAll("ar", tag = "-dp-fit-details", pages = 2, level = 3, only = setOf("fit"), fitDetail = true)

    /** The same card with the level at 1 of 3, so the level bar shows a part-filled state rather than all three. */
    @Config(sdk = [33], qualifiers = "w360dp-h1400dp-xhdpi")
    @Test fun designPassFitLevelOne() = shootAll("ar", tag = "-dp-fit-l1", pages = 2, level = 1, only = setOf("fit"), fitDetail = true)

    @Config(sdk = [33], qualifiers = "w360dp-h1400dp-xhdpi")
    @Test fun designPassCheck() = shootAll("ar", tag = "-dp-check", only = setOf("check"))

    @Test fun cvPreviewAt360Light() = shootAll("ar", tag = "-preview-w360-light", only = setOf("preview"), theme = "light")

    @Config(sdk = [33], qualifiers = "w360dp-h1400dp-xhdpi")
    @Test fun cvPreviewAt360Dark() = shootAll("ar", tag = "-preview-w360-dark", only = setOf("preview"), theme = "dark")

    @Config(sdk = [33], qualifiers = "w430dp-h1400dp-xhdpi")
    @Test fun cvPreviewAt430Light() = shootAll("ar", tag = "-preview-w430-light", only = setOf("preview"), theme = "light")

    @Config(sdk = [33], qualifiers = "w430dp-h1400dp-xhdpi")
    @Test fun cvPreviewAt430Dark() = shootAll("ar", tag = "-preview-w430-dark", only = setOf("preview"), theme = "dark")

    /**
     * The chrome in both themes at one width: the editor, the check panel, the settings list and the export screen. The
     * preview page is deliberately not here, because a CV page is paper and the theme must not change it; these four are
     * the surfaces a dark palette either carries or breaks.
     */
    @Config(sdk = [33], qualifiers = "w360dp-h1400dp-xhdpi")
    @Test fun chromeDark() = shootAll(
        "ar", tag = "-chrome-dark", only = setOf("editor", "check", "settings", "export"), theme = "dark",
    )

    @Config(sdk = [33], qualifiers = "w360dp-h1400dp-xhdpi")
    @Test fun chromeLight() = shootAll(
        "ar", tag = "-chrome-light", only = setOf("editor", "check", "settings", "export"), theme = "light",
    )

    @Config(sdk = [33], qualifiers = "w280dp-h1400dp-xhdpi")
    @Test fun editorAtSmallestWidthAndLargestFont() = shootAll("ar", tag = "-narrow-fs2", fontScale = 2.0f)

    /** The largest system font scale, where Arabic labels wrap and the layouts have to hold. */
    @Test fun everyScreenAtLargestFont() = shootAll("ar", tag = "-fs2", fontScale = 2.0f)

    /**
     * Every screen with an English CV as well as an English UI. `everyScreenEnglish` runs the Arabic corpus case, so its
     * ATS and export frames carry Arabic CV text; the English twin of the ATS pair has to show an English CV, or the
     * joined skill line it is a gate for reads in the wrong language.
     */
    @Test fun everyScreenWithAnEnglishCv() = shootAll("en", tag = "-en-cv", case = "corpus/cases/02-en-experienced.json")

    /**
     * The editor bar's page count at the only width where it can overflow. 240dp leaves the label 96dp after the back
     * icon and the two icon buttons (48dp each, and dp does not scale with the font), while "999 pages" needs 125-128dp
     * at fontScale 2.0 and "999 صفحة" needs 110-114dp. 240dp is narrower than any device this app ships to, so these
     * frames prove the ellipsis works, not that a user meets it: see delivery/OVERFLOW-FIXTURE-SPEC.md for the
     * arithmetic. Only the editor is shot, because the other screens were never laid out at 240dp.
     */
    @Config(sdk = [33], qualifiers = "w240dp-h1400dp-xhdpi")
    @Test fun editorPageCountEllipsisesAtTheNarrowestWidth() =
        shootAll("en", tag = "-pages999", fontScale = 2.0f, pages = 999, only = setOf("editor"))

    @Config(sdk = [33], qualifiers = "w240dp-h1400dp-xhdpi")
    @Test fun editorPageCountEllipsisesAtTheNarrowestWidthAr() =
        shootAll("ar", tag = "-pages999", fontScale = 2.0f, pages = 999, only = setOf("editor"))

    /** Same width and count at the normal font: the control, where the label fits and nothing is ellipsised. */
    @Config(sdk = [33], qualifiers = "w240dp-h1400dp-xhdpi")
    @Test fun editorPageCountAtTheNarrowestWidthNormalFont() =
        shootAll("en", tag = "-pages999-fs1", pages = 999, only = setOf("editor"))

    /** The real-width control at the app's own 320dp and the largest font: the label fits, so nothing is clipped. */
    @Test fun editorPageCountAtTheHarnessWidthLargestFont() =
        shootAll("en", tag = "-pages999-w320", fontScale = 2.0f, pages = 999, only = setOf("editor"))

    // The delete-confirm dialog, in both UI languages, on the signed-in account screen it is reached from.
    @Test fun accountDeleteConfirmArabic() = shootAll(
        "ar", tag = "-account-del", only = setOf("account"), confirmDeleteFrame = true,
        accountState = AccountState.SignedIn(Account("u1", "ahmed@example.com", "أحمد جمال")),
    )

    @Test fun accountDeleteConfirmEnglish() = shootAll(
        "en", tag = "-account-del", only = setOf("account"), confirmDeleteFrame = true,
        accountState = AccountState.SignedIn(Account("u1", "ahmed@example.com", "Ahmed Gamal")),
    )

    // The top of the page tab, where the CV's headline lives now that the bar carries only the document's name.
    @Test fun editorTopArabic() = shootAll("ar", tag = "-top", only = setOf("editor"))

    @Test fun editorTopEnglish() = shootAll("en", tag = "-top", only = setOf("editor"))

    // The text-size control, which is the one design control the two clients did not offer the same way.
    @Test fun fontSizeStopsArabic() = shootAll(
        "ar", tag = "-fontsize", only = setOf("editor"), openTabKey = "ui.mode.design", scrollToKey = "ui.cv.fontSize",
    )

    @Test fun fontSizeStopsEnglish() = shootAll(
        "en", tag = "-fontsize", only = setOf("editor"), openTabKey = "ui.mode.design", scrollToKey = "ui.cv.fontSize",
    )

    @Test fun accountScreenSignedOut() = shootAll("ar", tag = "-account", only = setOf("account"))

    @Test fun accountScreenSignedIn() = shootAll(
        "ar", tag = "-account-in", only = setOf("account"),
        accountState = AccountState.SignedIn(Account("u1", "ahmed@example.com", "أحمد جمال")),
    )
}
