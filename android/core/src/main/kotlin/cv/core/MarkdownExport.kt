package cv.core

/**
 * Markdown export, canonical output = lane D exportMarkdown (ruled by the architect via Main, 20:42). Built from the document and one CV's
 * visibility, section order and overrides, so hidden sections/items/contact fields never appear. Port of src/export.ts, byte for byte.
 */
object MarkdownExport {
    /** Employer-facing Markdown uses exactly the same visible data as PDF, DOCX and plain text. */
    fun fromResolved(resolved: ResolvedCv): String {
        val lines = CvOutline.of(resolved).filter { it.text.isNotBlank() }.map { line ->
            when (line.kind) {
                CvOutline.Kind.NAME -> "# ${line.text}"
                CvOutline.Kind.SECTION -> "\n## ${line.text}"
                CvOutline.Kind.TITLE -> "### ${line.text}"
                CvOutline.Kind.BULLET -> "- ${line.text}"
                else -> line.text
            }
        }
        return lines.joinToString("\n").trim() + "\n"
    }

    private val EN = mapOf(
        "section.summary" to "Summary", "section.experience" to "Experience", "section.education" to "Education", "section.skills" to "Skills",
        "section.languages" to "Languages", "section.certifications" to "Certifications", "section.projects" to "Projects", "section.courses" to "Courses",
        "section.awards" to "Awards", "section.references" to "References", "present" to "Present", "level.native" to "Native", "level.fluent" to "Fluent",
        "level.advanced" to "Advanced", "level.intermediate" to "Intermediate", "level.basic" to "Basic", "level.expert" to "Expert",
    )
    private val DEFAULT_ORDER = listOf("summary", "experience", "education", "skills", "languages", "certifications", "projects", "courses", "awards", "references")

