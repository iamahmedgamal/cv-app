package app.cvbuilder.importer

/** Reject only an entire isolated printed page marker, never a substring of a fact. */
object PaginationMarker {
    private val digits = "[0-9٠-٩۰-۹]{1,6}"
    private val pattern = Regex("^(?:page[ \\t]+($digits)[ \\t]+of[ \\t]+($digits)|page[ \\t]+($digits)[ \\t]*/[ \\t]*($digits)|(?:ال)?صفحة[ \\t]*($digits)[ \\t]*(?:من|/)[ \\t]*($digits))$", RegexOption.IGNORE_CASE)
    private val bidi = Regex("[\\u200B-\\u200F\\u202A-\\u202E\\u2066-\\u2069\\uFEFF]")
    private val list = Regex("^[•·▪◦‣∙*+\\-–—][ \\t]*")
    private fun number(s: String) = s.map { c -> when (c) {
        in '٠'..'٩' -> '0' + (c - '٠')
        in '۰'..'۹' -> '0' + (c - '۰')
        else -> c
    } }.joinToString("").toIntOrNull()
    fun isMarker(value: String): Boolean {
        if ('\r' in value || '\n' in value) return false
        val cleaned = value.replace(bidi, "").replace('\u00a0', ' ').trim().replace(list, "")
        val nums = pattern.matchEntire(cleaned)?.groupValues?.drop(1)?.filter { it.isNotEmpty() }?.map(::number) ?: return false
        val page = nums.getOrNull(0) ?: return false
        val total = nums.getOrNull(1) ?: return false
        return page >= 1 && total >= page
    }
    fun withoutMarkers(value: String): String =
        Regex("([^\\r\\n]*)(\\r\\n|\\n|\\r|$)").findAll(value).filterNot { isMarker(it.groupValues[1]) }.joinToString("") { it.value }
}
