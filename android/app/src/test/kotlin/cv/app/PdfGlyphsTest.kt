package cv.app

import app.cvbuilder.importer.PdfItem
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue

/** Lane D v0.5.3 dash rule: a dash glyph splits out only when an Arabic letter sits next to it. */
class PdfGlyphsTest {
    private fun it(s: String, x: Double, y: Double = 700.0, w: Double = 10.0) = PdfItem(s, x, y, w, 10.0, 1)

    @Test fun dashStaysItsOwnItemNextToArabic() {
        val out = coalesceGlyphs(listOf(it("\u0645\u0627\u0631\u0633", 10.0), it("\u2013", 40.0), it("2019", 50.0)), rtlDoc = true)
        val texts = out.map { it.str }
        assertTrue(texts.any { t -> t.trim() == "\u2013" }, "the dash merged into a neighbour: $texts")
    }

    @Test fun latinRangeKeepsTheDashInsideOneItem() {
        // PDFBox draws the dash tight inside the digit run; model that geometry (gaps of 0).
        val out = coalesceGlyphs(listOf(it("01/2022", 10.0, w = 40.0), it("\u2013", 50.0, w = 4.0), it("06/2024", 54.0, w = 40.0)), rtlDoc = false)
        val texts = out.map { it.str }
        assertTrue(texts.none { t -> t.trim() == "\u2013" }, "the dash was split out of a Latin range: $texts")
        assertEquals(1, texts.size, "a Latin date range should stay one item: $texts")
    }
}
