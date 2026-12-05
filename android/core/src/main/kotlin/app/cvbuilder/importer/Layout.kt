package app.cvbuilder.importer

// Position-aware line rebuilding from PDF text items. Pure functions: no PDF library dependency.
// Line-by-line port of src/layout.ts.

data class PdfItem(val str: String, val x: Double, val y: Double, val w: Double, val h: Double, val page: Int)
data class RebuiltLine(val text: String, val page: Int, val y: Double, val x0: Double, val x1: Double, val col: Int, val band: Int)
data class PageLinesResult(val lines: List<RebuiltLine>, val columns: Int, val table: Boolean)
data class Row(val text: String, val y: Double, val x0: Double, val x1: Double, val items: List<PdfItem>)

private fun isArRange(ch: Char): Boolean {
    val c = ch.code
    return c in 0x0590..0x08FF || c in 0xFB1D..0xFDFF || c in 0xFE70..0xFEFF
}
private fun isLatRange(ch: Char): Boolean {
    val c = ch.code
    return ch in 'A'..'Z' || ch in 'a'..'z' || c in 0x00C0..0x024F || c in 0x0400..0x04FF || c in 0x0900..0x097F
}
private fun isDigitRange(ch: Char): Boolean {
    val c = ch.code
    return ch in '0'..'9' || c in 0x0660..0x0669 || c in 0x06F0..0x06F9
}

// 'r' | 'l' | 'n'
private fun strongDir(s: String): Char {
    var r = 0; var l = 0
    for (ch in s) { if (isArRange(ch)) r++ else if (isLatRange(ch)) l++ }
    return if (r == 0 && l == 0) 'n' else if (r >= l) 'r' else 'l'
}

// Cls: 'R' | 'L' | 'N' | 'S' | 'P'
private fun classOf(s: String): Char {
    if (s.any(::isArRange) && s.any { it.isLetter() }) return 'R'
    if (s.any { it.isLetter() }) return 'L'
    if (s.any(::isDigitRange)) return 'N'
    if (s.trim().isEmpty()) return 'S'
    return 'P'
}

private val TIGHT_P = jsRe("^[.\\-/&+@:_,'#]+\$")
private val BLANKISH = jsRe("^[\\s\\u200e\\u200f\\u2066-\\u2069]*\$")

