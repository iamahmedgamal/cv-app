package cv.core

import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import java.io.File
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNotNull
import kotlin.test.assertNull
import kotlin.test.assertTrue

/**
 * The snapshot against the template that actually renders: values are read from assets/pdf/template.typ and compared to
 * the arithmetic in that file, so a change in the template shows up here as a failing expectation, not as a silent shift.
 */
class RenderSnapshotTest {
    private val text = File("../app/src/main/assets/pdf/template.typ").readText()
    private val pageMm = mapOf("A4" to (210.0 to 297.0), "Letter" to (215.9 to 279.4))

    private fun build(look: String, margins: String = "normal", level: Int = 0, scale: Double = 1.0, accent: String = "#141414") =
        RenderSnapshot.build(text, look, margins, level, false, "ltr", scale, accent, app.cv.pdf.PdfBundle.TEMPLATE_SHA_PREFIX, "A4", pageMm)

    private fun s(b: JsonObject?, path: String): String {
        val parts = path.split('.')
        var cur: JsonObject = assertNotNull(b)
        for (k in parts.dropLast(1)) cur = cur[k] as JsonObject
        return (cur[parts.last()] as JsonPrimitive).content
    }

    @Test fun everyLookParses() {
        val t = assertNotNull(RenderSnapshot.parse(text))
        assertEquals(20, t.looks.size, "looks in the template")
        assertTrue(t.looks.containsKey("clean-1") && t.looks.containsKey("sidebarcolour-1"))
        assertEquals(58.0, t.railWidthMm)
        assertEquals(8.0, t.railGapMm)
        assertEquals(4.0, t.railPadMm)
        assertTrue(t.bandLooks.containsAll(setOf("band-1", "bandcolour-1", "creative-1")))
        assertEquals(15.0, t.marginFloorsMm["cards-1"])
        assertEquals(12.3, t.marginFloorsMm["magazine-1"])
    }

    @Test fun cleanOneNormalMarginsAreFifteenMillimetres() {
        val b = assertNotNull(build("clean-1"))
        assertEquals("15mm", s(b, "margins.end"), "clean-1 normal side margin, not the tokens 16")
        assertEquals("15mm", s(b, "margins.start"), "no rail, so start equals end")
        assertEquals("13mm", s(b, "margins.top"), "my = max(12, 15-4) = 12, plus 1.0")
        assertEquals("13.2mm", s(b, "margins.bottom"))
        assertEquals("10.5pt", s(b, "size.body"))
        assertEquals("24pt", s(b, "size.name.ltr"))
        assertEquals("23pt", s(b, "size.name.rtl"))
        assertEquals("0", s(b, "fitLevel"))
        assertEquals("1", s(b, "schema"))
        assertEquals("clean-1", s(b, "templateId"))
        assertEquals(app.cv.pdf.PdfBundle.TEMPLATE_SHA_PREFIX, s(b, "templateHash"))
        assertEquals("#141414", s(b, "accent"))
        assertEquals("true", s(b, "rail.dropped"), "clean-1 has no rail")
        assertTrue(b["band"] == null, "clean-1 draws no band")
    }

    @Test fun sidebarStartMarginIncludesTheRail() {
        val b = assertNotNull(build("sidebar-1"))
        assertEquals("14mm", s(b, "margins.end"))
        assertEquals("80mm", s(b, "margins.start"), "14 + rail 58 + gap 8")
        assertEquals("false", s(b, "rail.dropped"))
        assertEquals("58mm", s(b, "rail.width"))
        assertEquals("50mm", s(b, "rail.textWidth"))
        assertEquals("8.5pt", s(b, "rail.contact"))
    }

