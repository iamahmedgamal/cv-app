package cv.core

/**
 * Small ICU MessageFormat subset used by the catalogs: {name}, {name, plural, zero{..} one{..} two{..} few{..} many{..} other{..} =N{..}} with # for the number.
 * Plural categories follow CLDR for Arabic (zero/one/two/few/many/other), and one/other for the rest. Pure Kotlin so it is unit tested on the JVM.
 */
object IcuFormat {
    fun category(lang: String, n: Long): String = when (lang) {
        "ar" -> when {
            n == 0L -> "zero"; n == 1L -> "one"; n == 2L -> "two"
            n % 100 in 3..10 -> "few"; n % 100 in 11..99 -> "many"; else -> "other"
        }
        "fa", "en", "fr", "de", "es", "tr", "ur" -> if (n == 1L || (lang == "fr" && n == 0L) || (lang == "fa" && n == 0L)) "one" else "other"
        else -> if (n == 1L) "one" else "other"
    }

    /** Positional [positional] args fill any named placeholder not in [named] (first positional value, then the next, in order of appearance). */
    fun format(template: String, lang: String, named: Map<String, Any> = emptyMap(), positional: List<Any> = emptyList()): String {
        val state = intArrayOf(0)
        return render(template, lang, named, positional, state, null)
    }

    private fun render(t: String, lang: String, named: Map<String, Any>, pos: List<Any>, state: IntArray, hash: String?): String {
        val sb = StringBuilder(); var i = 0
        while (i < t.length) {
            val c = t[i]
            if (c == '#' && hash != null) { sb.append(hash); i++; continue }
            if (c != '{') { sb.append(c); i++; continue }
            val end = matching(t, i)
            if (end < 0) { sb.append(t.substring(i)); break }
            val body = t.substring(i + 1, end)
            sb.append(placeholder(body, lang, named, pos, state))
            i = end + 1
        }
        return sb.toString()
    }

    private fun matching(t: String, start: Int): Int {
        var d = 0
        for (k in start until t.length) { if (t[k] == '{') d++ else if (t[k] == '}') { d--; if (d == 0) return k } }
        return -1
    }

    private fun value(name: String, named: Map<String, Any>, pos: List<Any>, state: IntArray): Any? {
        named[name]?.let { return it }
        name.toIntOrNull()?.let { return pos.getOrNull(it) }
        return pos.getOrNull(state[0]++)
    }

    private fun placeholder(body: String, lang: String, named: Map<String, Any>, pos: List<Any>, state: IntArray): String {
        val p1 = body.indexOf(',')
        if (p1 < 0) return value(body.trim(), named, pos, state)?.toString() ?: "{${body.trim()}}"
        val name = body.substring(0, p1).trim()
        val rest = body.substring(p1 + 1)
        val p2 = rest.indexOf(',')
        val kind = (if (p2 < 0) rest else rest.substring(0, p2)).trim()
        if (kind != "plural" || p2 < 0) return "{$body}"
        val n = (value(name, named, pos, state) as? Number)?.toLong() ?: return "{$body}"
        val forms = LinkedHashMap<String, String>()
        val s = rest.substring(p2 + 1); var i = 0
        while (i < s.length) {
            if (s[i].isWhitespace()) { i++; continue }
            val b = s.indexOf('{', i); if (b < 0) break
            val key = s.substring(i, b).trim(); val e = matching(s, b); if (e < 0) break
            forms[key] = s.substring(b + 1, e); i = e + 1
        }
        val chosen = forms["=$n"] ?: forms[category(lang, n)] ?: forms["other"] ?: return ""
        return render(chosen, lang, named, pos, state, n.toString())
    }
}
