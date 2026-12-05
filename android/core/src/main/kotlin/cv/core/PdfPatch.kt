package cv.core

/**
 * Same patch as web engine v19 (stripSuspects): Typst writes "/Suspects false" in the catalog. It is valid PDF but poppler up to 25.11
 * prints a syntax error and poppler-based uploaders can reject the file. The 15 bytes are overwritten with spaces after compiling,
 * so no xref offset moves. More than one occurrence is an error (the render fails). Zero occurrences passes (already clean).
 */
object PdfPatch {
    private val NEEDLE = "/Suspects false".toByteArray(Charsets.ISO_8859_1)

    fun indexesOf(b: ByteArray): List<Int> {
        val out = ArrayList<Int>(); var i = 0
        while (i <= b.size - NEEDLE.size) {
            var k = 0
            while (k < NEEDLE.size && b[i + k] == NEEDLE[k]) k++
            if (k == NEEDLE.size) { out.add(i); i += NEEDLE.size } else i++
        }
        return out
    }

    fun stripSuspects(pdf: ByteArray): ByteArray {
        val hits = indexesOf(pdf)
        if (hits.size > 1) throw IllegalStateException("unexpected: /Suspects false found ${hits.size} times")
        val b = pdf.copyOf()
        for (h in hits) for (k in NEEDLE.indices) b[h + k] = ' '.code.toByte()
        return b
    }

    /** Build-time and runtime guard, never the only one: header, %%EOF, no /Suspects false. The Keywords tpl- hash check returns when the engine can pass tplhash. */
    fun sanity(pdf: ByteArray): List<String> {
        val why = ArrayList<String>()
        val s = String(pdf, Charsets.ISO_8859_1)
        if (!s.startsWith("%PDF-")) why.add("missing %PDF- header")
        if (!s.trimEnd().endsWith("%%EOF")) why.add("missing %%EOF")
        if (indexesOf(pdf).isNotEmpty()) why.add("/Suspects false present")
        return why
    }
}
