// JS-semantics helpers: makes java.util.regex and Kotlin strings behave like
// JavaScript RegExp/String where the TS source relies on JS semantics.
package app.cvbuilder.importer

import java.util.regex.Pattern
import java.util.regex.Matcher

/** JS whitespace set (String.prototype \s), incl. NBSP, FEFF, U+2028/29. */
private const val JS_WS = "\\u0009-\\u000D\\u0020\\u00A0\\u1680\\u2000-\\u200A\\u2028\\u2029\\u202F\\u205F\\u3000\\uFEFF"
private const val JS_WS_CLASS = "[$JS_WS]"
/** ASCII word boundary (JS \b is ASCII-word based; Java \b is Unicode-aware). */
private const val JS_B = "(?:(?<![A-Za-z0-9_])(?=[A-Za-z0-9_])|(?<=[A-Za-z0-9_])(?![A-Za-z0-9_]))"

class JsRegex(val source: String, flags: String = "") {
    val pattern: Pattern
    val global = flags.contains('g')
    val ignoreCase = flags.contains('i')
    val multiline = flags.contains('m')
    var lastIndex = 0

    init {
        pattern = Pattern.compile(translate(source, multiline), if (ignoreCase) Pattern.CASE_INSENSITIVE or Pattern.UNICODE_CASE else 0)
    }

    companion object {
        /** Translate a JS regex source to a Java Pattern source. */
        fun translate(src: String, multiline: Boolean): String {
            val sb = StringBuilder()
            var i = 0
            var inClass = false
            while (i < src.length) {
                val c = src[i]
                when {
                    c == '\\' && i + 1 < src.length -> {
                        val n = src[i + 1]
                        when (n) {
                            's' -> sb.append(JS_WS_CLASS)
                            'S' -> sb.append("[^$JS_WS]")
                            'b' -> sb.append(JS_B)
                            'B' -> sb.append("(?:(?<![A-Za-z0-9_])(?![A-Za-z0-9_])|(?<=[A-Za-z0-9_])(?=[A-Za-z0-9_]))")
                            'u' -> { // \uXXXX - pass through (Java supports it)
                                sb.append(src.substring(i, minOf(i + 6, src.length))); i += 4
                            }
                            else -> { sb.append(c); sb.append(n) }
                        }
                        i += 2
                    }
                    c == '[' -> { inClass = true; sb.append(c); i++ }
                    c == ']' -> { inClass = false; sb.append(c); i++ }
                    c == '$' && !inClass && !multiline -> { sb.append("\\z"); i++ }
                    else -> { sb.append(c); i++ }
                }
            }
            return sb.toString()
        }
    }

    private fun matcher(s: String) = pattern.matcher(s)

    fun test(s: String): Boolean { val m = matcher(s); return m.find() }

    /** JS regex.exec: full match + groups (null for non-participating), or null. Respects lastIndex for /g. */
    fun exec(s: String): List<String?>? {
        val m = matcher(s)
        val ok = if (global) m.find(lastIndex.coerceIn(0, s.length)) else m.find()
        if (!ok) { lastIndex = 0; return null }
        if (global) lastIndex = m.end()
        val out = ArrayList<String?>(m.groupCount() + 1)
        for (g in 0..m.groupCount()) out.add(m.group(g))
        return out
    }

    /** exec with the match index attached (JS exec result .index). */
    fun execWithIndex(s: String): Pair<Int, List<String?>>? {
        val m = matcher(s)
        val ok = if (global) m.find(lastIndex.coerceIn(0, s.length)) else m.find()
        if (!ok) { lastIndex = 0; return null }
        if (global) lastIndex = m.end()
        val out = ArrayList<String?>(m.groupCount() + 1)
        for (g in 0..m.groupCount()) out.add(m.group(g))
        return m.start() to out
    }
}

fun jsRe(source: String, flags: String = "") = JsRegex(source, flags)

/** JS String.match (no /g): full match + groups, or null. */
fun jsMatch(s: String, re: JsRegex): List<String?>? {
    val m = re.pattern.matcher(s)
    if (!m.find()) return null
    val out = ArrayList<String?>(m.groupCount() + 1)
    for (g in 0..m.groupCount()) out.add(m.group(g))
    return out
}

/** JS String.match with /g: all full matches. */
fun jsMatchAll(s: String, re: JsRegex): List<String> {
    val m = re.pattern.matcher(s)
    val out = ArrayList<String>()
    while (m.find()) out.add(m.group())
    return out
}

