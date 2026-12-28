package cv.core

import java.time.LocalDate
import java.time.format.DateTimeFormatter
import java.util.Locale
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.jsonPrimitive

/** Port of contracts/reference/resolve.mjs. The reference defines the semantics; do not "improve" without a contract bump. */
data class LocaleInfo(val code: String, val dir: String, val script: String, val tier: Int, val digits: String? = null, val name: String? = null)

/** Catalog lookup. `get(locale)` returns null when no catalog exists for that locale. */
class Catalogs(private val byLocale: Map<String, Map<String, String>>) {
    fun get(locale: String): Map<String, String>? = byLocale[locale]
    companion object { const val FALLBACK = "en" }
}

object Resolver {
    private val SENSITIVE_PRESETS: Map<String, Map<String, Boolean>> = mapOf(
        "fresh-graduate" to mapOf("photo" to false, "birthDate" to false, "militaryStatus" to true, "drivingLicense" to false),
        "experienced" to mapOf("photo" to false),
        "service-worker" to mapOf(
            "photo" to true, "birthDate" to true, "maritalStatus" to true, "militaryStatus" to true,
            "nationality" to true, "drivingLicense" to true,
        ),
        "international" to emptyMap(), "no-personal-data" to emptyMap(), "custom" to emptyMap(),
    )
    private val DIGITS = mapOf("arabic-indic" to "٠١٢٣٤٥٦٧٨٩", "eastern-arabic-indic" to "۰۱۲۳۴۵۶۷۸۹")
    private val RTL_RE = Regex("[\\u0590-\\u08FF\\uFB1D-\\uFDFF\\uFE70-\\uFEFF]")
    private val LATIN_RE = Regex("[A-Za-z]")
    // v1.0.4: a Latin phrase may end in a number range. Latin phrase (words and numbers joined by spaces, optional parentheses), or a number, or a number range/ratio (3.5/4.0, 2022-2024)
    private const val LAT = "\\(?\\.?[A-Za-z][A-Za-z0-9+#.\\-/&]*\\)?"
    private const val NUM = "\\d+(?:[.,]\\d+)?%?"
    private const val RANGE = "(?:[/\\-\u2013]$NUM)?"
    private val TERM_RE = Regex("$LAT(?: (?:$LAT|$NUM$RANGE))*|$NUM$RANGE")
    private const val EN_DASH = "\u2013"

    fun presetFlag(preset: String?, key: String): Boolean = (SENSITIVE_PRESETS[preset ?: "custom"] ?: emptyMap())[key] == true

    private fun dirOf(text: String, fallback: String): String {
        val rtl = RTL_RE.findAll(text).count()
        val lat = LATIN_RE.findAll(text).count()
        if (rtl == 0 && lat == 0) return fallback
        return if (rtl >= lat) "rtl" else "ltr"
    }

    /**
     * One digit system per document: every digit set the app can meet - ASCII, Arabic-Indic or Eastern Arabic-Indic -
     * becomes the document's own set. A numeral typed in the other system is the same numeral, so it is converted rather
     * than printed beside the rest in a second system, where an Arabic-Indic 5 reads as a zero to a reader expecting 5.
     *
     * An identifier is not a numeral: phone, email and URL runs are built without this call, so a phone number stays
     * dialable and a link stays copyable whatever the document's digit system is.
     */
    private fun toDigits(s: String, digits: String?): String {
        val target = if (digits == null || digits == "latin") "0123456789" else DIGITS[digits] ?: "0123456789"
        if (s.none { it in '0'..'9' || it in '\u0660'..'\u0669' || it in '\u06F0'..'\u06F9' }) return s
        val sb = StringBuilder(s.length)
        for (c in s) sb.append(
            when {
                c in '0'..'9' -> target[c - '0']
                c in '\u0660'..'\u0669' -> target[c - '\u0660']
                c in '\u06F0'..'\u06F9' -> target[c - '\u06F0']
                else -> c
            }
        )
        return sb.toString()
    }

    /** v1.0.42: a date containing RTL letters is one isolated rtl run; otherwise ltr. */
    private fun dateRun(s: String) = run(s, dirOf(s, "ltr"), "date", true)
    private fun run(text: String, dir: String, kind: String, isolate: Boolean = false) =
        Run(text, dir, kind, if (isolate) true else null)