/** Group items to visual rows by y, then order each row logically with a unit-level inverse of the bidi algorithm. */
fun rowsFromItems(items: List<PdfItem>, rtlHint: Boolean? = null): List<Row> {
    // Typst/HarfBuzz PDFs map a combining mark to a narrow whitespace item that sits inside a word; drop it when the page has Arabic text.
    val pageHasAr = items.any { i -> i.str.any { ch -> ch.code in 0x0600..0x06FF || ch.code in 0xFB50..0xFEFF } }
    // A zero-advance item carrying a mark is the mark glyph: the subset's ToUnicode attaches a base letter to it
    // (pdf.js: U+064B U+064A; PDFBox: U+064A U+064B) but the glyph draws only the mark, so keep the marks and drop that
    // base letter. The mark belongs to the letter drawn just before it, so it joins that item instead of competing for a position.
    fun isMark(ch: Char) = ch.code in 0x064B..0x065F || ch.code == 0x0670
    val merged = mutableListOf<PdfItem>()
    for (it in items) {
        if (it.str == "") continue
        val narrow = it.w < 0.18 * (if (it.h != 0.0) it.h else 10.0)
        if (pageHasAr && narrow && it.str.any { ch -> isMark(ch) }) {
            val marks = it.str.filter { ch -> isMark(ch) }
            if (marks.isEmpty()) continue
            val prev = merged.lastOrNull()
            if (prev != null) merged[merged.size - 1] = prev.copy(str = prev.str + marks) else merged.add(it.copy(str = marks))
            continue
        }
        if (pageHasAr && narrow && it.str.isBlank()) continue
        merged.add(it)
    }
    val its = merged.sortedWith(compareByDescending<PdfItem> { it.y }.thenBy { it.x }).toMutableList()
    val rows = mutableListOf<MutableList<PdfItem>>()
    for (it in its) {
        val row = rows.find { r -> Math.abs(r[0].y - it.y) <= Math.max(1.5, Math.min(r[0].h, it.h) * 0.4) }
        if (row != null) row.add(it) else rows.add(mutableListOf(it))
    }
    rows.sortWith(compareByDescending { r -> r[0].y })
    return rows.map { r0 ->
        val r = r0.sortedBy { it.x }
        val cls = r.map { classOf(it.str) }
        val rc = cls.count { it == 'R' }; val lc = cls.count { it == 'L' }
        // in a Latin-dominant document a row is RTL only when its Arabic letters clearly outweigh its Latin letters
        val arCh = r.fold(0) { n, i -> n + i.str.count { ch -> ch.code in 0x0600..0x06FF || ch.code in 0xFB50..0xFEFF } }
        val laCh = r.fold(0) { n, i -> n + i.str.count { ch -> ch in 'A'..'Z' || ch in 'a'..'z' } }
        val rtlRow = if (rtlHint == false) arCh > 0 && arCh >= laCh * 3
            // A row with no Arabic at all in an Arabic document still follows the document direction: "Excel · SQL" is
            // laid out right-to-left, so its two Latin segments reverse. A Latin-only row in a Latin document does not.
            else (rc > 0 && (rc >= lc || (rtlHint == true && rc >= lc * 0.5))) || (rc == 0 && rtlHint == true)
        // 1. build units
        class Unit(var c: Char, val its: MutableList<PdfItem>)
        val units = mutableListOf<Unit>()
        for (k in r.indices) {
            val c = cls[k]; val it = r[k]
            val prev = units.lastOrNull()
            if (prev == null) { units.add(Unit(c, mutableListOf(it))); continue }
            if (c == prev.c && (c == 'R' || c == 'L' || c == 'S')) { prev.its.add(it); continue }
            if (c == 'S' && (prev.c == 'R' || prev.c == 'L' || prev.c == 'N')) { prev.its.add(it); continue } // trailing space joins the unit for now
            units.add(Unit(c, mutableListOf(it)))
        }
        // 2. merge across single neutrals: R S R, L S L, L N via space, R P R (Arabic punctuation)
        var merged = units
        var changed = true
        while (changed) {
            changed = false; val out = mutableListOf<Unit>()
            for (k in merged.indices) {
                val u = merged[k]; val prev = out.lastOrNull()
                fun strongOf(x: Unit): Char? = if (x.c == 'S' || x.c == 'P') null else x.c
                if (prev != null && (u.c == 'L' || u.c == 'N') && (prev.c == 'L' || prev.c == 'N') && "${prev.c}${u.c}" != "NN") {
                    // Latin word + number (or reverse) adjacent units: TS condition (endsWithSpace || tight) is always true; merge unconditionally
                    prev.its.addAll(u.its); prev.c = 'L'; changed = true; continue
                }
                if (prev != null && prev.c == 'N' && u.c == 'N' && prev.its[prev.its.size - 1].str.trim().isNotEmpty() &&
                    (u.its[0].x - (prev.its[prev.its.size - 1].x + prev.its[prev.its.size - 1].w)) < 3) { prev.its.addAll(u.its); changed = true; continue }
                if (prev != null && prev.c == u.c && (u.c == 'R' || u.c == 'L')) { prev.its.addAll(u.its); changed = true; continue }
                val next = merged.getOrNull(k + 1)
                // a Latin or numeric run split by whitespace/isolate items stays ONE unit: reversing an RTL row must not
                // reorder the words inside it ("Key Account Manager", the phone "+20 100 123 4567"). The isolate marks
                // pdf.js emits between runs (" \u2066") are class P and used to split every Latin run per word.
                fun isBlankish(x: Unit) = x.its.all { i -> jsMatch(i.str, BLANKISH) != null }
                if (prev != null && next != null && (u.c == 'P' || u.c == 'S') && isBlankish(u) &&
                    (prev.c == 'L' || prev.c == 'N') && prev.c == next.c) { prev.its.addAll(u.its); changed = true; continue }
                // neutral P between two same-strong units with tight spacing (e.g. "user@host", Arabic comma)
                if (prev != null && next != null && u.c == 'P' && strongOf(prev) != null && strongOf(prev) == strongOf(next) &&
                    (strongOf(prev) == 'R' || jsMatch(u.its[0].str, TIGHT_P) != null)) {
                    val gapA = u.its[0].x - (prev.its[prev.its.size - 1].x + prev.its[prev.its.size - 1].w)
                    if (gapA < 3) { prev.its.addAll(u.its); changed = true; continue }
                }
                out.add(u)
            }
            merged = out
        }
        // 3. order. Edge whitespace items are stripped from units and remembered as flags.
        val ordered = if (rtlRow) merged.reversed() else merged.toList()
        data class Piece(val text: String, val first: PdfItem, val last: PdfItem, val ws: Boolean)
        val pieces = mutableListOf<Piece>()
        for (u in ordered) {
            var ws = false; val its0 = u.its.toMutableList()
            while (its0.size > 1 && its0[0].str.trim().isEmpty()) { its0.removeAt(0); ws = true }
            while (its0.size > 1 && its0[its0.size - 1].str.trim().isEmpty()) { its0.removeAt(its0.size - 1); ws = true }
            if (its0.size == 1 && its0[0].str.trim().isEmpty()) { pieces.add(Piece(" ", its0[0], its0[0], true)); continue }
            val its2 = if (u.c == 'R') its0.reversed() else its0
            pieces.add(Piece(its2.joinToString("") { it.str }, its0[0], its0[its0.size - 1], ws))
        }
        var text = ""
        pieces.forEachIndexed { k, pc ->
            if (k > 0) {
                val a = pieces[k - 1]; val b = pc
                val have = jsMatch(text, jsRe("\\s\$")) != null || jsMatch(b.text, jsRe("^\\s")) != null
                if (!have) {
                    val gap = if (rtlRow) (a.first.x - (b.last.x + b.last.w)) else (b.first.x - (a.last.x + a.last.w))
                    if (gap > Math.max(0.8, Math.min(a.first.h, b.first.h) * 0.12) || ((a.ws || b.ws) && gap > -0.5 && gap > 0.2)) text += " "
                }
            }
            text += pc.text
        }
        if (rtlRow) text = fixRtlTokens(text)
        Row(jsReplaceAll(text, jsRe("\\s+", "g"), " ").trim(), r[0].y, r.minOf { it.x }, r.maxOf { it.x + it.w }, r)
    }.filter { it.text.isNotEmpty() }
}

