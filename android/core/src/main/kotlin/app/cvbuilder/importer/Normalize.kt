// Text normalisation: bidi controls, Arabic presentation forms, digits, reversed-text repair.
// Port of src/normalize.ts.
package app.cvbuilder.importer

import java.text.Normalizer

private val BIDI_CTRL = jsRe("[\\u200E\\u200F\\u202A-\\u202E\\u2066-\\u2069\\u061C\\uFEFF\\u200B-\\u200D]", "g")
private const val AR_INDIC = "٠١٢٣٤٥٦٧٨٩"
private const val EA_INDIC = "۰۱۲۳۴۵۶۷۸۹"

fun stripBidi(s: String): String = jsReplaceAll(jsReplaceAll(s, BIDI_CTRL, ""), jsRe("\\u0000", "g"), "")

private val RE_AR_EA_DIGIT = jsRe("[٠-٩۰-۹]", "g")

/** Arabic-Indic and Eastern Arabic-Indic digits to Latin digits (for matching). */
fun latinDigits(s: String): String {
    val sb = StringBuilder()
    val m = RE_AR_EA_DIGIT.pattern.matcher(s)
    while (m.find()) {
        val ch = m.group()[0]
        var i = AR_INDIC.indexOf(ch); if (i < 0) i = EA_INDIC.indexOf(ch)
        m.appendReplacement(sb, java.util.regex.Matcher.quoteReplacement(i.toString()))
    }
    m.appendTail(sb)
    return jsReplaceAll(jsReplaceAll(sb.toString(), jsRe("٫", "g"), "."), jsRe("٬", "g"), ",")
}

private val RE_PRES_FORMS = jsRe("[\\uFB50-\\uFDFF\\uFE70-\\uFEFF]")
private val RE_PRES_FORMS_RUN = jsRe("[\\uFB50-\\uFDFF\\uFE70-\\uFEFF]+", "g")
fun hasPresentationForms(s: String): Boolean = RE_PRES_FORMS.test(s)

private fun nfkc(s: String): String = Normalizer.normalize(s, Normalizer.Form.NFKC)

/** Light clean: strip bidi controls, NFKC for presentation forms (lam-alef ligatures etc.), collapse spaces. */
/**
 * Painting-order repairs for RTL lines, twins of repairVisualRtlNeutrals / repairVisualRtlDateLite in
 * src/normalize.ts: a neutral painted at the start edge of an RTL line moves between the Latin run and the Arabic
 * run ("| Orange Egypt" + city -> "Orange Egypt | city"), and a date cell painted with the dash before its year and
 * a month fused to its year is rewritten to the string a human would type.
 */
private val RE_RTL_AR = "[\\u0600-\\u06FF\\u0750-\\u077F\\uFB50-\\uFDFF\\uFE70-\\uFEFF]"
private val RE_LEAD_NEUTRAL = jsRe("^\\s*([|\\u2013\\u2014-])\\s*(.*)$")
private val RE_LAT_THEN_AR = jsRe("^([A-Za-z0-9][A-Za-z0-9 .,&'\\u2019-]*?)\\s*($RE_RTL_AR.*)$")
private val RE_MONTH_DIGITS = jsRe("([\\u0600-\\u06FF\\u0750-\\u077F]{3,})(?=[0-9])", "g")
private val RE_DASH_BEFORE_YEAR = jsRe("([\\u0600-\\u06FF\\u0750-\\u077F]{3,})\\s*([\\u2013\\u2014-])\\s*((?:19|20)[0-9]{2})", "g")
fun repairVisualRtlLine(s: String): String {
    var t = s
    if (jsRe(RE_RTL_AR).pattern.matcher(t).find()) {
        val m = jsMatch(t, RE_LEAD_NEUTRAL)
        if (m != null) {
            val b = jsMatch(m[2] ?: "", RE_LAT_THEN_AR)
            if (b != null) t = (b[1] ?: "").trim() + " " + m[1] + " " + (b[2] ?: "").trim()
        }
        if (jsRe("(?:19|20)[0-9]{2}").pattern.matcher(t).find()) {
            t = jsReplaceAll(t, RE_MONTH_DIGITS, "$1 ")
            t = jsReplaceAll(t, RE_DASH_BEFORE_YEAR, "$1 $3 $2 ")
            t = jsReplaceAll(t, jsRe("[ \\t]+", "g"), " ").trim()
        }
    }
    return t
}

