package cv.app

import app.cvbuilder.importer.PdfItem

// Verbatim from lane D tests/PdfBoxProbe.kt v0.5.3 (JVM PDFBox 2.0.31 proxy): glyphs -> pdf.js style word items.
private fun isMark(s: String): Boolean {
    val c = s[0].code
    return c in 0x064B..0x065F || c == 0x0670
}

/** PDFBox emits one TextPosition per glyph; pdf.js emits word-level items in logical order, split at
 *  strong-script transitions. Coalesce PDFBox glyphs the same way: script-class grouping, Arabic runs
 *  reversed (visual -> logical), format characters (isolates, ZWNJ) kept at their visual index,
 *  combining-mark and Arabic-punctuation glyphs emitted as their own items. */
/** A dash is its own item in pdf.js ("2019", "\u2013", "2021"); PDFBox draws it inside the digit run, so it must
 *  never merge with the numbers on either side, or the date range reverses to "\u2013 2019". (lane D v0.5.3) */
private fun isDashGlyph(s: String): Boolean = s.length == 1 && (s[0].code in 0x2010..0x2015 || s[0].code == 0x2212 || s[0].code == 0x002D)

private const val C_MARK = 0; private const val C_AOTH = 1; private const val C_CF = 2
private const val C_AR = 3; private const val C_LAT = 4; private const val C_DIG = 5; private const val C_OTH = 6

private fun glyphClass(s: String): Int {
    val ch = s[0]; val c = ch.code
    if (c in 0x064B..0x065F || c == 0x0670) return C_MARK
    if (c == 0x200C || c == 0x200D || c in 0x200E..0x200F || c in 0x202A..0x202E || c in 0x2066..0x2069) return C_CF
    if (ch.isDigit()) return C_DIG
    if (c in 0x0590..0x08FF || c in 0xFB1D..0xFDFF || c in 0xFE70..0xFEFF) return if (ch.isLetter()) C_AR else C_AOTH
    if (ch.isLetter()) return C_LAT
    return C_OTH
}

private fun mergeable(a: Int, b: Int): Boolean {
    if (a == C_CF || b == C_CF) return true
    if (a == C_MARK || b == C_MARK || a == C_AOTH || b == C_AOTH) return false
    if (a == b) return true
    if (a == C_AR || b == C_AR) return false
    return true // LAT/DIG/OTH cluster: "C++", "25%", "+20", "www.x.com"
}

fun coalesceGlyphs(raw: List<PdfItem>, rtlDoc: Boolean): List<PdfItem> {
    val sorted = raw.sortedWith(compareByDescending<PdfItem> { it.y }.thenBy { it.x }.thenBy { if (glyphClass(it.str) == C_CF) 0 else 1 })
    val out = mutableListOf<PdfItem>()
    var cur: MutableList<PdfItem>? = null
    fun flush() {
        val g = cur ?: return
        if (g.isNotEmpty()) {
            val x0 = g.first().x; val x1 = g.maxOf { it.x + it.w }
            val hasAr = g.any { glyphClass(it.str) == C_AR }
            // PDFBox glyphs come in visual (x ascending) order; pdf.js word items hold logical order.
            // Reverse Arabic-containing runs, keeping format characters at their visual index.
            var txt: String
            if (hasAr) {
                // PDFBox fuses zero-width format chars into a neighbouring glyph's string (e.g. "و\u2066");
                // pdf.js puts them at the logical run start ("\u2066و"). Edge Cfs become a prefix; a Cf that is
                // a whole glyph keeps its place; glyph cores reverse as units (ligature strings stay intact).
                fun isCf(ch: Char): Boolean { val c = ch.code; return c == 0x200C || c == 0x200D || c in 0x200E..0x200F || c in 0x202A..0x202E || c in 0x2066..0x2069 }
                val prefix = StringBuilder()
                val units = mutableListOf<String>()
                g.forEachIndexed { i, it ->
                    val st = it.str
                    when {
                        st.all(::isCf) -> units.add(st) // whole-glyph Cf keeps its slot in the reversal
                        else -> {
                            var s = st
                            if (i == 0) { val n = s.takeWhile(::isCf); prefix.append(n); s = s.drop(n.length) }
                            if (i == g.size - 1 && s.isNotEmpty()) { val n = s.takeLastWhile(::isCf); prefix.append(n); s = s.dropLast(n.length) }
                            if (s.isNotEmpty()) units.add(s)
                        }
                    }
                }
                txt = prefix.toString() + units.reversed().joinToString("")
            } else {
                txt = g.joinToString("") { it.str }
                // in an RTL document a neutral cluster drawn LEFT of a Latin run is logically trailing ("CRM.", "x |")
                if (rtlDoc && g.size > 1 && glyphClass(g.first().str) == C_OTH && g.any { glyphClass(it.str) == C_LAT }) {
                    val lead = g.takeWhile { glyphClass(it.str) == C_OTH }
                    if (lead.size < g.size) txt = g.drop(lead.size).joinToString("") { it.str } + lead.joinToString("") { it.str }
                }
            }
            out.add(PdfItem(txt, x0, g.first().y, x1 - x0, g.maxOf { it.h }, g.first().page))
        }
        cur = null
    }
    for ((idx, it) in sorted.withIndex()) {
        val cls = glyphClass(it.str)
        val g = cur
        if (it.str.isBlank()) {
            // pdf.js keeps spaces inside a Latin/number run ("+20 100 123 4567"): keep when both sides are non-Arabic
            if (g != null && g.none { glyphClass(it.str) == C_AR }) {
                val nx = sorted.getOrNull(idx + 1)
                if (nx != null && !nx.str.isBlank() && glyphClass(nx.str).let { it == C_LAT || it == C_DIG } && Math.abs(nx.y - it.y) < 0.6) { g.add(it); continue }
            }
            flush(); out.add(it); continue
        }
        if (cls == C_MARK || cls == C_AOTH) { flush(); out.add(it); continue }
        // lane D v0.5.3: pdf.js splits a dash out of the run when Arabic text sits next to it, but keeps an
        // all-Latin/number range as one item ("01/2022 \u2013 06/2024"). Split it only when an Arabic letter is adjacent.
        if (isDashGlyph(it.str)) {
            val prevCls = (g?.lastOrNull { x -> x.str.isNotBlank() } ?: out.lastOrNull { x -> x.str.isNotBlank() })?.let { x -> glyphClass(x.str) }
            val nextCls = sorted.drop(idx + 1).firstOrNull { x -> x.str.isNotBlank() }?.let { x -> glyphClass(x.str) }
            if (prevCls == C_AR || nextCls == C_AR) { flush(); out.add(it); continue }
        }
        if (g == null) { cur = mutableListOf(it); continue }
        val gCls = glyphClass(g.last().str)
        val sameLine = Math.abs(it.y - g.first().y) <= 0.6
        val tight = it.x - (g.last().x + g.last().w) <= 1.0
        if (sameLine && tight && mergeable(gCls, cls)) g.add(it) else { flush(); cur = mutableListOf(it) }
    }
    flush()
    return out
}