    /** Split text into runs. In an RTL locale, Latin/technical terms and numbers become isolated LTR runs. */
    fun runsOf(text: String, locDir: String, digits: String?, kind: String = "text"): List<Run> {
        if (locDir != "rtl") return listOf(run(toDigits(text, digits), dirOf(text, locDir), kind))
        val runs = ArrayList<Run>()
        var last = 0
        var from = 0
        while (from <= text.length) {
            val m = TERM_RE.find(text, from) ?: break
            // v1.0.1: trailing sentence punctuation belongs to the RTL text, not to the Latin term ("CRM." -> "CRM" + ".")
            val term = m.value.trimEnd('.', '-', '/', '&')
            if (term.isEmpty()) { from = m.range.first + 1; continue }
            // A numeral inside the RTL text takes the document's digit system too, or a page ends up with two systems
            if (m.range.first > last) runs.add(run(toDigits(text.substring(last, m.range.first), digits), "rtl", kind))
            val isNum = term[0] in '0'..'9'
            runs.add(run(if (isNum) toDigits(term, digits) else term, "ltr", if (isNum) "number" else "latin-term", true))
            last = m.range.first + term.length
            from = last
        }
        if (last < text.length) runs.add(run(toDigits(text.substring(last), digits), "rtl", kind))
        return runs.filter { it.text.isNotEmpty() }
    }

    private fun fmtYM(ym: String, fmt: String, locale: String, digits: String?, t: (String) -> String): String {
        val parts = ym.split("-")
        val y = parts[0]
        val m = parts.getOrNull(1)
        val s = if (fmt == "YYYY" || m.isNullOrEmpty()) y
        else if (fmt == "MMM YYYY") {
            t("date.mmm." + m.toInt()) + " " + y
        } else "$m/$y"
        return toDigits(s, digits)
    }