fun cleanLine(s: String): String {
    var t = repairVisualRtlLine(stripBidi(s))
    if (hasPresentationForms(t)) {
        val m = RE_PRES_FORMS_RUN.pattern.matcher(t)
        val sb = StringBuffer()
        while (m.find()) m.appendReplacement(sb, java.util.regex.Matcher.quoteReplacement(nfkc(m.group())))
        m.appendTail(sb)
        t = sb.toString()
    }
    t = jsReplaceAll(jsReplaceAll(t, jsRe("\\u00A0", "g"), " "), jsRe("[ \\t]+", "g"), " ").trim()
    return t
}

private val RE_AR_LETTER = jsRe("[\\u0600-\\u06FF\\u0750-\\u077F\\uFB50-\\uFDFF\\uFE70-\\uFEFF]")
val isArabicLetter = { c: String -> RE_AR_LETTER.test(c) }
private val RE_LETTER = jsRe("\\p{L}", "gu")
fun arabicRatio(s: String): Double {
    val letters = jsMatchAll(s, RE_LETTER)
    if (letters.isEmpty()) return 0.0
    return letters.count { isArabicLetter(it) }.toDouble() / letters.size
}
private val RE_HAS_ARABIC = jsRe("[\\u0600-\\u06FF\\u0750-\\u077F]")
fun hasArabic(s: String): Boolean = RE_HAS_ARABIC.test(s)

/** Reverse a string by code points. */
private fun rev(s: String) = codePoints(s).reversed().joinToString("")

private val RE_LTR_RUN = jsRe("[A-Za-z0-9\\u00C0-\\u024F](?:[A-Za-z0-9\\u00C0-\\u024F.+\\-/@:%#&_,()]| (?=[A-Za-z0-9\\u00C0-\\u024F(]))*", "g")

/** Reverse a visual-order RTL line to logical order, keeping LTR runs (Latin/digits) readable. */
fun reverseVisualLine(s: String): String {
    val r = rev(s)
    val m = RE_LTR_RUN.pattern.matcher(r)
    val sb = StringBuffer()
    while (m.find()) m.appendReplacement(sb, java.util.regex.Matcher.quoteReplacement(rev(m.group())))
    m.appendTail(sb)
    return sb.toString()
}

private val COMMON_AR = listOf("ال", "في", "من", "على", "إلى", "مع", "عن", "ة", "ية", "ات", "ون", "مدير", "مهندس", "خبرة", "جامعة", "شركة", "بكالوريوس", "التعليم", "الخبرة", "المهارات", "اللغات", "العربية", "الإنجليزية", "مصر", "القاهرة", "نبذة", "مهنية", "الدورات", "الشهادات", "المشاريع", "العملية", "إدارة", "عمل", "تطوير", "مبيعات", "حساب", "تجارة", "كلية", "أحمد", "محمد", "خلال", "بنسبة", "عملاء", "العملاء")
private val RE_WORD_SPLIT = jsRe("[\\s،,|:()\\-–]+")
private val RE_ARTICLE = jsRe("^[وبلفك]?ال")
private fun arabicScore(text: String): Int {
    val words = jsSplit(text, RE_WORD_SPLIT).filter { it.isNotEmpty() }
    var sc = 0
    for (w0 in words) {
        val w = nfkc(w0)
        if (!hasArabic(w)) continue
        if (w.startsWith("ال") && w.length > 3) sc += 2
        if (COMMON_AR.contains(w)) sc += 3
        if (RE_ARTICLE.test(w)) sc += 1
    }
    return sc
}

data class ReverseVerdict(val reversed: Boolean, val forward: Int, val backward: Int, val presentationForms: Boolean)

/** Decide whether Arabic lines of a document were extracted in visual (reversed) order. */
fun detectReversedArabic(lines: List<String>): ReverseVerdict {
    val arLines = lines.filter { hasArabic(it) || hasPresentationForms(it) }
    val norm = arLines.map { cleanLine(it) }
    val fwd = norm.sumOf { arabicScore(it) }
    val bwd = norm.sumOf { arabicScore(reverseVisualLine(it)) }
    return ReverseVerdict(bwd > fwd * 1.5 && bwd >= 4, fwd, bwd, lines.any { hasPresentationForms(it) })
}

/** Repair: returns lines in logical order. Only touches lines that contain Arabic. */
fun repairArabicLines(lines: List<String>): Pair<List<String>, ReverseVerdict> {
    val verdict = detectReversedArabic(lines)
    val out = lines.map { l ->
        val c = cleanLine(l)
        if (verdict.reversed && hasArabic(c)) reverseVisualLine(c) else c
    }
    return out to verdict
}

