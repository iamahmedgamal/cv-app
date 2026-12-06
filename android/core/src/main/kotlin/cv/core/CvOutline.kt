package cv.core

/**
 * A CV as ordered lines, each with the role it plays, independent of any page or look.
 *
 * This is the one source the machine-readable exports read (plain text, DOCX), so they cannot drift from each other,
 * and it reproduces the line rules the renderer prints rather than inventing its own: a pure tag section is one joined
 * keyword line per group, never one line per tag, and a group's label is its own line ending in a colon.
 * [Resolver.expectedLines] is the same walk for the PDF text layer, and `CorpusTest` already holds that to the corpus
 * goldens, so this outline is held to the same lines by `CvOutlineTest`.
 *
 * The text is the resolved model's own text: harakat and direction survive, and only the bidi controls a renderer adds
 * are removed. A writer that needs one paragraph per line skips the lines whose text is empty.
 */
object CvOutline {
    /** What the line is for. A writer decides the shape: [TITLE] is a heading, [BULLET] a list item, [META] a quiet line. */
    enum class Kind { NAME, HEADLINE, CONTACT, SECTION, TITLE, SUBTITLE, DATE, META, BODY, BULLET, TAGLINE, GROUPLABEL }

    /**
     * One line.
     *
     * [text] is what a reader and a screening system see: the runs joined, with no bidi control in it. [runs] is the
     * same content with the model's own direction and isolation kept, for a writer that has to reproduce the page's
     * bidi: the renderer isolates a Latin term or a number so the line's direction cannot reorder it, and a writer that
     * drops that isolation prints "%25" where the page prints "25%".
     */
    data class Line(val kind: Kind, val text: String, val runs: List<Run> = emptyList())

    private val BIDI = Regex("[\u2066-\u2069\u200E\u200F\u202A-\u202E\u061C]")
    private const val JOIN = "  ·  "

    private fun text(runs: List<Run>) = runs.joinToString("") { it.text }.replace(BIDI, "").trim()

    private fun line(kind: Kind, runs: List<Run>) = Line(kind, text(runs), runs)

    private fun kind(role: String) = when (role) {
        "title" -> Kind.TITLE
        "subtitle" -> Kind.SUBTITLE
        "date" -> Kind.DATE
        "meta" -> Kind.META
        "bullet" -> Kind.BULLET
        "tag" -> Kind.TAGLINE
        else -> Kind.BODY
    }

    /** The join between two tags is its own neutral run, so a writer reproduces the separator the page prints. */
    private fun joined(parts: List<List<Run>>): List<Run> {
        val out = ArrayList<Run>()
        for ((ix, runs) in parts.withIndex()) {
            if (ix > 0) out.add(Run(JOIN, "ltr", "text"))
            out.addAll(runs)
        }
        return out
    }

    fun of(r: ResolvedCv): List<Line> {
        val out = ArrayList<Line>()
        out.add(line(Kind.NAME, r.header.name))
        r.header.headline?.let { out.add(line(Kind.HEADLINE, it)) }
        for (c in r.header.contacts) out.add(line(Kind.CONTACT, c.runs))
        for (s in r.sections) {
            out.add(line(Kind.SECTION, listOf(s.title)))
            val tags = s.items.isNotEmpty() && s.items.all { it.lines.size == 1 && it.lines[0].role == "tag" }
            if (tags) {
                fun tagRuns(i: ResolvedItem) = i.lines[0].runs
                fun groupRuns(i: ResolvedItem) = i.lines[0].group
                val ungrouped = s.items.filter { groupRuns(it) == null }
                if (ungrouped.isNotEmpty()) out.add(line(Kind.TAGLINE, joined(ungrouped.map { tagRuns(it) })))
                // A label opens a group that runs until the next label line, so a label that comes back later opens a
                // second group and prints again (contracts v1.0.63, corpus case 12: A, B, A).
                val groups = ArrayList<Pair<List<Run>, ArrayList<ResolvedItem>>>()
                for (i in s.items) {
                    val g = groupRuns(i) ?: continue
                    if (groups.isEmpty() || text(groups.last().first) != text(g)) groups.add(g to ArrayList())
                    groups.last().second.add(i)
                }
                for ((g, items) in groups) {
                    out.add(line(Kind.GROUPLABEL, g + Run(":", g.lastOrNull()?.dir ?: "rtl", "text")))
                    out.add(line(Kind.TAGLINE, joined(items.map { tagRuns(it) })))
                }
            } else for (i in s.items) for (ln in i.lines) out.add(line(kind(ln.role), ln.runs))
        }
        return out
    }
}
