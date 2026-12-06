package cv.core

/**
 * "What an ATS sees": the CV as one column of plain text in reading order, built from the resolved CV data itself (never
 * from a picture of the page). Hidden sections and fields are already absent. A view only, not a score.
 *
 * The lines are [CvOutline]'s, which is also what the plain-text and DOCX exports write, so the screen cannot describe a
 * different document from the one the user sends. That matters where the two used to disagree: a skill section shows
 * the joined keyword line a screener receives, not one line per tag.
 */
object AtsView {
    fun lines(r: ResolvedCv): List<String> {
        val out = ArrayList<String>()
        for (l in CvOutline.of(r)) {
            if (l.text.isEmpty()) continue
            if (l.kind == CvOutline.Kind.SECTION) out.add("")
            out.add(l.text)
        }
        return out
    }

    fun text(r: ResolvedCv) = lines(r).joinToString("\n").trim() + "\n"
}
