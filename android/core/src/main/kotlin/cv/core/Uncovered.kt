package cv.core

import java.nio.ByteBuffer
import kotlinx.serialization.json.*

/**
 * Characters no bundled PDF font covers (they render as a missing glyph). Port of uncoveredChars in engine v26 (engine.mjs):
 * cmap formats 4 and 12 of the bundle fonts, ignorable set, walk over header and sections only.
 * A warning for the UI; export is never blocked and text is never changed.
 */
class FontCoverage(fonts: List<ByteArray>) {
    private val ranges: List<List<LongArray>> = fonts.map { parse(it) }

    fun covered(cp: Int): Boolean { val c = cp.toLong(); return ranges.any { rs -> rs.any { c >= it[0] && c <= it[1] } } }

    private fun parse(b: ByteArray): List<LongArray> {
        val bb = ByteBuffer.wrap(b) // big-endian
        fun u16(o: Int) = bb.getShort(o).toInt() and 0xffff
        fun u32(o: Int) = bb.getInt(o).toLong() and 0xffffffffL
        val n = u16(4); var cm = 0
        for (i in 0 until n) {
            val tag = String(b, 12 + i * 16, 4, Charsets.ISO_8859_1)
            if (tag == "cmap") cm = u32(12 + i * 16 + 8).toInt()
        }
        val out = ArrayList<LongArray>()
        val nt = u16(cm + 2)
        for (i in 0 until nt) {
            val off = cm + u32(cm + 4 + i * 8 + 4).toInt()
            when (u16(off)) {
                4 -> { val sc = u16(off + 6) / 2; val e = off + 14; val st = e + sc * 2 + 2
                    for (k in 0 until sc) out.add(longArrayOf(u16(st + k * 2).toLong(), u16(e + k * 2).toLong())) }
                12 -> { val g = u32(off + 12).toInt()
                    for (k in 0 until g) out.add(longArrayOf(u32(off + 16 + k * 12), u32(off + 20 + k * 12))) }
            }
        }
        return out
    }
}

object Uncovered {
    private fun ignorable(cp: Int) = cp <= 0x20 || (cp in 0x7f..0xa0) || cp == 0xad || (cp in 0x200b..0x200f) ||
        (cp in 0x202a..0x202e) || (cp in 0x2060..0x206f) || (cp in 0xfe00..0xfe0f) || cp == 0xfeff || cp == 0x640

    /** [resolved] is the resolved CV as JSON; only header and sections are walked, as in the engine. */
    fun find(resolved: JsonObject, cov: FontCoverage): List<String> {
        val out = LinkedHashSet<String>()
        fun walk(e: JsonElement?) {
            when (e) {
                is JsonPrimitive -> if (e.isString) { var i = 0; val s = e.content
                    while (i < s.length) { val cp = s.codePointAt(i); i += Character.charCount(cp)
                        if (!ignorable(cp) && !cov.covered(cp)) out.add(String(Character.toChars(cp))) } }
                is JsonObject -> e.values.forEach { walk(it) }
                is JsonArray -> e.forEach { walk(it) }
                else -> {}
            }
        }
        walk(resolved["header"]); walk(resolved["sections"])
        return out.toList()
    }
}