    @Test fun levelTwoCollapsesTheSidesAndLevelThreeCompresses() {
        val l2 = assertNotNull(build("clean-1", level = 2))
        assertEquals("12mm", s(l2, "margins.end"), "mxb = min(15, 12) at level 2")
        assertEquals("13mm", s(l2, "margins.top"), "my = 12 at level 2, plus the 1.0mm header allowance")
        val l3 = assertNotNull(build("magazine-1", level = 3)) // name 32/30pt, secgap 14pt, entrygap 12pt in the table
        assertEquals("24pt", s(l3, "size.name.ltr"), "capped at level 3")
        assertEquals("23pt", s(l3, "size.name.rtl"), "capped at level 3")
        assertEquals("0.756em", s(l3, "size.lead.ltr"), "capped at level 3")
        assertEquals("12pt", s(l3, "size.secgap"))
        assertEquals("7pt", s(l3, "size.entrygap"))
        assertEquals("10pt", s(l3, "size.body"), "body capped at 10pt at level 3")
        assertEquals("3", s(l3, "fitLevel"))
    }

    @Test fun bodyCarriesFontSizeScaleAtLowLevels() {
        val b = assertNotNull(build("clean-1", scale = 1.4))
        assertEquals("14.7pt", s(b, "size.body"), "10.5 * 1.4")
        assertEquals("1.4", s(b, "inputs.fontSizeScale"))
        assertEquals("false", s(b, "inputs.footer"))
        assertEquals("ltr", s(b, "inputs.dir"))
    }

    /**
     * The block is built by reading the template text. A template that stops parsing must fail here rather than return null
     * in production, where a null block is silent: the document keeps its old block, or gets none at all.
     */
    @Test fun theTemplateParsesIntoTheTableTheBlockIsBuiltFrom() {
        val t = assertNotNull(RenderSnapshot.parse(text), "template.typ must parse, or no document ever gets a block")
        assertEquals(20, t.looks.size, "every look in the P table")
        assertEquals(58.0, t.railWidthMm, 0.0001); assertEquals(8.0, t.railGapMm, 0.0001); assertEquals(4.0, t.railPadMm, 0.0001)
        assertEquals("8.5pt", t.railBody); assertEquals("8.5pt", t.railContact)
        assertEquals(setOf("band-1", "bandcolour-1", "creative-1"), t.bandLooks)
        assertEquals(setOf("bandcolour-1", "twotone-1"), t.reversedLooks)
        assertEquals(0.5, t.bandSectionGapMul, 0.0001)
        assertEquals(15.0, t.marginFloorsMm["cards-1"] ?: 0.0, 0.0001)
        assertEquals(12.3, t.marginFloorsMm["boldheaders-1"] ?: 0.0, 0.0001)
        assertEquals(14.5, t.bandMarginFloorMm, 0.0001)
        assertEquals("0pt", t.bandPanelInset)
    }

    /** The template keeps its own side floor above the level-2 collapse, so the stored value has to carry it too. */
    @Test fun theSideFloorSurvivesTheLevelCollapse() {
        assertEquals("14.5mm", s(assertNotNull(build("band-1", level = 2)), "margins.end"), "band look floor beats min(mx0, 12mm)")
        assertEquals("14.5mm", s(assertNotNull(build("twotone-1", level = 3)), "margins.end"), "twotone-1 shares the band floor")
        assertEquals("12.3mm", s(assertNotNull(build("magazine-1", level = 2)), "margins.end"), "a colour look keeps its own 12.3mm")
        assertEquals("12mm", s(assertNotNull(build("clean-1", level = 2)), "margins.end"), "a look with no floor collapses to 12mm")
    }

    @Test fun bandNumbersAreTheDerivedOnes() {
        val band = assertNotNull(build("band-1"))
        assertEquals("#F2F2F2", s(band, "band.fill"))
        assertEquals("6pt", s(band, "band.outset"))
        assertEquals("0.5", s(band, "band.sectionGapMul"))
        assertEquals("14.5mm", s(band, "band.marginFloor"))
        val creative = assertNotNull(build("creative-1"))
        assertEquals("#EDEDED", s(creative, "band.fill"))
        assertEquals("8pt", s(creative, "band.outset"))
        val colour = assertNotNull(build("bandcolour-1", accent = "#0F766E"))
        assertEquals("#0F766E", s(colour, "band.fill"), "bandcolour-1 fills with the accent")
        assertEquals("true", s(colour, "band.reversed"))
        assertEquals("9pt", s(colour, "band.insetBottom"))
    }

    @Test fun anUnknownLookWritesNothing() {
        assertNull(build("no-such-look"), "no block for a look the template does not declare")
    }
}
