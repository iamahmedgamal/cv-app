// The PDFBox extraction path of the importer (lane D v1.0.62), compiled for Android against PdfBox-Android:
// the only edit from lane D's file is the three import lines (org.apache.pdfbox -> com.tom_roush.pdfbox).
// Glyphs ->
// script runs -> page lines -> cleaned text. This is the shipped path: the JVM probe under tests/ only drives it,
// so the gate measures the same code lane B calls.
package app.cvbuilder.importer

import com.tom_roush.pdfbox.pdmodel.PDDocument
import com.tom_roush.pdfbox.text.PDFTextStripper
import com.tom_roush.pdfbox.text.TextPosition
import java.io.File

/** Glyphs per page plus each page's width, for a PDF file. */
fun pdfBoxItems(file: File): Pair<List<List<PdfItem>>, List<Double>> = PDDocument.load(file).use { pdfBoxItems(it) }

/** Same, from bytes: the Android side holds a Uri or an InputStream, not a path. */
fun pdfBoxItems(bytes: ByteArray): Pair<List<List<PdfItem>>, List<Double>> = PDDocument.load(bytes).use { pdfBoxItems(it) }

fun pdfBoxItems(doc: PDDocument): Pair<List<List<PdfItem>>, List<Double>> {
    val pages = mutableListOf<List<PdfItem>>()
    val widths = mutableListOf<Double>()
    val n = minOf(doc.numberOfPages, 20)
    for (p in 1..n) {
        val page = doc.getPage(p - 1)
        val ph = page.mediaBox.height.toDouble()
        widths.add(page.mediaBox.width.toDouble())
        val raw = mutableListOf<PdfItem>()
        val stripper = object : PDFTextStripper() {
            override fun processTextPosition(text: TextPosition) {
                val s = text.unicode ?: return
                if (s.isEmpty()) return
                val h = run { val v = text.heightDir; if (v > 0) v.toDouble() else 10.0 }
                // PDFBox y is down from the top; convert to pdf.js-style y-up
                raw.add(PdfItem(s, text.xDirAdj.toDouble(), ph - text.yDirAdj.toDouble(), text.widthDirAdj.toDouble(), h, p))
            }
        }
        stripper.sortByPosition = false
        stripper.startPage = p; stripper.endPage = p
        stripper.getText(doc) // triggers processTextPosition
        val rc = raw.sumOf { it.str.count { ch -> ch.code in 0x0600..0x06FF || ch.code in 0xFB50..0xFEFF } }
        val tc = raw.sumOf { it.str.replace(Regex("\\s"), "").length }
        pages.add(coalesceGlyphs(raw, rc > tc * 0.25))
    }
    return pages to widths
}

private fun isMark(s: String): Boolean {
    val c = s[0].code
    return c in 0x064B..0x065F || c == 0x0670
}

/** PDFBox emits one TextPosition per glyph; pdf.js emits word-level items in logical order, split at
 *  strong-script transitions. Coalesce PDFBox glyphs the same way: script-class grouping, Arabic runs
 *  reversed (visual -> logical), format characters (isolates, ZWNJ) kept at their visual index,
 *  combining-mark and Arabic-punctuation glyphs emitted as their own items. */
private const val C_MARK = 0; private const val C_AOTH = 1; private const val C_CF = 2
private const val C_AR = 3; private const val C_LAT = 4; private const val C_DIG = 5; private const val C_OTH = 6

fun glyphClass(s: String): Int {
    val ch = s[0]; val c = ch.code
    if (c in 0x064B..0x065F || c == 0x0670) return C_MARK
    if (c == 0x200C || c == 0x200D || c in 0x200E..0x200F || c in 0x202A..0x202E || c in 0x2066..0x2069) return C_CF
    if (ch.isDigit()) return C_DIG
    if (c in 0x0590..0x08FF || c in 0xFB1D..0xFDFF || c in 0xFE70..0xFEFF) return if (ch.isLetter()) C_AR else C_AOTH
    if (ch.isLetter()) return C_LAT
    return C_OTH
}

