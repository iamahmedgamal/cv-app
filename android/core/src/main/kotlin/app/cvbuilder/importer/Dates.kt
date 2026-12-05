// Date parsing: ranges, single dates, full dates. Port of src/dates.ts.
package app.cvbuilder.importer

private val monthAlt = DictData.MONTHS.keys.sortedByDescending { it.length }.joinToString("|") { escapeRe(it) }
private val presAlt = DictData.PRESENT_WORDS.sortedByDescending { it.length }.joinToString("|") { escapeRe(it) }

// one date token: MM/YYYY | YYYY-MM | Mon YYYY | YYYY | present words
private val TOKEN = "(?:(?:0?[1-9]|1[0-2])\\s*[/.\\-]\\s*(?:19|20)\\d{2}|(?:19|20)\\d{2}\\s*[/.\\-]\\s*(?:0?[1-9]|1[0-2])(?![\\d/])|(?:${monthAlt})\\.?,?\\s+(?:19|20)\\d{2}|(?:19|20)\\d{2}|(?:${presAlt}))"
private val SEP = "\\s*(?:[-–—−‒→]|to|until|till|إلى|الى|الي|حتى|حتي|à|a|bis|–)\\s*"
val RANGE_RE = jsRe("(${TOKEN})${SEP}(${TOKEN})", "iu")
private val SINGLE_RE = jsRe("(${TOKEN})", "iu")
private val RE_PRES_ONLY = jsRe("^(?:${presAlt})$", "iu")

private val RE_MDY = jsRe("^(0?[1-9]|1[0-2])\\s*[/.\\-]\\s*((?:19|20)\\d{2})$")
private val RE_YMD = jsRe("^((?:19|20)\\d{2})\\s*[/.\\-]\\s*(0?[1-9]|1[0-2])$")
private val RE_MON_Y = jsRe("^(.+?)\\.?,?\\s+((?:19|20)\\d{2})$")
private val RE_YEAR = jsRe("^((?:19|20)\\d{2})$")

data class ParsedToken(val ym: String?, val present: Boolean)

fun parseToken(tok: String): ParsedToken? {
    val t = jsReplaceAll(latinDigits(stripBidi(tok)).trim().lowercase(), jsRe("\\s+", "g"), " ")
    if (RE_PRES_ONLY.test(t)) return ParsedToken(null, true)
    var m = jsMatch(t, RE_MDY); if (m != null) return ParsedToken("${m[2]}-${jsPadStart(m[1]!!, 2, "0")}", false)
    m = jsMatch(t, RE_YMD); if (m != null) return ParsedToken("${m[1]}-${jsPadStart(m[2]!!, 2, "0")}", false)
    m = jsMatch(t, RE_MON_Y); if (m != null && DictData.MONTHS.containsKey(m[1])) return ParsedToken("${m[2]}-${jsPadStart(DictData.MONTHS[m[1]].toString(), 2, "0")}", false)
    m = jsMatch(t, RE_YEAR); if (m != null) return ParsedToken(m[1], false)
    return null
}

data class DateRange(val start: String?, val end: String?, val matched: String, val index: Int)

/** Find a date range ("01/2022 – 06/2024", "2019 - Present", "يناير 2020 حتى الآن") in a line. */
fun findRange(line: String): DateRange? {
    val l = latinDigits(stripBidi(line))
    RANGE_RE.lastIndex = 0
    val r = RANGE_RE.execWithIndex(l)
    if (r != null) {
        val (idx, m) = r
        val a = parseToken(m[1]!!); val b = parseToken(m[2]!!)
        if (a != null && b != null && !a.present) {
            var s = a.ym!!; var e = if (b.present) null else b.ym
            if (e != null && e < s) { val t = s; s = e; e = t } // visual-order extraction swaps the ends of a range in RTL text
            return DateRange(s, e, m[0]!!, idx)
        }
    }
    return null
}

fun findSingleDate(line: String): Triple<String, String, Int>? {
    val l = latinDigits(stripBidi(line))
    SINGLE_RE.lastIndex = 0
    val r = SINGLE_RE.execWithIndex(l) ?: return null
    val (idx, m) = r
    val t = parseToken(m[1]!!)
    if (t == null || t.present || t.ym == null) return null
    return Triple(t.ym, m[0]!!, idx)
}

private val RE_FULL_YMD = jsRe("(\\d{4})[-/.](\\d{1,2})[-/.](\\d{1,2})")
private val RE_FULL_DMY = jsRe("(\\d{1,2})[-/.](\\d{1,2})[-/.](\\d{4})")

/** Full date to ISO yyyy-mm-dd: 21/12/1996, 1996-12-21, 21 December 1996, ٢١/١٢/١٩٩٦. */
fun parseFullDate(s: String): String? {
    val t = latinDigits(stripBidi(s)).lowercase()
    var m = jsMatch(t, RE_FULL_YMD); if (m != null) return iso(jsInt(m[1]!!), jsInt(m[2]!!), jsInt(m[3]!!))
    m = jsMatch(t, RE_FULL_DMY); if (m != null) {
        val a = jsInt(m[1]!!); val b = jsInt(m[2]!!)
        return if (a > 12) iso(jsInt(m[3]!!), b, a) else if (b > 12) iso(jsInt(m[3]!!), a, b) else iso(jsInt(m[3]!!), b, a)
    }
    m = jsMatch(t, jsRe("(\\d{1,2})\\s+(${monthAlt})\\.?,?\\s+(\\d{4})", "iu")); if (m != null) return iso(jsInt(m[3]!!), DictData.MONTHS[m[2]]!!, jsInt(m[1]!!))
    m = jsMatch(t, jsRe("(${monthAlt})\\.?\\s+(\\d{1,2}),?\\s+(\\d{4})", "iu")); if (m != null) return iso(jsInt(m[3]!!), DictData.MONTHS[m[1]]!!, jsInt(m[2]!!))
    return null
}

private fun iso(y: Int, mo: Int, d: Int): String? {
    if (!(y in 1900..2100 && mo in 1..12 && d in 1..31)) return null
    return "$y-${jsPadStart(mo.toString(), 2, "0")}-${jsPadStart(d.toString(), 2, "0")}"
}