/** Well-known visual-order artefacts of un-isolated Latin tokens in RTL lines (Chrome/Word PDFs without isolates). */
fun fixRtlTokens(s: String): String {
    var t = s
    t = jsReplaceAll(t, jsRe("(^|[\\s(])%([\\d\\u0660-\\u0669\\u06F0-\\u06F9]+(?:[.,\\u066B\\u066C][\\d\\u0660-\\u0669\\u06F0-\\u06F9]+)?)(?![\\d\\u0660-\\u0669\\u06F0-\\u06F9])", "g"), "\$1\$2%")
    t = jsReplaceAll(t, jsRe("(^|\\s)(\\+\\+|#)([CF])(?![A-Za-z])", "g"), "\$1\$3\$2")
    t = jsReplaceAll(t, jsRe("(^|\\s)\\.\\s+NET\\b", "g"), "\$1.NET")
    t = jsReplaceAll(t, jsRe("(^|\\s)NET\\.(?=\\s|\$)", "g"), "\$1.NET")
    return t
}

/** Find a vertical gutter that splits the page into columns. Returns gutter x or null. */
fun findGutter(items: List<PdfItem>, pageWidth: Double): Double? {
    val its = items.filter { it.str.trim().isNotEmpty() }
    if (its.size < 12) return null
    val rows = rowsFromItems(its)
    if (rows.size < 8) return null
    val bins = 200; val bw = pageWidth / bins; val cover = IntArray(bins)
    for (r in rows) for (it in r.items) {
        val a = Math.max(0, Math.floor(it.x / bw).toInt())
        val b = Math.min(bins - 1, Math.floor((it.x + it.w) / bw).toInt())
        for (k in a..b) cover[k]++
    }
    val total = rows.size; var best: Double? = null; var bestScore = 0
    var k = Math.floor(bins * 0.15).toInt()
    while (k < Math.floor(bins * 0.85).toInt()) {
        // gutter = run of bins crossed by <=6% rows
        var j = k; while (j < bins && cover[j] <= total * 0.06) j++
        if (j - k >= 3) {
            val x = ((k + j) / 2.0) * bw
            val leftRows = rows.count { r -> r.items.any { i -> i.x + i.w / 2 < x } }
            val rightRows = rows.count { r -> r.items.any { i -> i.x + i.w / 2 >= x } }
            val minRows = Math.max(4.0, rows.size * 0.08)
            if (leftRows >= minRows && rightRows >= minRows) { val score = j - k; if (best == null || score > bestScore) { best = x; bestScore = score } }
            k = j
        } else k++
    }
    return best
}