fun glyphClassDebug(s: String): Int = glyphClass(s)

private fun isCfChar(ch: Char): Boolean { val c = ch.code; return c == 0x200C || c == 0x200D || c in 0x200E..0x200F || c in 0x202A..0x202E || c in 0x2066..0x2069 }

/** Whitespace plus format characters: PDFBox draws the isolate as its own glyph, often fused to the space beside it. */
private fun isBlankishStr(s: String): Boolean = s.all { ch ->
    ch.isWhitespace() || ch.code == 0x200C || ch.code == 0x200D || ch.code in 0x200E..0x200F || ch.code in 0x202A..0x202E || ch.code in 0x2066..0x2069
}

private fun mergeable(a: Int, b: Int): Boolean {
    if (a == C_CF || b == C_CF) return true
    if (a == C_MARK || b == C_MARK || a == C_AOTH || b == C_AOTH) return false
    if (a == b) return true
    if (a == C_AR || b == C_AR) return false
    return true // LAT/DIG/OTH cluster: "C++", "25%", "+20", "www.x.com"
}


/** A dash is its own item in pdf.js ("2019", "\u2013", "2021"); PDFBox draws it inside the digit run, so it must
 *  never merge with the numbers on either side, or the date range reverses to "\u2013 2019". */
private fun isDashGlyph(s: String): Boolean = s.length == 1 && (s[0].code in 0x2010..0x2015 || s[0].code == 0x2212 || s[0].code == 0x002D)

