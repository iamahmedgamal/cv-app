package cv.core

import kotlin.test.*

class PdfPatchTest {
    private fun pdf(vararg parts: String) = ("%PDF-1.7\n" + parts.joinToString("\n") + "\n%%EOF\n").toByteArray(Charsets.ISO_8859_1)
    @Test fun stripsOneAndKeepsLength() {
        val a = pdf("<</MarkInfo <</Marked true /Suspects false>> /Keywords (tpl-be32132af780)>>")
        val b = PdfPatch.stripSuspects(a)
        assertEquals(a.size, b.size)
        assertFalse(String(b, Charsets.ISO_8859_1).contains("/Suspects false"))
        assertEquals(emptyList(), PdfPatch.sanity(b))
        assertTrue(PdfPatch.sanity(a).contains("/Suspects false present"))
        // every byte outside the 15 patched ones is unchanged (xref offsets cannot move)
        assertEquals(14, a.indices.count { a[it] != b[it] }) // the 15 bytes are overwritten with spaces, one of them already was
    }
    @Test fun twoOccurrencesFail() {
        assertFailsWith<IllegalStateException> { PdfPatch.stripSuspects(pdf("/Suspects false", "/Suspects false")) }
    }
    @Test fun zeroOccurrencesPass() {
        val a = pdf("/Keywords (tpl-none)"); assertContentEquals(a, PdfPatch.stripSuspects(a))
    }
}
