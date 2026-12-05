package cv.core

/**
 * "What an ATS sees": the CV as one column of plain text in reading order, built from the resolved CV data itself (never from a picture
 * of the page). Hidden sections and fields are already absent. A view only, not a score.
 */
object AtsView {
    private val MARKS = Regex("[\u2066-\u2069\u200E\u200F\u202A-\u202E\u061C]")
    private fun runs(r: List<Run>) = r.joinToString("") { it.text }.replace(MARKS, "").trim()
    fun lines(r: ResolvedCv): List<String> {
        val out = ArrayList<String>()
        runs(r.header.name).takeIf { it.isNotEmpty() }?.let { out.add(it) }
        r.header.headline?.let { runs(it) }?.takeIf { it.isNotEmpty() }?.let { out.add(it) }
        for (c in r.header.contacts) runs(c.runs).takeIf { it.isNotEmpty() }?.let { out.add(it) }
        for (s in r.sections) {
            out.add(""); out.add(s.title.text.replace(MARKS, "").trim())
            for (item in s.items) for (l in item.lines) runs(l.runs).takeIf { it.isNotEmpty() }?.let { out.add(it) }
        }
        return out
    }
    fun text(r: ResolvedCv) = lines(r).joinToString("\n").trim() + "\n"
}
