package cv.core

import app.cv.pdf.PdfBundle
import app.cv.pdf.TypstBackend
import app.cv.pdf.TypstPdfEngine
import java.io.File
import kotlin.test.*
import kotlinx.serialization.json.*

/**
 * The engine's fit selection, executed. The real [TypstPdfEngine] runs over a scripted backend, so what is proved is the
 * Kotlin rule and the calls it makes, not a render: nothing is typeset, no native library is involved, and the page counts
 * are invented. The rule it is checked against is engine-pdf/web/engine.mjs `renderCore` + `chooseFit`, read line for line.
 */
private class Pages(private val counts: List<Int>) : TypstBackend {
    /** (level, foot) for every compile the engine asked for, in order. */
    val calls = mutableListOf<Pair<Int, Int>>()

    override fun render(template: String, data: String, level: Int, fonts: List<ByteArray>, foot: Int): Pair<ByteArray, Int> {
        calls += level to foot
        // The PDF is the level number, so a test can tell which level's bytes came back.
        return byteArrayOf(level.toByte()) to counts[level]
    }

    fun levels() = calls.map { it.first }
    fun footPasses() = calls.count { it.second == 1 }
}

class FitSelectionTest {
    private val dir = System.getProperty("contractsDir")
    private val templateText = File("../app/src/main/assets/pdf/template.typ").readText()
    private val pageMm = mapOf("A4" to (210.0 to 297.0), "Letter" to (215.9 to 279.4))

    private val resolved: ResolvedCv by lazy {
        val loc = Codec.parseLocales(File(dir, "locales.json").readText())
        val cat = Catalogs(File(dir, "i18n").listFiles { f -> f.extension == "json" && !f.name.startsWith("ui") }!!.associate { it.nameWithoutExtension to Codec.parseCatalog(it.readText()) })
        val el = Json.parseToJsonElement(File(dir, "corpus/cases/05-ar-minimal.json").readText())
        val docEl = el.jsonObject["doc"] ?: el
        val doc = Codec.json.decodeFromJsonElement(CvDocument.serializer(), docEl)
        Resolver.resolve(doc, doc.cvs[0].id, loc, cat)
    }

    /** A complete render block at [level], built from the template that actually renders. */
    private fun block(level: Int) = assertNotNull(
        RenderSnapshot.build(templateText, "clean-1", "normal", level, false, "ltr", 1.0, "#141414", PdfBundle.TEMPLATE_SHA_PREFIX, "A4", pageMm),
        "template.typ must parse, or no document ever gets a block",
    )

    private fun run(vararg counts: Int, target: Int = 1, fit: String = "auto", cv: ResolvedCv = resolved): Pair<Pages, PdfResult> {
        val p = Pages(counts.toList())
        val engine = TypstPdfEngine("tpl", emptyList(), p)
        return p to engine.renderPdf(cv, PdfOptions(fit, target))
    }

    /** The port's own point: engine.mjs renders natural and then all three levels, always, before it chooses. */
    @Test fun autoProbesEveryLevelEvenWhenNaturalFits() {
        val (p, r) = run(1, 1, 1, 1, target = 1)
        assertEquals(0, r.fitLevel); assertTrue(r.fitReached)
        assertEquals(listOf(0, 1, 2, 3), p.levels(), "auto must render 0..3 and pick, as renderCore does")
    }

    @Test fun firstLevelAtOrBelowTargetWins() {
        val (p, r) = run(3, 3, 1, 1, target = 1)
        assertEquals(2, r.fitLevel); assertTrue(r.fitReached); assertEquals(1, r.pageCount)
        assertEquals(3, r.naturalPages, "naturalPages is level 0's count, not the chosen level's")
        assertEquals(byteArrayOf(2).toList(), r.pdf.toList(), "the chosen level's own render is returned")
        assertEquals(listOf(0, 1, 2, 3), p.levels().distinct(), "each level probed once, in order, before the pick")
    }

    @Test fun nothingReaches_shipsFewestPagesBelowNatural() {
        val (_, r) = run(5, 5, 4, 4, target = 2)
        assertEquals(2, r.fitLevel); assertFalse(r.fitReached); assertEquals(4, r.pageCount); assertEquals(5, r.naturalPages)
    }

    @Test fun nothingReaches_nothingShorter_shipsNaturalLevelZero() {
        val (_, r) = run(2, 2, 2, 2, target = 1)
        assertEquals(0, r.fitLevel); assertFalse(r.fitReached)
        assertEquals(byteArrayOf(0).toList(), r.pdf.toList(), "the natural render itself is shipped, and it is level 0")
    }

    /** The measured cases of engine v18 (fit-rule-test.mjs): (natural, compressed, target) -> level, reached. */
    @Test fun sixMeasuredEngineCases() {
        fun case(nat: Int, comp: Int, t: Int): Pair<Int, Boolean> =
            run(nat, nat, nat, comp, target = t).second.let { it.fitLevel to it.fitReached }
        assertEquals(0 to true, case(3, 3, 3))      // 06 / H06-en, target 3
        assertEquals(0 to false, case(3, 3, 2))     // 06 / H06-en, target 2
        assertEquals(3 to true, case(4, 3, 3))      // H06-ar, target 3
        assertEquals(3 to false, case(4, 3, 2))     // H06-ar, target 2
    }

    /** A document that carries a block renders where it was measured, and reports that level. */
    @Test fun noneRendersAtTheStoredLevel() {
        val cv = resolved.copy(render = block(2))
        val (p, r) = run(2, 2, 2, 2, fit = "none", cv = cv)
        assertEquals(2, r.fitLevel)
        assertEquals(2, p.levels().first(), "the first compile of a non-auto render is the stored level")
        assertEquals(byteArrayOf(2).toList(), r.pdf.toList())
    }

    /** An auto sweep still starts at level 0, whatever level the block was measured at. */
    @Test fun autoSweepStartsAtLevelZeroWithAStoredBlock() {
        val cv = resolved.copy(render = block(2))
        val (p, r) = run(2, 2, 1, 1, target = 1, cv = cv)
        assertEquals(0, p.levels().first())
        assertEquals(2, r.naturalPages, "natural is level 0 even though the block says 2")
        assertEquals(2, r.fitLevel)
    }

    /**
     * The Kotlin half of the footer rule: every level that came out at two pages or more is typeset a second time with the
     * strip reserved. This proves the engine asks; it cannot prove the device honours the answer, because the shipped .so
     * has no footer argument (docs/OPEN-FOOTER-TWO-PASS.md).
     */
    @Test fun multiPageLevelsAreTypesetTwiceForTheFooterStrip() {
        val (p, _) = run(2, 2, 2, 2, target = 1)
        assertEquals(4, p.footPasses(), "four probes, each two pages, each asked for the reserved strip")
        assertEquals(listOf(0 to 0, 0 to 1, 1 to 0, 1 to 1, 2 to 0, 2 to 1, 3 to 0, 3 to 1), p.calls)
    }

    /** A one-page render is never asked for the strip: the plain bottom margin is the one-page margin. */
    @Test fun onePageRenderAsksForNoStrip() {
        val (p, _) = run(1, 1, 1, 1, target = 1)
        assertEquals(0, p.footPasses())
    }
}
