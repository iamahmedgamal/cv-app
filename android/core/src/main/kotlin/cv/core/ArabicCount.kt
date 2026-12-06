package cv.core

/**
 * The web's utils/arPlural.js arCount, in one place: 1 and 2 have their own forms, 3 to 10 the plural, 11 and up
 * the singular accusative, and the digits stay Latin. Family and global search both count things for a reader, so
 * both go through here rather than each carrying its own copy of the rule.
 */
object ArabicCount {
    data class Forms(val zero: String? = null, val one: String, val two: String, val few: String, val many: String)

    fun of(n: Int, forms: Forms): String {
        val count = Math.abs(n)
        if (count == 0) return forms.zero ?: "0 ${forms.many}"
        if (count == 1) return forms.one
        if (count == 2) return forms.two
        val word = if (count <= 10) forms.few else forms.many
        return "$count $word"
    }
}