fun coalesceGlyphs(raw: List<PdfItem>, rtlDoc: Boolean): List<PdfItem> {
    // A zero-advance glyph carrying a combining mark is the mark glyph: the subset's ToUnicode attaches a base letter
    // to it (PDFBox hands "يً" for a glyph that draws only the fathatan). Keep the marks, drop that base letter, and hang
    // them on the glyph drawn just before it — the nearest non-blank glyph on the same baseline ending at or before the mark.
    fun isMk(ch: Char): Boolean { val c = ch.code; return c in 0x064B..0x065F || c == 0x0670 }
    val pre = raw.sortedWith(compareByDescending<PdfItem> { it.y }.thenBy { it.x }.thenBy { if (glyphClass(it.str) == C_CF) 0 else 1 }).toMutableList()
    for (mi in pre.indices.filter { i -> pre[i].str.any(::isMk) }.sortedDescending()) {
        val m = pre[mi]; val mk = m.str.filter(::isMk)
        var best = -1; var bestX = -1e9
        for (i in pre.indices) {
            if (i == mi) continue
            val o = pre[i]
            if (o.str.isBlank() || Math.abs(o.y - m.y) > 2.5 || o.x > m.x + 0.5) continue
            if (o.x + o.w > bestX) { bestX = o.x + o.w; best = i }
        }
        if (best >= 0) { pre[best] = pre[best].copy(str = pre[best].str + mk); pre.removeAt(mi) }
        else pre[mi] = m.copy(str = mk)
    }
    val sorted = pre
    val out = mutableListOf<PdfItem>()
    var cur: MutableList<PdfItem>? = null
    fun flush() {
        val g = cur ?: return
        if (g.isNotEmpty()) {
            val x0 = g.first().x; val x1 = g.maxOf { it.x + it.w }
            val hasAr = g.any { glyphClass(it.str) == C_AR }
            var txt: String
            if (hasAr) {
                // PDFBox fuses zero-width format chars into a neighbouring glyph's string (e.g. "و\u2066");
                // pdf.js puts them at the logical run start ("\u2066و"). Edge Cfs become a prefix; a Cf that is
                // a whole glyph keeps its slot; glyph cores reverse as units (ligature strings stay intact).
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
                            if (s.isNotEmpty()) {
                                val inner = s.filter(::isCf)
                                if (inner.isNotEmpty()) s = inner + s.filterNot(::isCf)
                                units.add(s)
                            }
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
            // The fusion above is ours, so cleaning up after it is ours too: a direction mark this coalescer pushed to
            // a run edge or left beside a space is noise we created. dropInteriorBidi keeps its own rule for arbitrary
            // input; this runs only on text this coalescer rearranged.
            val M = "[\\u200e\\u200f\\u202a-\\u202e\\u2066-\\u2069]"
            txt = txt.replace(Regex("^" + M + "+|" + M + "+$"), "")
                .replace(Regex("(?<=\\s)" + M + "+"), "")
                .replace(Regex(M + "+(?=\\s)"), "")
                .replace(Regex(M + "+(?=\\s)"), "")
            out.add(PdfItem(txt, x0, g.first().y, x1 - x0, g.maxOf { it.h }, g.first().page))
        }
        cur = null
    }
    for ((idx, it) in sorted.withIndex()) {
        val cls = glyphClass(it.str)
        val g = cur
        if (isBlankishStr(it.str)) {
            // A blank+isolate drawn over the previous glyph is not a word break: when the next glyph is punctuation that
            // touches the previous one ("C" then " \u2066" then "++"), the blank is an artifact and is dropped, so the
            // token stays one run. Everything else falls through to the normal blank handling.
            val prevGlyph = g?.lastOrNull { x -> !isBlankishStr(x.str) }
            val nextGlyph = sorted.getOrNull(idx + 1)?.takeIf { x -> !isBlankishStr(x.str) }
            if (prevGlyph != null && nextGlyph != null && nextGlyph.str.all { ch -> ch in "+#./\\-&_@%()" } &&
                nextGlyph.x - (prevGlyph.x + prevGlyph.w) <= 1.0) continue
            // pdf.js keeps spaces inside a Latin/number run ("+20 100 123 4567"): keep when both sides are non-Arabic
            if (g != null && g.none { glyphClass(it.str) == C_AR }) {
                val nx = sorted.getOrNull(idx + 1)
                if (nx != null && !isBlankishStr(nx.str) && Math.abs(nx.y - it.y) < 0.6 && (glyphClass(nx.str).let { it == C_LAT || it == C_DIG } || (rtlDoc && glyphClass(nx.str) == C_OTH))) { g.add(it); continue }
            }
            // a blank that is only a direction mark has nothing to keep: it is the engine's drawing order, not text
            val kept = it.str.filterNot(::isCfChar)
            if (kept.isEmpty()) continue
            flush(); out.add(if (kept == it.str) it else it.copy(str = kept)); continue
        }
        // a list separator is a segment boundary: keep it as its own item so rowsFromItems can order the Latin
        // segments around it ("Excel · SQL" in an RTL row). "/" and an intra-word hyphen are not separators.
        if (it.str.isNotBlank() && it.str.all { ch -> ch == '·' || ch == '•' || ch == '|' }) {
            // the space drawn after the separator would otherwise be dropped with the run it belonged to
            flush(); out.add(it.copy(str = it.str + " ")); continue
        }
        if (cls == C_MARK || cls == C_AOTH) { flush(); out.add(it); continue }
        // pdf.js splits a dash out of the run when Arabic text sits next to it ("\u0645\u0627\u0631\u0633", "2019", "\u2013",
        // "2021" -> the dash is its own item), but keeps an all-Latin/number range as ONE item ("01/2022 \u2013 06/2024").
        // PDFBox draws the dash inside the neighbouring run either way, so split it only when an Arabic letter is adjacent.
        if (isDashGlyph(it.str)) {
            val prevCls = (g?.lastOrNull { x -> x.str.isNotBlank() } ?: out.lastOrNull { x -> x.str.isNotBlank() })?.let { x -> glyphClass(x.str) }
            val nextCls = sorted.drop(idx + 1).firstOrNull { x -> !x.str.isBlank() }?.let { x -> glyphClass(x.str) }
            if (prevCls == C_AR || nextCls == C_AR) { flush(); out.add(it); continue }
        }
        if (g == null) { cur = mutableListOf(it); continue }
        val gCls = glyphClass(g.last().str)
        val sameLine = Math.abs(it.y - g.first().y) <= 0.6
        // a run continues only when the next glyph starts where the previous one ended (small kerning overlap
        // allowed). A large BACKWARD jump means a new run at a different x on a nearly identical baseline: the engine
        // draws an entry title at x=42 after its date cell at x=466, 0.36 pt apart in y, and without this bound the
        // title glyphs get appended to the date run ("Jun 2024Key Account Manager").
        val gap = it.x - (g.last().x + g.last().w)
        val tight = gap <= 1.0 && gap >= -1.5
        if (sameLine && tight && mergeable(gCls, cls)) g.add(it) else { flush(); cur = mutableListOf(it) }
    }
    flush()
    return out
}

/** Direction marks are the engine's own drawing order, not text. Once a line is assembled, a mark left beside a space
 *  (or at either edge) is noise this path created; remove it and collapse the spaces it padded. */
fun stripDirNoise(s: String): String {
    val M = Regex("[\\u200e\\u200f\\u202a-\\u202e\\u2066-\\u2069]")
    if (!M.containsMatchIn(s)) return s
    return s.replace(M, "").replace(Regex(" {2,}"), " ").trim()
}

/** One extracted line, before field parsing. wrap marks a line the engine wrapped rather than a new paragraph. */
data class PdfExtractedLine(
    val text: String, val page: Int, val col: Int, val extent: Double, val wrap: Boolean,
    /** geometry as drawn: baseline y, left and right edge, and the row band index */
    val y: Double = 0.0, val x0: Double = 0.0, val x1: Double = 0.0, val band: Int = 0,
)

/** The entry point: a PDF file -> reading-order lines with the direction marks PDFBox leaves behind cleaned up. */
fun extractPdfLines(file: File): List<PdfExtractedLine> = extractPdfLines(pdfBoxItems(file))

/** Same, from bytes. */
fun extractPdfLines(bytes: ByteArray): List<PdfExtractedLine> = extractPdfLines(pdfBoxItems(bytes))

fun extractPdfLines(items: Pair<List<List<PdfItem>>, List<Double>>): List<PdfExtractedLine> {
    val (pages, widths) = items
    var chars = 0; var arChars = 0
    for (pg in pages) for (it in pg) {
        chars += it.str.replace(Regex("\\s"), "").length
        arChars += it.str.count { ch -> ch.code in 0x0600..0x06FF || ch.code in 0xFB50..0xFEFF }
    }
    val rtlDoc = arChars > chars * 0.25
    data class Raw(val text: String, val page: Int, val col: Int, val ext: Double, val y: Double, val x0: Double, val x1: Double, val band: Int)
    val all = mutableListOf<Raw>()
    pages.forEachIndexed { i, pg ->
        val r = pageLines(pg, widths[i], rtlDoc)
        for (l in r.lines) all.add(Raw(stripDirNoise(repairStrayPlus(repairVisualPhoneLine(dropInteriorBidi(l.text)))), l.page, l.col, l.x1 - l.x0, l.y, l.x0, l.x1, l.band))
    }
    val maxByGroup = HashMap<String, Double>()
    for (l in all) maxByGroup.merge("${l.page}:${l.col}", l.ext) { a, b -> maxOf(a, b) }
    return all.map { l ->
        PdfExtractedLine(l.text, l.page, l.col, l.ext, l.ext >= (maxByGroup["${l.page}:${l.col}"] ?: 0.0) * 0.95, l.y, l.x0, l.x1, l.band)
    }
}