private val RE_PHONE_LINE = jsRe("^(\\+)?(\\d[\\d\\s\\-().]*)(\\+)?$")
private val RE_WS_RUN = jsRe("\\s+")
private val RE_1_3_DIGITS = jsRe("^\\d{1,3}$")

private val RE_LONE_PLUS = jsRe("(^|[\\s\\u2022|\\u00b7,;])\\+(?=$|[\\s\\u2022|\\u00b7,;])")
private val RE_PLUS_RUN = jsRe("(\\+?)(\\d[\\d\\s\\-().]{7,}\\d)", "g")

/**
 * Some PDF text layers draw the "+" of an international number at the far edge of an RTL contact line instead of
 * in front of the digits: "20 100 123 4567 \u2022 a@b.com \u2022 +" or "... \u2022 +\u0627\u0644\u0642\u0627\u0647\u0631\u0629" (seen on an engine-rendered Arabic CV).
 * pdftotext reorders it back, a glyph-level extractor cannot, so the phone loses its plus. Move it in front of the
 * only phone-length digit run on the line. Conservative on purpose: exactly one "+" in the line, that "+" not
 * already followed by a digit, and exactly one digit run of 9-15 digits. Port of src/normalize.ts.
 */
/**
 * Drop a bidi control that sits INSIDE a word, between two letters of the same script (glyph-level extractors emit
 * one there; see the TS twin in src/normalize.ts). Invisible marks like this make a user's copy-paste fail in a form
 * with no visible cause. A mark between two words or between scripts is left alone.
 */
private const val BIDI_MARK_RUN = "[\\u200E\\u200F\\u202A-\\u202E\\u2066-\\u2069]+"
private const val AR_LETTER = "\\u0600-\\u06FF\\u0750-\\u077F\\uFB50-\\uFDFF\\uFE70-\\uFEFF"
private const val LAT_LETTER = "A-Za-z\\u00C0-\\u024F"
fun dropInteriorBidi(s: String): String {
    if (!jsRe("[\\u200E\\u200F\\u202A-\\u202E\\u2066-\\u2069]").pattern.matcher(s).find()) return s
    return jsReplaceAll(
        jsReplaceAll(s, jsRe("(?<=[$AR_LETTER])$BIDI_MARK_RUN(?=[$AR_LETTER])", "g"), ""),
        jsRe("(?<=[$LAT_LETTER])$BIDI_MARK_RUN(?=[$LAT_LETTER])", "g"), "")
}

fun repairStrayPlus(s: String): String {
    val t = stripBidi(s)
    val pluses = ArrayList<Int>()
    val pm = Regex("\\+").toPattern().matcher(t)
    while (pm.find()) pluses.add(pm.start())
    if (pluses.size != 1) return s
    val at = pluses[0]
    val next = if (at + 1 < t.length) t[at + 1].toString() else ""
    if (Regex("[0-9]").containsMatchIn(next)) return s
    val runs = ArrayList<Pair<Int, String>>()
    val rm = Regex("[0-9][0-9\\s\\-().]{7,}[0-9]").toPattern().matcher(t)
    while (rm.find()) runs.add(rm.start() to rm.group())
    if (runs.size != 1) return s
    val (runAt, run) = runs[0]
    val digits = run.replace(Regex("[^0-9]"), "")
    if (digits.length < 9 || digits.length > 15) return s
    val stripped = t.substring(0, at) + t.substring(at + 1)
    val insertAt = if (runAt > at) runAt - 1 else runAt
    return stripped.substring(0, insertAt) + "+" + stripped.substring(insertAt)
}

/**
 * Repair a phone-only line whose groups came out in visual order, as PDF text layers do for an LTR number in an
 * RTL line without isolates: "+4567 123 100 20" -> "+20 100 123 4567". Applied only when the line is nothing but a
 * phone with an international marker and the reversed group order has the shape of a country code (1-3 digits)
 * while the current order does not.
 */
fun repairVisualPhoneLine(s: String): String {
    val t = s.trim()
    if (t.isEmpty() || hasArabic(t)) return s
    val m = jsMatch(t, RE_PHONE_LINE) ?: return s
    val marked = m[1] != null || m[3] != null
    if (!marked) return s
    val toks = jsSplit(m[2]!!.trim(), RE_WS_RUN).filter { it.isNotEmpty() }
    if (toks.size < 2) return s
    val rev = toks.reversed()
    if (!RE_1_3_DIGITS.test(rev[0]) || RE_1_3_DIGITS.test(toks[0])) return s
    return "+" + rev.joinToString(" ")
}