    fun resolve(doc: CvDocument, cvId: String, locales: List<LocaleInfo>, catalogs: Catalogs, asOf: String = "2026-12-04", templateColours: Map<String, String> = emptyMap(), templateColoursB: Map<String, String> = emptyMap()): ResolvedCv {
        val cv = doc.cvs.firstOrNull { it.id == cvId } ?: throw IllegalArgumentException("unknown cv $cvId")
        val p = doc.profile
        val warnings = ArrayList<Warning>()
        val loc = locales.firstOrNull { it.code == cv.locale }
        if (loc == null) warnings.add(Warning("unknown_locale", "cv.locale"))
        val l = cv.locale
        val d = loc?.dir ?: "ltr"
        val en = catalogs.get(Catalogs.FALLBACK) ?: emptyMap()
        var cat = catalogs.get(l)
        if (cat == null) { warnings.add(Warning("missing_catalog", "i18n.$l")); cat = en }
        val catalog: Map<String, String> = cat
        fun t(k: String): String = catalog[k] ?: en[k] ?: k

        // style: defaults first, then CV style keys (existing keys keep their position)
        val style = LinkedHashMap<String, kotlinx.serialization.json.JsonElement>()
        style["margins"] = JsonPrimitive("normal")
        style["dateFormat"] = JsonPrimitive("MMM YYYY")
        style["digits"] = JsonPrimitive(loc?.digits ?: "latin")
        style["photoShape"] = JsonPrimitive("round")
        style["fontSizeScale"] = JsonPrimitive(1)
        // v1.0.48: a look with a signature colour in tokens.templates is the default accent; otherwise ink
        // A look can carry two colours and the variant the page starts on picks which one - the rule the web
        // resolver has always used, so the same CV carries the same colour on the site and on the phone (Muse 2026-12-28).
        val variant = cv.style?.get("variant")?.jsonPrimitive?.contentOrNull ?: "b"
        style["variant"] = JsonPrimitive(variant)
        val lookColour = templateColours[cv.templateId]
        val lookColourB = templateColoursB[cv.templateId]
        style["accent"] = JsonPrimitive((if (variant == "b") (lookColourB ?: lookColour) else lookColour) ?: "#141414")
        cv.style?.forEach { (k, v) -> style[k] = v }
        val digits = style["digits"]!!.jsonPrimitive.contentOrNull
        val dateFormat = style["dateFormat"]!!.jsonPrimitive.contentOrNull ?: "MMM YYYY"
        val preset = SENSITIVE_PRESETS[cv.preset ?: "custom"] ?: emptyMap()
        val fields = cv.fields
        fun visible(path: String, dflt: Boolean) = fields[path]?.visible ?: dflt
        fun display(path: String, dflt: String) = fields[path]?.display ?: dflt
        fun text(lt: LText?, path: String): String? {
            val src = cv.overrides[path] ?: lt ?: return null
            if (src.values.all { it.isBlank() }) return null // all-empty = absent, no warning (v1.0.1)
            var v = src[l] ?: src["und"]
            // Text written in the other language prints as it is instead of vanishing (Muse's decision, 2026-12-28;
            // corpus case 07-en-translation-gap is re-baselined with it). Same rule as the web resolver, so the phone
            // and the site print the same CV.
            if (v == null || v.isBlank()) {
                val other = src[if (l == "ar") "en" else "ar"]
                if (!other.isNullOrBlank()) v = other
            }
            if (v == null || v.isBlank()) { warnings.add(Warning("missing_text", path)); return null }
            return v
        }

        val pr = p.personal
        // header
        val name = text(pr.fullName, "personal.fullName")
        val head = text(pr.headline, "personal.headline")
        val contacts = ArrayList<Contact>()
        if (!pr.email.isNullOrEmpty() && visible("personal.email", true)) contacts.add(Contact(listOf(run(pr.email, "ltr", "email", true))))
        if (!pr.phone.isNullOrEmpty() && visible("personal.phone", true)) contacts.add(Contact(listOf(run(pr.phone, "ltr", "phone", true))))
        val city = if (pr.city != null && visible("personal.city", true)) text(pr.city, "personal.city") else null
        val country = if (pr.country != null && visible("personal.country", true)) text(pr.country, "personal.country") else null
        val where = listOfNotNull(city, country).filter { it.isNotEmpty() }.joinToString(if (l == "ar" || l == "fa" || l == "ur") "، " else ", ")
        if (where.isNotEmpty()) contacts.add(Contact(runsOf(where, d, digits)))
        // An empty link is not a contact: it printed a separator hanging on nothing at the end of the contact line.
        for (link in pr.links) if (!link.url.isNullOrBlank() && visible("personal.links.${link.id}", true)) contacts.add(Contact(listOf(run(link.url, "ltr", "url", true))))
        val showPhoto = visible("personal.photo", preset["photo"] == true) && !pr.photo.isNullOrEmpty()
        val header = Header(
            name = runsOf(name ?: "", d, digits, "name"), contacts = contacts,
            photo = if (showPhoto) pr.photo else null, headline = head?.let { runsOf(it, d, digits) },
        )
        if (name.isNullOrEmpty() || contacts.isEmpty()) warnings.add(Warning("min_content", "header"))

        // personal details (sensitive, opt in)
        val sections = ArrayList<ResolvedSection>()
        val pl = ArrayList<Line>()
        fun addP(label: String, value: String?) {
            if (!value.isNullOrEmpty()) pl.add(Line("meta", listOf(run("$label: ", d, "label")) + runsOf(value, d, digits)))
        }
        fun pv(k: String) = visible("personal.$k", preset[k] == true)
        if (!pr.birthDate.isNullOrEmpty() && pv("birthDate")) {
            val mode = display("personal.birthDate", "date")
            val (y, m, dd) = pr.birthDate.split("-").map { it.toInt() }
            val (ay, am, ad) = asOf.split("-").map { it.toInt() }
            val age = ay - y - (if (am < m || (am == m && ad < dd)) 1 else 0)
            val v = when (mode) {
                "age" -> age.toString(); "year" -> y.toString()
                else -> "${dd.toString().padStart(2, '0')}/${m.toString().padStart(2, '0')}/$y"
            }
            pl.add(Line("meta", listOf(run(t(if (mode == "age") "label.age" else "label.birthDate") + ": ", d, "label"), run(toDigits(v, digits), "ltr", "number", true))))
        }
        if (pr.nationality != null && pv("nationality")) addP(t("label.nationality"), text(pr.nationality, "personal.nationality"))
        if (!pr.maritalStatus.isNullOrEmpty() && pv("maritalStatus")) addP(t("label.marital"), t("marital." + pr.maritalStatus))
        if (!pr.militaryStatus.isNullOrEmpty() && pv("militaryStatus")) addP(t("label.military"), t("military." + pr.militaryStatus))
        if (pr.drivingLicense != null && pv("drivingLicense")) addP(t("label.drivingLicense"), text(pr.drivingLicense, "personal.drivingLicense"))
        if (pl.isNotEmpty()) sections.add(ResolvedSection("personal", "personal", run(t("section.personal"), d, "label"), listOf(ResolvedItem("personal", pl))))

        fun range(s: String?, e: String?, showStart: Boolean = true, showEnd: Boolean = true): Run? {
            if ((s.isNullOrEmpty() && e.isNullOrEmpty()) || (!showStart && !showEnd)) return null
            // Hidden endpoints are not data to be formatted. Keep the normal two-visible-date output unchanged.
            if (!showEnd) return if (s.isNullOrEmpty()) null else dateRun(fmtYM(s, dateFormat, l, digits, ::t))
            if (!showStart) return dateRun(if (e.isNullOrEmpty()) t("label.present") else fmtYM(e, dateFormat, l, digits, ::t))
            val a = if (!s.isNullOrEmpty()) fmtYM(s, dateFormat, l, digits, ::t) else ""
            val b = if (!e.isNullOrEmpty()) fmtYM(e, dateFormat, l, digits, ::t) else t("label.present")
            return dateRun("$a $EN_DASH $b")
        }

        for (sv in cv.sections.sortedBy { it.order }) {
            if (!sv.visible) continue
            val kind = sv.kind
            val rawTitle = if (sv.titleOverride != null) (sv.titleOverride[l] ?: sv.titleOverride["und"])
                else t("section." + (if (kind == "custom") "summary" else kind))
            val title = if (rawTitle.isNullOrEmpty()) sv.id else rawTitle
            val tr = run(title, dirOf(title, d), "label")
            val rawItems = ArrayList<ResolvedItem>()
            if (kind == "summary") {
                val s = text(p.summary, "summary")
                if (!s.isNullOrEmpty()) rawItems.add(ResolvedItem("summary", listOf(Line("body", runsOf(s, d, digits)))))
            } else {
                val arr: List<ProfileItem> = if (kind == "custom") p.custom[sv.id] ?: emptyList() else p.items(kind)
                val pick = if (sv.itemIds != null) sv.itemIds.mapNotNull { id -> arr.firstOrNull { it.id == id } } else arr
                for (it in pick) {
                    if (!visible("$kind.${it.id}", true)) continue
                    fun f(n: String) = visible("$kind.${it.id}.$n", true)
                    fun tx(n: String): String? { val lt = it.lt(n); return if (f(n) && lt != null) text(lt, "$kind.${it.id}.$n") else null }
                    val lines = ArrayList<Line>()
                    fun r(s: String, role: String) { lines.add(Line(role, runsOf(s, d, digits))) }
                    fun join(a: String?, b: String?) = listOfNotNull(a, b).filter { s -> s.isNotEmpty() }.joinToString(" | ")
                    when (kind) {
                        "experience" -> {
                            val e = it as Experience
                            tx("title")?.takeIf { s -> s.isNotEmpty() }?.let { s -> r(s, "title") }
                            val co = join(tx("company"), tx("location")); if (co.isNotEmpty()) r(co, "subtitle")
                            if (f("start") || f("end")) range(e.start, e.end, f("start"), f("end"))?.let { dr -> lines.add(Line("date", listOf(dr))) }
                            for (b in e.bullets) {
                                if (!visible("$kind.${it.id}.bullets.${b.id}", true)) continue
                                val bt = text(b.text, "$kind.${it.id}.bullets.${b.id}")
                                if (!bt.isNullOrEmpty()) r(bt, "bullet")
                            }
                        }
                        "education" -> {
                            val e = it as Education
                            val ti = join(tx("degree"), tx("field")); if (ti.isNotEmpty()) r(ti, "title")
                            val sc = join(tx("school"), tx("location")); if (sc.isNotEmpty()) r(sc, "subtitle")
                            if (f("start") || f("end")) range(e.start, e.end, f("start"), f("end"))?.let { dr -> lines.add(Line("date", listOf(dr))) }
                            tx("grade")?.takeIf { s -> s.isNotEmpty() }?.let { s -> r(t("edu.grade") + ": " + s, "body") }
                            tx("details")?.takeIf { s -> s.isNotEmpty() }?.let { s -> r(s, "body") }
                        }
                        "skills" -> tx("name")?.takeIf { s -> s.isNotEmpty() }?.let { s ->
                            r(s, "tag")
                            // v1.0.44: optional skill group label carried on the tag line
                            if ((it as Skill).group != null) tx("group")?.takeIf { g -> g.isNotEmpty() }?.let { g ->
                                val last = lines[lines.size - 1]; lines[lines.size - 1] = Line(last.role, last.runs, runsOf(g, d, digits))
                            }
                        }
                        "languages" -> {
                            val lg = it as Language
                            val n = tx("name")
                            val mode = display("languages.${it.id}.level", "label")
                            val lv = if (mode == "hidden" || !f("level")) null
                                else if (mode == "cefr" && lg.cefr != null) t("cefr." + lg.cefr)
                                else if (lg.level != null) t("level." + lg.level) else null
                            if (!n.isNullOrEmpty()) {
                                val rs = ArrayList(runsOf(n, d, digits))
                                if (lv != null) { rs.add(run(" $EN_DASH ", d, "text")); rs.add(run(lv, d, "label")) }
                                lines.add(Line("title", rs))
                            }
                        }
                        "custom" -> {
                            tx("heading")?.takeIf { s -> s.isNotEmpty() }?.let { s -> r(s, "title") }
                            tx("body")?.takeIf { s -> s.isNotEmpty() }?.let { s -> r(s, "body") }
                        }
                        else -> {
                            tx("name")?.takeIf { s -> s.isNotEmpty() }?.let { s -> r(s, "title") }
                            val sub = join(tx("issuer"), tx("provider")); if (sub.isNotEmpty()) r(sub, "subtitle")
                            val dv = it.date("date")
                            val dt = if (!dv.isNullOrEmpty() && f("date")) fmtYM(dv, dateFormat, l, digits, ::t) else null
                            if (dt != null) lines.add(Line("date", listOf(dateRun(dt))))
                            val ds = tx("description")?.takeIf { s -> s.isNotEmpty() } ?: tx("details")
                            if (!ds.isNullOrEmpty()) r(ds, "body")
                        }
                    }
                    if (lines.isNotEmpty()) rawItems.add(ResolvedItem(it.id, lines))
                }
            }
            if (rawItems.isEmpty()) { warnings.add(Warning("empty_section_dropped", sv.id)); continue }
            sections.add(ResolvedSection(sv.id, kind, tr, rawItems))
        }
        // v1.0.65: the document's render block goes through untouched, so the engine input carries it as top-level `render`.
        // The resolver never reads or rebuilds it: the stored values are the ones a saved CV renders with.
        return ResolvedCv(1, l, d, cv.page ?: "A4", cv.templateId, JsonObject(style), header, sections, Footer(t("label.page"), t("label.pageOf"), toDigits("0123456789", digits)), warnings, cv.render)
    }