/** Build logical lines for one page; handles 2 columns (bands split by full-width rows) and tables (row-wise reading). */
fun pageLines(items: List<PdfItem>, pageWidth: Double, rtlDoc: Boolean): PageLinesResult {
    val gutter = findGutter(items, pageWidth)
    val page = items.firstOrNull()?.page ?: 0
    if (gutter == null) {
        val rows = rowsFromItems(items, rtlDoc)
        return PageLinesResult(rows.map { r -> RebuiltLine(r.text, page, r.y, r.x0, r.x1, 0, 0) }, 1, false)
    }
    // columns: items whose box straddles the gutter are "full width" and cut the page into bands
    val rowsAll = rowsFromItems(items, rtlDoc)
    data class Sides(val L: List<PdfItem>, val R: List<PdfItem>, val X: List<PdfItem>)
    val sides = rowsAll.map { r ->
        val L = r.items.filter { i -> i.x + i.w <= gutter + 2 }
        val R = r.items.filter { i -> i.x >= gutter - 2 }
        val X = if (r.items.size - L.size - R.size > 0) r.items.filter { i -> !(i.x + i.w <= gutter + 2) && !(i.x >= gutter - 2) } else emptyList()
        Sides(L, R, X)
    }
    // table test: do left-only rows and right-only rows share baselines?
    val lrows = rowsFromItems(items.filter { i -> i.x + i.w / 2 < gutter }, rtlDoc)
    val rrows = rowsFromItems(items.filter { i -> i.x + i.w / 2 >= gutter }, rtlDoc)
    fun tol(a: Double, b: Double) = Math.abs(a - b) < 3
    val aligned = lrows.count { l -> rrows.any { r -> tol(l.y, r.y) } }.toDouble() / Math.max(1, Math.min(lrows.size, rrows.size))
    val table = aligned >= 0.7 && lrows.size >= 3 && rrows.size >= 3
    val out = mutableListOf<RebuiltLine>()
    if (table) {
        // row-wise: pair cells by baseline; RTL docs read the right cell first
        val ys = (lrows + rrows).map { it.y }.distinct().sortedDescending()
        val mergedYs = mutableListOf<Double>()
        for (y in ys) if (mergedYs.isEmpty() || Math.abs(mergedYs[mergedYs.size - 1] - y) > 3) mergedYs.add(y)
        for (y in mergedYs) {
            val cells = listOf(
                (if (rtlDoc) rrows else lrows).find { r -> tol(r.y, y) },
                (if (rtlDoc) lrows else rrows).find { r -> tol(r.y, y) })
            for (c in cells) if (c != null) out.add(RebuiltLine(c.text, page, y, c.x0, c.x1, 0, 0))
        }
        return PageLinesResult(out, 2, true)
    }
    // sidebar layout: bands cut by full-width rows
    var band = 0
    var bandL = mutableListOf<PdfItem>(); var bandR = mutableListOf<PdfItem>()
    fun flush() {
        val ls = rowsFromItems(bandL, rtlDoc); val rs = rowsFromItems(bandR, rtlDoc)
        // wider column first, sidebar after, except RTL where right column first
        val lw = maxOf(0.0, ls.maxOfOrNull { it.x1 - it.x0 } ?: 0.0)
        val rw = maxOf(0.0, rs.maxOfOrNull { it.x1 - it.x0 } ?: 0.0)
        val first = if (rtlDoc) 'R' else if (lw >= rw) 'L' else 'R'
        val order = if (first == 'L') listOf(ls, rs) else listOf(rs, ls)
        order.forEachIndexed { ci, rows2 -> rows2.forEach { r -> out.add(RebuiltLine(r.text, page, r.y, r.x0, r.x1, ci + 1, band)) } }
        bandL = mutableListOf(); bandR = mutableListOf(); band++
    }
    rowsAll.forEachIndexed { k2, r ->
        val s = sides[k2]
        if (s.X.isNotEmpty() || (s.L.isNotEmpty() && s.R.isNotEmpty() && s.R.minOf { it.x } - s.L.maxOf { it.x + it.w } < 8)) {
            flush(); out.add(RebuiltLine(r.text, page, r.y, r.x0, r.x1, 0, band)); band++
        } else { bandL.addAll(s.L); bandR.addAll(s.R) }
    }
    flush()
    return PageLinesResult(out, 2, false)
}
