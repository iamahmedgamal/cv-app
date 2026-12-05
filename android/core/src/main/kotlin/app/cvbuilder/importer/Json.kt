// Dependency-free JSON parser and canonical serializer.
// Dynamic tree: Map<String,Any?> (LinkedHashMap, insertion order), List<Any?>, String, Double/Int, Boolean, null.
// Canonical output: keys sorted lexicographically, integer-valued numbers without ".0".
package app.cvbuilder.importer

object Json {
    fun parse(s: String): Any? {
        val p = Parser(s)
        p.ws()
        val v = p.value()
        p.ws()
        if (!p.atEnd()) throw IllegalArgumentException("trailing characters at ${p.pos}")
        return v
    }

    /** Deterministic serialization: object keys sorted, numbers via jsNum. */
    fun canonical(v: Any?): String {
        val sb = StringBuilder()
        write(sb, v)
        return sb.toString()
    }

    private fun write(sb: StringBuilder, v: Any?) {
        when (v) {
            null -> sb.append("null")
            is Boolean -> sb.append(if (v) "true" else "false")
            is Double -> sb.append(jsNum(v))
            is Float -> sb.append(jsNum(v.toDouble()))
            is Int -> sb.append(v)
            is Long -> sb.append(v)
            is String -> str(sb, v)
            is Map<*, *> -> {
                sb.append('{')
                val keys = v.keys.map { it as String }.sorted()
                var first = true
                for (k in keys) {
                    if (!first) sb.append(',')
                    first = false
                    str(sb, k); sb.append(':'); write(sb, v[k])
                }
                sb.append('}')
            }
            is List<*> -> {
                sb.append('[')
                var first = true
                for (e in v) {
                    if (!first) sb.append(',')
                    first = false
                    write(sb, e)
                }
                sb.append(']')
            }
            else -> throw IllegalArgumentException("cannot serialize ${v.javaClass}")
        }
    }

    private fun str(sb: StringBuilder, s: String) {
        sb.append('"')
        for (c in s) {
            when (c) {
                '"' -> sb.append("\\\"")
                '\\' -> sb.append("\\\\")
                '\n' -> sb.append("\\n")
                '\r' -> sb.append("\\r")
                '\t' -> sb.append("\\t")
                '\b' -> sb.append("\\b")
                '\u000C' -> sb.append("\\f")
                else -> if (c < ' ') sb.append("\\u%04x".format(c.code)) else sb.append(c)
            }
        }
        sb.append('"')
    }

    private class Parser(val s: String) {
        var pos = 0
        fun atEnd() = pos >= s.length
        fun ws() { while (pos < s.length && s[pos] in " \t\n\r") pos++ }
        fun peek() = if (pos < s.length) s[pos] else '�'
        fun value(): Any? = when (peek()) {
            '{' -> obj()
            '[' -> arr()
            '"' -> str()
            't' -> { expect("true"); true }
            'f' -> { expect("false"); false }
            'n' -> { expect("null"); null }
            else -> num()
        }
        fun expect(w: String) { if (!s.startsWith(w, pos)) throw IllegalArgumentException("expected $w at $pos"); pos += w.length }
        fun obj(): Map<String, Any?> {
            pos++
            val m = LinkedHashMap<String, Any?>()
            ws()
            if (peek() == '}') { pos++; return m }
            while (true) {
                ws()
                val k = str()
                ws()
                if (peek() != ':') throw IllegalArgumentException("expected : at $pos")
                pos++
                ws()
                m[k] = value()
                ws()
                when (peek()) { ',' -> pos++; '}' -> { pos++; return m } else -> throw IllegalArgumentException("expected , or } at $pos") }
            }
        }
        fun arr(): List<Any?> {
            pos++
            val l = ArrayList<Any?>()
            ws()
            if (peek() == ']') { pos++; return l }
            while (true) {
                ws()
                l.add(value())
                ws()
                when (peek()) { ',' -> pos++; ']' -> { pos++; return l } else -> throw IllegalArgumentException("expected , or ] at $pos") }
            }
        }
        fun str(): String {
            if (peek() != '"') throw IllegalArgumentException("expected string at $pos")
            pos++
            val sb = StringBuilder()
            while (true) {
                if (pos >= s.length) throw IllegalArgumentException("unterminated string")
                val c = s[pos++]
                when (c) {
                    '"' -> return sb.toString()
                    '\\' -> {
                        val e = s[pos++]
                        when (e) {
                            '"' -> sb.append('"'); '\\' -> sb.append('\\'); '/' -> sb.append('/')
                            'n' -> sb.append('\n'); 't' -> sb.append('\t'); 'r' -> sb.append('\r')
                            'b' -> sb.append('\b'); 'f' -> sb.append('')
                            'u' -> { sb.append(s.substring(pos, pos + 4).toInt(16).toChar()); pos += 4 }
                            else -> throw IllegalArgumentException("bad escape \\$e at $pos")
                        }
                    }
                    else -> sb.append(c)
                }
            }
        }
        fun num(): Double {
            val start = pos
            if (peek() == '-') pos++
            while (pos < s.length && (s[pos].isDigit() || s[pos] in ".eE+-")) pos++
            return s.substring(start, pos).toDouble()
        }
    }
}

@Suppress("UNCHECKED_CAST")
fun Any?.asMap(): Map<String, Any?> = this as Map<String, Any?>
@Suppress("UNCHECKED_CAST")
fun Any?.asList(): List<Any?> = this as List<Any?>
fun Any?.asStr(): String? = this as? String
fun Any?.asDouble(): Double? = when (this) { is Double -> this; is Int -> toDouble(); is Long -> toDouble(); else -> null }