    /** Logical lines a PDF extractor must return (same order as the reference). */
    fun expectedLines(r: ResolvedCv): List<String> {
        fun j(runs: List<Run>) = runs.joinToString("") { it.text }
        val out = ArrayList<String>()
        out.add(j(r.header.name))
        r.header.headline?.let { out.add(j(it)) }
        r.header.contacts.forEach { out.add(j(it.runs)) }
        for (s in r.sections) {
            out.add(s.title.text)
            // v1.0.50: a pure tag section prints ungrouped tags FIRST as one inline keyword line,
            // then each group as a "Label:" line followed by one joined keyword line (reference order).
            val tags = s.items.isNotEmpty() && s.items.all { it.lines.size == 1 && it.lines[0].role == "tag" }
            if (tags) {
                fun gl(it: ResolvedItem) = it.lines[0].group?.let(::j)
                val ungrouped = s.items.filter { gl(it) == null }
                // v1.0.63: per run, not per label. Each label line opens a group that runs until the next label line, so a
                // label that comes back later opens a second group and prints again (case 12: A, B, A).
                val groups = ArrayList<Pair<String, ArrayList<ResolvedItem>>>()
                for (it in s.items) {
                    val g = gl(it) ?: continue
                    if (groups.isEmpty() || groups.last().first != g) groups.add(g to ArrayList())
                    groups.last().second.add(it)
                }
                if (ungrouped.isNotEmpty()) out.add(ungrouped.joinToString("  ·  ") { j(it.lines[0].runs) })
                for (g in groups) { out.add(g.first + ":"); out.add(g.second.joinToString("  ·  ") { j(it.lines[0].runs) }) }
            } else for (i in s.items) for (ln in i.lines) out.add(j(ln.runs))
        }
        // v1.0.63: the PDF text layer carries the unmarked form - the renderer drops combining marks in its projection
        // (engine-pdf/web/project.mjs) because the compiler draws a base+mark cluster as two glyphs no extractor
        // reassembles. The model keeps the marks; these expected lines state what the delivered text layer holds.
        return out.map { stripMarks(it) }
    }

    /** Harakat (U+064B..U+065F, U+0670) removed for the expected text layer only - the model keeps every mark. */
    fun stripMarks(s: String): String = if (s.none { it.code in 0x064B..0x065F || it.code == 0x0670 }) s else s.filterNot { it.code in 0x064B..0x065F || it.code == 0x0670 }
}

/** Effective visibility helpers shared by the editor UI (same rules as the resolver). */
object Visibility {
    fun presetDefault(preset: String?, key: String): Boolean = Resolver.presetFlag(preset, key)

    /** Is `personal.<field>` shown in this CV? Sensitive fields default to hidden unless the preset turns them on. */
    fun personalShown(cv: CvView, field: String): Boolean =
        cv.fields["personal.$field"]?.visible ?: (if (field in SchemaInfo.sensitive) presetDefault(cv.preset, field) else true)

    fun shown(cv: CvView, path: String): Boolean = cv.fields[path]?.visible ?: true
}