/** JS replacement-string substitution: $$ -> $, $& -> match, $1..$99 -> group. */
private fun substitute(repl: String, m: Matcher): String {
    val sb = StringBuilder()
    var i = 0
    while (i < repl.length) {
        val c = repl[i]
        if (c == '$' && i + 1 < repl.length) {
            val n = repl[i + 1]
            when {
                n == '$' -> { sb.append('$'); i += 2 }
                n == '&' -> { sb.append(quote(m.group())); i += 2 }
                n.isDigit() -> {
                    var j = i + 1
                    var num = 0
                    var digits = 0
                    while (j < repl.length && repl[j].isDigit() && digits < 2) { num = num * 10 + (repl[j] - '0'); j++; digits++ }
                    // JS: if two-digit group does not exist, fall back to one digit
                    var g = num; var consumed = digits
                    if (digits == 2 && num > m.groupCount()) { g = num / 10; consumed = 1 }
                    if (g in 1..m.groupCount()) { sb.append(quote(m.group(g) ?: "")); i += 1 + consumed }
                    else { sb.append(c); i++ }
                }
                else -> { sb.append(c); i++ }
            }
        } else { sb.append(c); i++ }
    }
    return sb.toString()
}

private fun quote(s: String): String = Matcher.quoteReplacement(s)

/** JS String.replace (first match) with $ substitution in the replacement. */
fun jsReplace(s: String, re: JsRegex, repl: String): String {
    val m = re.pattern.matcher(s)
    if (!m.find()) return s
    val sb = StringBuffer()
    m.appendReplacement(sb, substitute(repl, m))
    m.appendTail(sb)
    return sb.toString()
}

/** JS String.replace with /g. */
fun jsReplaceAll(s: String, re: JsRegex, repl: String): String {
    val m = re.pattern.matcher(s)
    val sb = StringBuffer()
    while (m.find()) m.appendReplacement(sb, substitute(repl, m))
    m.appendTail(sb)
    return sb.toString()
}

fun jsReplace(s: String, target: String, repl: String): String {
    val i = s.indexOf(target)
    return if (i < 0) s else s.substring(0, i) + repl + s.substring(i + target.length)
}

/** JS String.split(regex) with default limit: drops ALL trailing empty strings;
 *  a zero-width match at the position where the previous match ended is not a split point. */
fun jsSplit(s: String, re: JsRegex): List<String> {
    if (s.isEmpty()) return if (re.test("")) emptyList() else listOf("")
    val m = re.pattern.matcher(s)
    val out = ArrayList<String>()
    var last = 0
    while (m.find()) {
        if (m.start() == last && m.end() == last) continue // zero-width match at last end: skip
        out.add(s.substring(last, m.start()))
        last = m.end()
    }
    out.add(s.substring(last))
    while (out.size > 1 && out.last().isEmpty()) out.removeAt(out.size - 1)
    return out
}

/** JS truthiness. */
fun jsTruthy(v: Any?): Boolean = when (v) {
    null -> false
    is Boolean -> v
    is String -> v.isNotEmpty()
    is Double -> v != 0.0 && !v.isNaN()
    is Int -> v != 0
    is Long -> v != 0L
    else -> true
}

/** JS Array.from(str) / for..of: iterate Unicode code points as strings. */
fun codePoints(s: String): List<String> {
    val out = ArrayList<String>(s.length)
    var i = 0
    while (i < s.length) {
        val cp = s.codePointAt(i)
        out.add(String(Character.toChars(cp)))
        i += Character.charCount(cp)
    }
    return out
}

/** JS Array.prototype.slice with negative index support. */
fun <T> jsSlice(list: List<T>, start: Int, end: Int? = null): List<T> {
    val n = list.size
    val s = if (start < 0) maxOf(0, n + start) else minOf(start, n)
    val e = if (end == null) n else if (end < 0) maxOf(0, n + end) else minOf(end, n)
    return if (e <= s) emptyList() else list.subList(s, e)
}

/** JS String.padStart(2, '0') */
fun jsPadStart(s: String, len: Int, pad: String): String {
    if (s.length >= len) return s
    val sb = StringBuilder()
    while (sb.length + s.length < len) sb.append(pad)
    return sb.substring(0, len - s.length) + s
}

/** JS Number -> String: integer-valued doubles print without ".0". */
fun jsNum(n: Double): String {
    if (n.isNaN()) return "NaN"
    if (n.isInfinite()) return if (n > 0) "Infinity" else "-Infinity"
    return if (n == Math.floor(n) && Math.abs(n) < 1e15) n.toLong().toString() else n.toString()
}

/** JS parseInt-like for simple cases used in the codebase. */
fun jsInt(s: String): Int = s.trim().toInt()

/** JS String.prototype.includes */
fun jsIncludes(s: String, sub: String) = s.contains(sub)