    fun export(doc: CvDocument, cvId: String? = null, locale: String? = null, strings: Map<String, String>? = null): String {
        val p = doc.profile
        val cv = cvId?.let { id -> doc.cvs.firstOrNull { it.id == id } ?: error("cv_not_found") }
        val loc = locale?.takeIf { it.isNotEmpty() } ?: cv?.locale
        fun S(k: String) = strings?.get(k) ?: EN[k] ?: k
        fun hidden(path: String) = cv?.fields?.get(path).let { it != null && (it.visible == false || it.display == "hidden") }
        fun t(x: LText?, path: String? = null): String { val o = if (path != null) cv?.overrides?.get(path) else null; return JsonResumeExport.pick(o ?: x, loc) ?: "" }
        val pe = p.personal; val L = ArrayList<String>()
        t(pe.fullName, "personal.fullName").let { if (it.isNotEmpty()) { L.add("# $it"); L.add("") } }
        t(pe.headline, "personal.headline").let { if (it.isNotEmpty()) { L.add(it); L.add("") } }
        val place = listOf(t(pe.city), t(pe.country)).filter { it.isNotEmpty() }.joinToString(", ")
        val c = listOf(if (hidden("personal.email")) "" else pe.email ?: "", if (hidden("personal.phone")) "" else pe.phone ?: "",
            if (hidden("personal.city")) "" else place) + pe.links.map { it.url }
        c.filter { it.isNotEmpty() }.let { if (it.isNotEmpty()) { L.add(it.joinToString(" | ")); L.add("") } }
        val sens = listOf("birthDate" to pe.birthDate, "nationality" to null, "maritalStatus" to pe.maritalStatus, "militaryStatus" to pe.militaryStatus, "drivingLicense" to null)
        for ((key, str) in sens) {
            val on = cv != null && cv.fields["personal.$key"]?.visible == true
            if (!on) continue
            val lt = when (key) { "nationality" -> pe.nationality; "drivingLicense" -> pe.drivingLicense; else -> null }
            if (str == null && lt == null) continue
            val v = if (lt != null) t(lt) else str!!
            if (v.isNotEmpty()) L.add("- $key: $v")
        }
        if (L.isNotEmpty() && L.last() != "") L.add("")
        val order = if (cv != null) cv.sections.filter { it.visible }.sortedBy { it.order }.map { it.kind } else DEFAULT_ORDER
        fun range(s: String?, e: String?) = if (s.isNullOrEmpty()) "" else "$s - ${e ?: S("present")}"
        for (kind in order) {
            if (kind == "summary") { val s = t(p.summary, "summary"); if (s.isNotEmpty()) { L.add("## " + S("section.summary")); L.add(""); L.add(s); L.add("") }; continue }
            val all = p.items(kind)
            val ids = cv?.sections?.firstOrNull { it.kind == kind }?.itemIds
            val picked = if (ids != null) ids.mapNotNull { id -> all.firstOrNull { it.id == id } } else all
            val items = picked.filter { !hidden("$kind.${it.id}") }
            if (items.isEmpty()) continue
            L.add("## " + S("section.$kind")); L.add("")
            when (kind) {
                "experience" -> for (e in items.map { it as Experience }) {
                    L.add("### " + listOf(t(e.title), t(e.company)).filter { it.isNotEmpty() }.joinToString(" | "))
                    val m = listOf(range(e.start, e.end), t(e.location)).filter { it.isNotEmpty() }.joinToString(" | "); if (m.isNotEmpty()) L.add(m)
                    L.add("")
                    for (b in e.bullets) { val x = t(b.text, "experience.${e.id}.bullets.${b.id}"); if (x.isNotEmpty()) L.add("- $x") }
                    if (e.bullets.isNotEmpty()) L.add("")
                }
                "education" -> for (e in items.map { it as Education }) {
                    L.add("### " + listOf(t(e.degree), t(e.field)).filter { it.isNotEmpty() }.joinToString(" | "))
                    val m = listOf(t(e.school), range(e.start, e.end)).filter { it.isNotEmpty() }.joinToString(" | "); if (m.isNotEmpty()) L.add(m)
                    if (t(e.grade).isNotEmpty()) L.add(t(e.grade)); if (t(e.details).isNotEmpty()) L.add(t(e.details))
                    L.add("")
                }
                "skills" -> {
                    val by = LinkedHashMap<String, MutableList<String>>()
                    for (s in items.map { it as Skill }) by.getOrPut(t(s.group)) { ArrayList() }.add(t(s.name) + (s.level?.takeIf { it.isNotEmpty() }?.let { " (${S("level.$it")})" } ?: ""))
                    for ((g, ns) in by) L.add(if (g.isNotEmpty()) "- $g: ${ns.joinToString(", ")}" else "- ${ns.joinToString(", ")}")
                    L.add("")
                }
                "languages" -> { for (l in items.map { it as Language }) L.add("- " + listOf(t(l.name), l.level?.takeIf { it.isNotEmpty() }?.let { S("level.$it") } ?: "", l.cefr ?: "").filter { it.isNotEmpty() }.joinToString(" | ")); L.add("") }
                "certifications", "courses", "awards" -> {
                    for (c0 in items) {
                        val issuer = t(c0.lt("issuer")).ifEmpty { t(c0.lt("provider")) }
                        val url = (c0 as? Certification)?.url ?: ""
                        L.add("- " + listOf(t(c0.lt("name")), issuer, c0.date("date") ?: "", url).filter { it.isNotEmpty() }.joinToString(" | "))
                    }
                    L.add("")
                }
                "projects" -> for (x in items.map { it as Project }) {
                    L.add("### " + t(x.name))
                    val m = listOf(range(x.start, x.end?.takeIf { it.isNotEmpty() }), x.url ?: "").filter { it.isNotEmpty() }.joinToString(" | ")
                    if (m.isNotEmpty() && (!x.start.isNullOrEmpty() || !x.url.isNullOrEmpty())) L.add(m)
                    if (t(x.description).isNotEmpty()) { L.add(""); L.add(t(x.description)) }
                    L.add("")
                }
                "references" -> { for (r in items.map { it as Reference }) L.add("- " + listOf(t(r.name), t(r.role), r.contact ?: "").filter { it.isNotEmpty() }.joinToString(" | ")); L.add("") }
            }
        }
        return L.joinToString("\n").replace(Regex("\n{3,}"), "\n\n").trimEnd() + "\n"
    }
}
