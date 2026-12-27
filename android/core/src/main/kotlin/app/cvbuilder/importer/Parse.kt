// Rule-based CV text parser: lines (logical order) -> import-result. No AI, no network, never invents data.
// Port of src/parse.ts. Dynamic profile tree: LinkedHashMap<String,Any?> (key order = insertion).
package app.cvbuilder.importer

typealias JObj = LinkedHashMap<String, Any?>

data class ParseOptions(val source: String? = null, val locale: String? = null)

private val EMAIL_RE = jsRe("[A-Za-z0-9._%+\\-]+@[A-Za-z0-9.\\-]+\\.[A-Za-z]{2,}")
const val URL_RE_SRC = "(?:https?://|www\\.)[^\\s|،,;]+|(?:[a-z0-9\\-]+\\.)?(?:linkedin|github|gitlab|behance|dribbble|twitter|instagram|facebook|medium|kaggle|x)\\.(?:com|io|co|me)/[^\\s|،,;]+|\\b[a-z0-9\\-]+\\.(?:com|io|dev|me|net|org|app|co)(?:/[^\\s|،,;]*)?"
private val URL_RE = jsRe(URL_RE_SRC, "i")
private val URL_RE_G = jsRe(URL_RE_SRC, "gi")
private val BULLET_RE = jsRe("^\\s*(?:[•●▪■◦·►▸✓✔➢∙●○◆◇✦]|[-–—*]\\s|>\\s)\\s*")
private val TERMINAL = jsRe("[.!?؟۔…:]$")
private val RE_LABEL_SPLIT = jsRe("^([^:：]{2,30})[:：]\\s*(.+)$")
private val RE_HE = jsRe("[\\u0590-\\u05FF]")
private val RE_RU = jsRe("[\\u0400-\\u04FF]")
private val RE_HI = jsRe("[\\u0900-\\u097F]")
private val RE_LETTERS_G = jsRe("\\p{L}", "gu")

fun detectLocale(text: String): String {
    val letters = jsMatchAll(text, RE_LETTERS_G)
    if (letters.isEmpty()) return "en"
    fun cnt(re: JsRegex) = letters.count { re.test(it) }.toDouble() / letters.size
    val ar = cnt(jsRe("[\\u0600-\\u06FF\\u0750-\\u077F]")); val he = cnt(RE_HE); val cy = cnt(RE_RU); val dv = cnt(RE_HI)
    if (ar > 0.3) {
        if (jsRe("[ٹڈڑںے]").test(text)) return "ur"
        if (jsRe("[پچژگ]").test(text) && !jsRe("[ةى]").test(text)) return "fa"
        return "ar"
    }
    if (he > 0.3) return "he"; if (cy > 0.3) return "ru"; if (dv > 0.3) return "hi"
    val low = " " + text.lowercase() + " "
    fun score(words: List<String>) = words.sumOf { w -> low.split(w).size - 1 }
    val cands = mutableListOf(
        "fr" to score(listOf(" le ", " la ", " les ", " des ", " et ", " de ", "expérience", " une ", " pour ", " avec ", "é".repeat(0) + "compétences", "formation")),
        "es" to score(listOf(" el ", " los ", " las ", " y ", " del ", " con ", " para ", "experiencia", "habilidades", "educación", " por ")),
        "de" to score(listOf(" der ", " die ", " und ", " das ", " mit ", " für ", "berufserfahrung", "kenntnisse", "ausbildung")),
        "tr" to score(listOf(" ve ", " bir ", " ile ", "deneyim", "eğitim", "yetenekler", " için ")),
        "pt" to score(listOf(" o ", " os ", " não ", " com ", " uma ", "experiência", "formação", "competências", " para ")),
        "it" to score(listOf(" il ", " di ", " che ", " per ", "esperienza", "istruzione", "competenze", " con ")),
        "en" to score(listOf(" the ", " and ", " of ", " with ", " in ", " for ", "experience", "education", "skills")),
    )
    val sorted = cands.sortedByDescending { it.second }
    return if (sorted[0].second > 0 && sorted[0].first != "en" && sorted[0].second > (sorted.first { it.first == "en" }.second * 1.3)) sorted[0].first else "en"
}

private data class L(val t: String, val i: Int, val off: Int, val wrap: Boolean? = null)
private data class Anchor(val start: String?, val end: String?, val matched: String)
private data class Piece(val text: String, val line: Int)
private data class HeadField(val text: String, val conf: Double)
private data class HeadFields(val title: HeadField?, val company: HeadField?, val location: String?)
private data class Entry(var headLines: MutableList<L>, var range: Anchor?, var body: MutableList<L>)
private data class Bullet(var text: String, val ls: MutableList<L>)

class CvParser(private val rawIn: List<Any?>, private val opts: ParseOptions) {
    private val lines = ArrayList<L>()
    private var hintsGiven = false
    private var docMax = 0
    private lateinit var locale: String
    private var scriptLocale = false
    private val fields = ArrayList<JObj>()
    private val used = HashSet<Int>()
    private val profile: JObj = JObj()
    private val personal: JObj = JObj()
    private val handled = java.util.Collections.newSetFromMap(java.util.IdentityHashMap<L, Boolean>())
    private val ids = HashMap<String, Int>()
    private var nationalIdDropped = 0
    private var fallbackExp = false
    private var noHeadings = false
    private val merged = LinkedHashMap<String, MutableList<L>>()
    private var header = listOf<L>()

    fun run(): Map<String, Any?> {
        var off = 0
        hintsGiven = rawIn.any { it is Map<*, *> && (it as Map<*, *>)["wrap"] != null }
        var ix = 0
        for (r in rawIn) {
            val text = if (r is String) r else (r as Map<*, *>)["text"] as String
            val wrap = if (r is Map<*, *>) r["wrap"] as? Boolean else null
            if (PaginationMarker.isMarker(text)) continue
            val t = cleanLine(text)
            if (t.isEmpty()) continue
            lines.add(L(t, ix, off, wrap)); ix++; off += t.length + 1
        }
        docMax = lines.maxOfOrNull { it.t.length } ?: 0
        val fullText = lines.joinToString("\n") { it.t }
        locale = opts.locale ?: detectLocale(fullText)
        scriptLocale = listOf("ar", "fa", "ur", "he", "ru", "hi").contains(locale)
        profile["personal"] = personal
        personal["fullName"] = JObj()

        splitSections()
        personalBlock()
        sections()
        return finish()
    }

    private fun wrapped(l: L): Boolean = if (hintsGiven) l.wrap == true else (l.t.length >= maxOf(60.0, docMax * 0.9) && !TERMINAL.test(l.t))
    private fun use(vararg ls: L?) { for (l in ls) if (l != null) used.add(l.i) }
    private fun use(ls: Collection<L>) { for (l in ls) used.add(l.i) }
    private fun span(ls: List<L>): Pair<Int, Int>? = if (ls.isEmpty()) null else ls[0].off to (ls[ls.size - 1].off + ls[ls.size - 1].t.length)
    private fun field(path: String, confidence: Double, ls: List<L> = emptyList(), sourceText: String? = null) {
        val f = JObj()
        f["path"] = path
        f["confidence"] = Math.round(confidence * 100) / 100.0
        val st = sourceText ?: if (ls.isNotEmpty()) ls.joinToString("\n") { it.t } else null
        if (jsTruthy(st)) f["sourceText"] = st
        val sp = span(ls); if (sp != null) f["sourceSpan"] = listOf(sp.first, sp.second)
        fields.add(f)
    }
    private fun lt(s0: String, neutral: Boolean = false): LinkedHashMap<String, String> {
        val s = s0.trim(); if (s.isEmpty()) return LinkedHashMap()
        if (arabicRatio(s) > 0.2 && hasArabic(s)) return linkedMapOf((if (locale == "fa" || locale == "ur") locale else "ar") to s)
        if (RE_HE.test(s)) return linkedMapOf("he" to s)
        if (RE_RU.test(s)) return linkedMapOf("ru" to s)
        if (RE_HI.test(s)) return linkedMapOf("hi" to s)
        if (neutral && scriptLocale) return linkedMapOf("und" to s)
        return linkedMapOf((if (scriptLocale) "en" else locale) to s)
    }
    private fun nid(p: String): String { val n = (ids[p] ?: 0) + 1; ids[p] = n; return p + n }
    private fun stripB(t: String) = jsReplace(t, BULLET_RE, "").trim()
    private fun isBullet(t: String) = BULLET_RE.test(t) && t.length > 2

    // ---- 1. split into sections ----
    private data class Sec(val kind: String, val heading: L?, val lines: MutableList<L>)
    private var secs = ArrayList<Sec>()

    private fun splitSections() {
        secs = arrayListOf(Sec("header", null, arrayListOf()))
        for (l in lines) {
            // template-spec 1.0.49: inside a skills section a "Label:" line is a skill group label, never a section
            // heading (even when the label is also a heading alias, as "Soft skills" / "المهارات الشخصية" is)
            val curSec = secs[secs.size - 1]
            if (curSec.kind == "skills" && jsMatch(l.t.trim(), RE_SOLO_GROUP) != null) { curSec.lines.add(l); continue }
            var k = matchHeading(l.t)
            var inline: String? = null
            if (k == null) { // "Skills: Excel, SQL" inline heading
                val m = jsMatch(l.t, RE_LABEL_SPLIT)
                if (m != null) { val hk = matchHeading(m[1]!!); if (hk != null && hk != "personal") { k = hk; inline = m[2] } }
            }
            if (k != null) {
                secs.add(Sec(k, l, arrayListOf())); use(l)
                if (inline != null) secs[secs.size - 1].lines.add(L(inline, l.i, l.off + (l.t.length - inline.length)))
            } else secs[secs.size - 1].lines.add(l)
        }
        for (s in secs) if (s.kind != "header") merged.getOrPut(s.kind) { arrayListOf() }.addAll(s.lines)
        header = secs[0].lines
        noHeadings = secs.size == 1
    }

    // ---- 2. personal block ----
    private val links = ArrayList<JObj>()
    private val linkIds = HashSet<String>()

    private fun labelOf(s: String): String? {
        val n = normHead(s)
        for (k in DictData.LABELS.keys) if (DictData.LABELS[k]!!.any { normHead(it) == n }) return k
        return null
    }

    private val RE_PHONE = jsRe("(?:\\+|00)?\\d[\\d\\s().\\-]{6,}\\d", "g")
    private val RE_YEAR_RANGE = jsRe("^(?:19|20)\\d{2}\\s*[-–]\\s*(?:19|20)\\d{2}$")
    private val RE_EGY_ID = jsRe("^[23]\\d{13}$")
    private val RE_DIGITS_ONLY = jsRe("\\D", "g")
    private val RE_WS2 = jsRe("\\s{2,}", "g")
    private val RE_PHONE_STRIP = jsRe("\\+?[\\d\\s().\\-]{8,}")

    private fun parsePhone(s: String): String? {
        val t = jsReplaceAll(latinDigits(s), jsRe("[\\u200E\\u200F]", "g"), "")
        RE_PHONE.lastIndex = 0
        while (true) {
            val m = RE_PHONE.exec(t) ?: break
            val digits = jsReplaceAll(m[0]!!, RE_DIGITS_ONLY, "")
            if (digits.length < 8 || digits.length > 15) continue
            if (RE_YEAR_RANGE.test(m[0]!!.trim())) continue
            if (digits.length == 14 && RE_EGY_ID.test(digits)) continue // Egyptian national ID: never collected
            RANGE_RE.lastIndex = 0
            if (RANGE_RE.test(m[0]!!)) continue
            return jsReplaceAll(m[0]!!.trim(), RE_WS2, " ")
        }
        return null
    }

    private val RE_TRAIL_PUNCT = jsRe("[.,;]+$")

    private fun addLink(url0: String, l: L) {
        val url = url0
        val host = jsReplace(jsReplace(url, jsRe("^https?://"), ""), jsRe("^www\\."), "").split("/")[0].lowercase()
        if (links.any { it["url"] == url }) return
        val map = mapOf("linkedin.com" to "li", "github.com" to "gh", "behance.net" to "be", "twitter.com" to "tw", "x.com" to "tw", "instagram.com" to "ig", "facebook.com" to "fb", "medium.com" to "md", "gitlab.com" to "gl", "kaggle.com" to "kg")
        var id = map[host] ?: "web"; var n = 1
        while (linkIds.contains(id)) { n++; id = (map[host] ?: "web") + n }
        linkIds.add(id)
        val li = JObj(); li["id"] = id; li["url"] = url
        links.add(li); field("personal.links.$id", 0.9, listOf(l), url)
    }

    private fun applyLabel(key: String, v: String, l: L): Boolean {
        when (key) {
            "birthDate" -> { val d = parseFullDate(v); if (d != null) { personal["birthDate"] = d; field("personal.birthDate", 0.9, listOf(l), v); return true }; return false }
            "nationality" -> { personal["nationality"] = lt(v); field("personal.nationality", 0.85, listOf(l), v); return true }
            "maritalStatus" -> { val m = reList(DictData.MARITAL).firstOrNull { it.first.test(v) }; if (m != null) { personal["maritalStatus"] = m.second; field("personal.maritalStatus", 0.9, listOf(l), v); return true }; return false }
            "militaryStatus" -> { val m = reList(DictData.MILITARY).firstOrNull { it.first.test(v) }; if (m != null) { personal["militaryStatus"] = m.second; field("personal.militaryStatus", 0.8, listOf(l), v); return true }; return false }
            "gender" -> return true // dropped on purpose: gender is not collected (contracts v1.0.21)
            "drivingLicense" -> { personal["drivingLicense"] = lt(v); field("personal.drivingLicense", 0.8, listOf(l), v); return true }
            "visaStatus" -> return true // dropped on purpose: not collected (contracts v1.0.24)
            "address" -> { personal["address"] = lt(v); field("personal.address", 0.8, listOf(l), v); return true }
            "phone" -> {
                val p = parsePhone(v)
                if (p != null) { personal["phone"] = p; field("personal.phone", 0.95, listOf(l), v); return true }
                if (RE_EGY_ID.test(jsReplaceAll(latinDigits(v), RE_DIGITS_ONLY, ""))) { nationalIdDropped++; return true }
                return false
            }
            "email" -> { val m = jsMatch(v, EMAIL_RE); if (m != null) { personal["email"] = m[0]!!; field("personal.email", 0.98, listOf(l), v); return true }; return false }
            "location" -> return setLocation(v, l, 0.85, true)
            else -> return false
        }
    }

    private val RE_LOC_SPLIT = jsRe("[،,]\\s*|\\s[-–]\\s")

    private fun setLocation(v: String, l: L, conf: Double, force: Boolean = false): Boolean {
        val parts = jsSplit(v, RE_LOC_SPLIT).map { it.trim() }.filter { it.isNotEmpty() }
        if (parts.isEmpty() || parts.size > 3) return false
        fun isCountry(p: String) = DictData.COUNTRIES.containsKey(normHead(p)) || DictData.COUNTRIES.containsKey(p.lowercase())
        fun isCity(p: String) = DictData.CITIES.contains(p) || DictData.CITIES.contains(p.lowercase())
        if (!force && !parts.any { isCountry(it) || isCity(it) }) return false
        if (!force && parts.any { !(isCountry(it) || isCity(it)) && it.split(" ").size > 3 }) return false
        if (parts.size == 1) {
            if (isCountry(parts[0])) { personal["country"] = lt(parts[0]); field("personal.country", conf, listOf(l), v) }
            else { personal["city"] = lt(parts[0]); field("personal.city", conf, listOf(l), v) }
        } else {
            personal["city"] = lt(parts[0]); personal["country"] = lt(parts[parts.size - 1])
            field("personal.city", conf, listOf(l), v); field("personal.country", conf, listOf(l), v)
        }
        return true
    }

    private val RE_NAME_LABEL = jsRe("^(name|الاسم|nom|nombre|isim)$", "i")
    private val RE_DIGIT_CONTACT = jsRe("\\d|@|https?:|www\\.")
    private val RE_LATIN = jsRe("[A-Za-z]")
    private val RE_CAP_WORD = jsRe("^[A-ZÀ-Ý]")
    private val RE_NAME_PART = jsRe("^(de|del|van|von|bin|ibn|al|el|le|la|da|di|du|ben|abu)$", "i")
    private val RE_LOWER_START = jsRe("^[a-zà-ÿ]")
    private val RE_BAD_NAME_CHARS = jsRe("[|•:@]")

    private fun hasDigitOrContact(t: String) = RE_DIGIT_CONTACT.test(latinDigits(t))
    private fun latinNameOk(t: String): Boolean = !RE_LATIN.test(t) || jsSplit(t, jsRe("\\s+")).all { w -> RE_CAP_WORD.test(w) || RE_NAME_PART.test(w) || !RE_LOWER_START.test(w) }
    private fun nameOk(t: String): Boolean {
        val firstT = lines.firstOrNull()?.t
        return latinNameOk(t) && t.length >= 3 && t.length <= 60 && !hasDigitOrContact(t) &&
            jsSplit(t, jsRe("\\s+")).size <= (if (t == firstT) 8 else 6) && matchHeading(t) == null && !RE_BAD_NAME_CHARS.test(t) && !isTitleLike(t, true)
    }

    private fun personalBlock() {
        val personalLines = header + (merged["personal"] ?: mutableListOf())
        val contactBits = ArrayList<Pair<String, L>>()
        for (l in personalLines) for (seg in splitSegments(l.t)) contactBits.add(seg to l)
        var nameLine: L? = null
        var headlineLine: L? = null
        for ((seg0, l) in contactBits) {
            var s = seg0; var consumed = false
            val lab = jsMatch(s, RE_LABEL_SPLIT)
            if (lab != null) {
                val key = labelOf(lab[1]!!)
                if (key != null) { val v = lab[2]!!.trim(); if (applyLabel(key, v, l)) { handled.add(l); use(l); continue } }
            }
            val em = jsMatch(s, EMAIL_RE)
            if (em != null && personal["email"] == null) { personal["email"] = em[0]!!; field("personal.email", 0.97, listOf(l), em[0]); consumed = true; s = jsReplace(s, em[0]!!, " ") }
            val ph = parsePhone(s)
            if (ph != null && personal["phone"] == null) { personal["phone"] = ph; field("personal.phone", 0.9, listOf(l), ph); consumed = true; s = jsReplace(s, RE_PHONE_STRIP, " ") }
            else {
                val digits = jsReplaceAll(latinDigits(s), RE_DIGITS_ONLY, "")
                if (RE_EGY_ID.test(digits) && digits.length == 14) { nationalIdDropped++; consumed = true }
            }
            val urls = jsMatchAll(s, URL_RE_G)
            for (u0 in urls) {
                if (EMAIL_RE.test(u0) || u0.contains('@')) continue
                val u = jsReplace(u0, RE_TRAIL_PUNCT, "")
                addLink(u, l); consumed = true; s = jsReplace(s, u0, " ")
            }
            if (!consumed && personal["city"] == null && personal["country"] == null && s.length < 40 && setLocation(s, l, 0.75)) consumed = true
            if (consumed) { handled.add(l); use(l) }
        }
        // free-standing lines: location, name, headline, labelled values
        val freeLines = personalLines.filter { !handled.contains(it) }
        for (l in freeLines) {
            val lab = jsMatch(l.t, RE_LABEL_SPLIT)
            if (lab != null) {
                val key = labelOf(lab[1]!!)
                if (key != null && applyLabel(key, lab[2]!!.trim(), l)) { use(l); handled.add(l) }
                else if (RE_NAME_LABEL.test(lab[1]!!.trim())) { personal["fullName"] = lt(lab[2]!!); field("personal.fullName", 0.95, listOf(l)); nameLine = l; use(l); handled.add(l) }
            }
        }
        for (l in personalLines) {
            if (handled.contains(l)) continue
            if (personal["city"] == null && personal["country"] == null && l.t.length < 40 && jsSplit(l.t, jsRe("\\s+")).size <= 5 && setLocation(l.t, l, 0.75)) { use(l); handled.add(l); continue }
        }
        if (nameLine == null) {
            val cand = personalLines.filter { !handled.contains(it) }.take(6)
            nameLine = cand.find { nameOk(it.t) && it.i == lines.firstOrNull()?.i } ?: cand.find { nameOk(it.t) && jsSplit(it.t, jsRe("\\s+")).size >= 2 }
            if (nameLine != null) {
                var full = nameLine!!.t; val usedLs = arrayListOf(nameLine!!)
                val nxt = lines.find { it.i == nameLine!!.i + 1 }
                if (nxt != null && jsSplit(nameLine!!.t, jsRe("\\s+")).size >= 6 && nameLine!!.i == lines[0].i && !handled.contains(nxt) && jsSplit(nxt.t, jsRe("\\s+")).size <= 3 && !RE_LATIN.test(nxt.t) && nameOk(nxt.t) && !setLocProbe(nxt.t)) { full += " " + nxt.t; usedLs.add(nxt) }
                personal["fullName"] = lt(full); field("personal.fullName", if (nameLine!!.i == lines[0].i) 0.85 else 0.6, usedLs)
                for (u in usedLs) { use(u); handled.add(u) }
            }
        }
        if (nameLine != null) {
            val after = personalLines.filter { it.i > nameLine!!.i && !handled.contains(it) }.take(2)
            headlineLine = after.find { it.t.length <= 90 && !hasDigitOrContact(it.t) && !isSentence(it.t) && (isTitleLike(it.t) || jsSplit(it.t, jsRe("\\s+")).size <= 6) }
            if (headlineLine != null) { personal["headline"] = lt(headlineLine!!.t); field("personal.headline", if (isTitleLike(headlineLine!!.t)) 0.8 else 0.55, listOf(headlineLine!!)); use(headlineLine); handled.add(headlineLine) }
        }
        if (links.isNotEmpty()) personal["links"] = links
    }

    private fun setLocProbe(t: String) = jsSplit(t, jsRe("[،,]")).all { p -> DictData.CITIES.contains(p.trim().lowercase()) || DictData.CITIES.contains(p.trim()) || DictData.COUNTRIES.containsKey(p.trim().lowercase()) }

    // ---- 3. sections ----
    private fun sections() {
        val headerLeft = header.filter { !handled.contains(it) }
        var summaryFromHeader = listOf<L>()
        if (!merged.containsKey("summary")) summaryFromHeader = headerLeft.filter { it.t.length > 100 || (isSentence(it.t) && it.t.length > 60) }

        val summaryLines = (merged["summary"] ?: mutableListOf()) + summaryFromHeader
        if (summaryLines.isNotEmpty()) {
            val txt = joinWrapped(summaryLines.map { it.t }).joinToString(" ")
            profile["summary"] = lt(txt); field("summary", if (merged.containsKey("summary")) 0.88 else 0.5, summaryLines); use(summaryLines)
        }

        // experience
        var expLines = merged["experience"] ?: mutableListOf()
        if (noHeadings && expLines.isEmpty()) {
            val left = header.filter { !handled.contains(it) && !used.contains(it.i) }
            if (left.any { findRange(it.t) != null }) { expLines = left.toMutableList(); fallbackExp = true }
        }
        if (expLines.isNotEmpty()) {
            val arr = ArrayList<JObj>(); profile["experience"] = arr
            for (e in segmentEntries(expLines)) {
                val id = nid("e"); val p = "experience.$id"
                val head = headFields(e.headLines)
                val it = JObj(); it["id"] = id
                it["title"] = if (head.title != null) lt(head.title.text) else LinkedHashMap<String, String>()
                it["company"] = if (head.company != null) lt(head.company.text, true) else LinkedHashMap<String, String>()
                field("$p.title", head.title?.conf ?: 0.0, if (head.title != null) e.headLines else emptyList())
                field("$p.company", head.company?.conf ?: 0.0, e.headLines)
                if (head.location != null) { it["location"] = lt(head.location); field("$p.location", 0.7, e.headLines) }
                val r = e.range
                if (r != null) {
                    if (jsTruthy(r.start)) it["start"] = r.start
                    it["end"] = r.end
                    field("$p.start", 0.92, e.headLines, r.matched); field("$p.end", 0.92, e.headLines, r.matched)
                }
                val bl = bulletsOf(e.body)
                if (bl.isNotEmpty()) {
                    val barr = ArrayList<JObj>()
                    bl.forEachIndexed { k, b ->
                        val bid = "b" + (k + 1); field("$p.bullets.$bid", 0.8, b.ls)
                        val bi = JObj(); bi["id"] = bid; bi["text"] = lt(b.text); barr.add(bi)
                    }
                    it["bullets"] = barr
                }
                use(e.headLines); use(e.body)
                arr.add(it)
            }
        }

        educationSection()
        skillsSection()
        languagesSection()
        simpleSection("certifications", "c", listOf("name", "issuer", "date"))
        simpleSection("courses", "k", listOf("name", "provider", "date"))
        simpleSection("awards", "a", listOf("name", "issuer", "date"))
        projectsSection()
        referencesSection()
        customSections()
    }

    private val RE_GRADE_PREFIX = jsRe("^(?:grade|gpa|التقدير|المعدل)\\s*[:：]?\\s*", "i")
    private val RE_DEG_IN = jsRe("^(.+)\\s+(?:in|en|em|في|dans|de la|de)\\s+(.+)$", "i")
    private val RE_DEG_WORD = jsRe("(bachelor|master|b\\.?sc|m\\.?sc|diploma|phd|licence|maîtrise|بكالوريوس|ليسانس|ماجستير|دبلوم)", "i")
    private val RE_IN_WORD = jsRe("\\s(in|en|em|في|dans)\\s", "i")
    private val RE_ACRONYM = jsRe("^[A-Z][A-Z.&]{1,9}$")

    @Suppress("UNCHECKED_CAST")
    private fun educationSection() {
        val eduLines = merged["education"] ?: mutableListOf()
        if (eduLines.isEmpty()) return
        val arr = ArrayList<JObj>(); profile["education"] = arr
        for (e in segmentEntries(eduLines, true)) {
            val id = nid("d"); val p = "education.$id"
            val pieces = pieceList(e.headLines)
            val it = JObj(); it["id"] = id; it["school"] = LinkedHashMap<String, String>()
            val rest = ArrayList<Piece>()
            var degreeLine = -1
            fun schoolEmpty() = (it["school"] as Map<String, String>).isEmpty()
            for (pc in pieces) {
                val low = pc.text.lowercase()
                if (it["grade"] == null && DictData.GRADE_WORDS.any { low.contains(it.lowercase()) } && !hasWord(low, DictData.SCHOOL_WORDS) && !hasWord(low, DictData.DEGREE_WORDS)) {
                    it["grade"] = lt(jsReplace(pc.text, RE_GRADE_PREFIX, "")); field("$p.grade", 0.75, e.headLines); continue
                }
                if (schoolEmpty() && hasWord(low, DictData.SCHOOL_WORDS) && !hasWord(low, DictData.DEGREE_WORDS)) { it["school"] = lt(pc.text, true); field("$p.school", 0.88, e.headLines); continue }
                if (it["degree"] == null && hasWord(low, DictData.DEGREE_WORDS)) {
                    val m = jsMatch(pc.text, RE_DEG_IN)
                    if (m != null && RE_DEG_WORD.test(m[1]!!) && RE_IN_WORD.test(pc.text)) { it["degree"] = lt(m[1]!!); it["field"] = lt(m[2]!!); field("$p.field", 0.65, e.headLines) }
                    else it["degree"] = lt(pc.text)
                    field("$p.degree", 0.85, e.headLines); degreeLine = pc.line; continue
                }
                rest.add(pc)
            }
            for (pc in rest) {
                if (schoolEmpty() && RE_ACRONYM.test(pc.text)) { it["school"] = lt(pc.text, true); field("$p.school", 0.6, e.headLines) }
                else if (it["field"] == null && it["degree"] != null && pc.line == degreeLine) { it["field"] = lt(pc.text); field("$p.field", 0.6, e.headLines) }
                else if (schoolEmpty()) { it["school"] = lt(pc.text, true); field("$p.school", 0.6, e.headLines) }
                else if (it["field"] == null) { it["field"] = lt(pc.text); field("$p.field", 0.55, e.headLines) }
                else if (it["location"] == null && setLoc(pc.text)) { it["location"] = lt(pc.text); field("$p.location", 0.5, e.headLines) }
                else {
                    val det = it["details"] as? Map<String, String>
                    it["details"] = lt((det?.values?.firstOrNull() ?: "") + (if (det != null) " " else "") + pc.text)
                }
            }
            if (schoolEmpty()) field("$p.school", 0.0, e.headLines)
            val r = e.range
            if (r != null) {
                if (jsTruthy(r.start)) { it["start"] = r.start; field("$p.start", 0.9, e.headLines, r.matched) }
                it["end"] = r.end; field("$p.end", 0.9, e.headLines, r.matched)
            }
            val bodyRest = ArrayList<L>()
            for (b in e.body) {
                val low = b.t.lowercase()
                if (it["grade"] == null && b.t.length <= 40 && DictData.GRADE_WORDS.any { low.contains(it.lowercase()) }) {
                    it["grade"] = lt(jsReplace(b.t, RE_GRADE_PREFIX, "")); field("$p.grade", 0.75, listOf(b))
                } else bodyRest.add(b)
            }
            val bl = bulletsOf(bodyRest)
            if (bl.isNotEmpty()) {
                val d = bl.joinToString(" ; ") { it.text }
                val det = it["details"] as? Map<String, String>
                it["details"] = lt((det?.values?.firstOrNull() ?: "") + (if (det != null) " " else "") + d)
                field("$p.details", 0.6, bodyRest)
            }
            use(e.headLines); use(e.body)
            arr.add(it)
        }
    }

    private fun setLoc(t: String) = jsSplit(t, jsRe("[،,]")).all { p -> DictData.CITIES.contains(p.trim().lowercase()) || DictData.CITIES.contains(p.trim()) || DictData.COUNTRIES.containsKey(p.trim().lowercase()) || DictData.COUNTRIES.containsKey(normHead(p)) }

    private val RE_GROUP = jsRe("^([^:：]{2,30})[:：]\\s*(.+)$")
    private val RE_SOLO_GROUP = jsRe("^([^:：]{2,30})[:：]\\s*$")
    private val RE_LEVEL = jsRe("^(.*?)\\s*[(\\[]\\s*([^)\\]]+)[)\\]]\\s*$")
    private val RE_TRAIL_DOT = jsRe("[.;]$")
    private val RE_WS1 = jsRe("\\s+")

    private fun skillsSection() {
        val skLines = merged["skills"] ?: mutableListOf()
        if (skLines.isEmpty()) return
        val arr = ArrayList<JObj>(); profile["skills"] = arr
        val seen = HashSet<String>()
        var pendingGroup: String? = null
        for (l in skLines) {
            var t = stripB(l.t).trim()
            // template-spec: "each group prints as 'Label:' on its own line, then its keywords" - a line that is
            // only a label is not a skill; it sets the group for the lines that follow it.
            val solo = jsMatch(t, RE_SOLO_GROUP)
            if (solo != null) { pendingGroup = solo[1]!!.trim(); use(l); continue }
            var group: String? = pendingGroup
            val gm = jsMatch(t, RE_GROUP); if (gm != null) { group = gm[1]!!.trim(); t = gm[2]!! }
            var placed = 0
            for (tok0 in splitList(t)) {
                var tok = tok0; var level: String? = null
                val lm = jsMatch(tok, RE_LEVEL)
                if (lm != null) {
                    val lv = lm[2]!!.lowercase()
                    val mapped = when {
                        jsRe("expert|خبير").test(lv) -> "expert"
                        jsRe("advanced|متقدم|\\bhigh\\b").test(lv) -> "advanced"
                        jsRe("intermediate|متوسط|\\bgood\\b|جيد").test(lv) -> "intermediate"
                        jsRe("basic|beginner|مبتدئ|أساسي").test(lv) -> "basic"
                        else -> null
                    }
                    if (mapped != null) { level = mapped; tok = lm[1]!! }
                }
                tok = jsReplace(tok.trim(), RE_TRAIL_DOT, "")
                if (tok.isEmpty() || tok.length > 50 || jsSplit(tok, RE_WS1).size > 6) continue
                val key = tok.lowercase(); if (seen.contains(key)) { placed++; continue }; seen.add(key)
                val id = nid("s"); val sk = JObj(); sk["id"] = id; sk["name"] = lt(tok, true)
                if (level != null) sk["level"] = level; if (group != null) sk["group"] = lt(group)
                arr.add(sk); field("skills.$id.name", 0.85, listOf(l), tok); placed++
            }
            if (placed > 0) use(l)
        }
    }

    private val RE_CEFR = jsRe("\\b([ABC][12])\\b")
    private val RE_NATIVE_PREFIX = jsRe("^(?:native|اللغة الأم|اللغه الام|اللغة الام)", "i")
    private val RE_LEAD_SEP = jsRe("^[\\s(–\\-:]+")
    private val RE_AM = jsRe("(^|[\\s(–\\-:])(?:ام|أم)($|[\\s)])")

    private fun languagesSection() {
        val lgLines = merged["languages"] ?: mutableListOf()
        if (lgLines.isEmpty()) return
        val arr = ArrayList<JObj>(); profile["languages"] = arr
        for (l in lgLines) {
            var placed = false
            for (part in splitList(stripB(l.t), true)) {
                val norm = normHead(part)
                var bestKey = ""; var bestName = ""
                for (k in DictData.LANG_NAMES.keys) {
                    val nk = normHead(k)
                    if (jsRe("(^| )${escapeRe(nk)}( |$)").test(norm) && nk.length > bestKey.length) { bestKey = nk; bestName = k }
                }
                if (bestKey.isEmpty()) continue
                val id = nid("l"); val lang = JObj(); lang["id"] = id
                val written = originalMatch(part, bestName) ?: bestName
                lang["name"] = lt(written)
                val rest = jsReplace(part, jsRe(escapeRe(written), "i"), " ")
                val cefr = jsMatch(latinDigits(rest), RE_CEFR); if (cefr != null) lang["cefr"] = cefr[1]!!
                val lv = reList(DictData.LANG_LEVELS).firstOrNull { it.first.test(rest) || (RE_AM.test(rest) && it.first.source.startsWith("native")) }
                if (lv != null) lang["level"] = lv.second
                if (RE_NATIVE_PREFIX.test(jsReplace(rest.trim(), RE_LEAD_SEP, ""))) lang["level"] = "native"
                arr.add(lang); field("languages.$id.name", 0.9, listOf(l), part)
                if (lang["level"] != null) field("languages.$id.level", 0.8, listOf(l), part)
                placed = true
            }
            if (placed) use(l)
        }
    }

    private val RE_URL_ONLY = jsRe("^${URL_RE_SRC}$", "i")
    private val RE_HTTP_START = jsRe("^(https?:|www\\.)", "i")
    private val RE_SEPAR_STRIP = jsRe("[\\s|–-]", "g")

    private fun projectsSection() {
        val pjLines = merged["projects"] ?: mutableListOf()
        if (pjLines.isEmpty()) return
        val arr = ArrayList<JObj>(); profile["projects"] = arr
        var cur: JObj? = null; var descLines = ArrayList<String>(); var curLs = ArrayList<L>(); var lastLong = true
        fun flush() {
            if (cur != null) {
                if (descLines.isNotEmpty()) { cur!!["description"] = lt(joinWrapped(descLines).joinToString(" ")); field("projects.${cur!!["id"]}.description", 0.65, curLs) }
                arr.add(cur!!)
            }
            cur = null; descLines = arrayListOf(); curLs = arrayListOf()
        }
        for (l in pjLines) {
            val t = stripB(l.t); val b = isBullet(l.t)
            val urlM = jsMatch(t, RE_URL_ONLY)
            if (cur != null && urlM != null) { cur!!["url"] = t; field("projects.${cur!!["id"]}.url", 0.85, listOf(l)); use(l); continue }
            val r = findRange(t)
            if (cur != null && r != null && jsReplaceAll(jsReplace(t, r.matched, ""), RE_SEPAR_STRIP, "").length < 2) {
                if (jsTruthy(r.start)) cur!!["start"] = r.start; if (r.end != null) cur!!["end"] = r.end
                use(l); continue
            }
            val looksName = !b && t.length <= 60 && !TERMINAL.test(t) && (cur == null || lastLong)
            if (cur == null || (looksName && descLines.isNotEmpty())) {
                flush(); val id = nid("p")
                val parts = jsSplit(t, jsRe("\\s[|–—-]\\s"))
                val nc = JObj(); nc["id"] = id; nc["name"] = lt(parts[0], true); cur = nc
                curLs = arrayListOf(l); field("projects.$id.name", 0.7, listOf(l))
                if (parts.size > 1) descLines.add(jsSlice(parts, 1).joinToString(" – "))
                lastLong = false; use(l); continue
            }
            descLines.add(t); curLs.add(l); lastLong = TERMINAL.test(t) || t.length > 50; use(l)
        }
        flush()
    }

    private fun referencesSection() {
        val rfLines = merged["references"] ?: mutableListOf()
        if (rfLines.isEmpty()) return
        val arr = ArrayList<JObj>(); profile["references"] = arr
        var grp = ArrayList<L>()
        fun emit() {
            if (grp.isEmpty()) return
            val id = nid("r"); val r = JObj()
            val first = jsSplit(stripB(grp[0].t), jsRe("\\s[|–—-]\\s"))
            r["id"] = id; r["name"] = lt(first[0]); field("references.$id.name", 0.65, listOf(grp[0]))
            if (first.size > 1) r["role"] = lt(first[1])
            for (g in jsSlice(grp, 1)) {
                val t = stripB(g.t); val e = jsMatch(t, EMAIL_RE); val ph = parsePhone(t)
                if (e != null) r["contact"] = e[0]!!
                else if (ph != null) { if (r["contact"] == null) r["contact"] = ph }
                else if (r["role"] == null) r["role"] = lt(t)
            }
            use(grp); arr.add(r); grp = arrayListOf()
        }
        for (l in rfLines) { grp.add(l); if (EMAIL_RE.test(l.t) || parsePhone(l.t) != null) emit() }
        if (grp.isNotEmpty()) emit()
    }

    private fun customSections() {
        for (k in listOf("volunteer", "interests", "publications")) {
            val ls = merged[k] ?: mutableListOf(); if (ls.isEmpty()) continue
            val custom = profile.getOrPut("custom") { JObj() } as JObj
            val items = ArrayList<JObj>()
            val paras: List<Pair<String, L>> = if (k == "interests") ls.flatMap { l -> splitList(stripB(l.t)).map { it to l } }
                else joinWrapped(ls.map { stripB(it.t) }).mapIndexed { ix, t -> t to ls[minOf(ix, ls.size - 1)] }
            paras.forEachIndexed { ix, p ->
                val id = "${k[0]}${ix + 1}"
                val it = JObj(); it["id"] = id; it["body"] = lt(p.first); items.add(it)
                field("custom.$k.$id", 0.6, listOf(p.second))
            }
            custom[k] = items; use(ls)
        }
    }

    // ---- 4. finish ----
    @Suppress("UNCHECKED_CAST")
    private fun finish(): Map<String, Any?> {
        if ((personal["fullName"] as Map<String, String>).isEmpty()) field("personal.fullName", 0.0)
        val unmapped = lines.filter { !used.contains(it.i) }.map { it.t }
        val summary = JObj()
        for (k in listOf("experience", "education", "skills", "languages", "certifications", "courses", "awards", "projects", "references")) {
            val v = profile[k]; if (v != null) summary[k] = (v as List<*>).size
        }
        summary["lowConfidenceFields"] = fields.count { (it["confidence"] as Double) < 0.6 }
        summary["unmappedLines"] = unmapped.size
        if (nationalIdDropped > 0) summary["nationalIdDropped"] = nationalIdDropped
        if (noHeadings) summary["noSectionHeadings"] = 1
        if (fallbackExp) for (f in fields) if ((f["path"] as String).startsWith("experience.")) f["confidence"] = Math.round(minOf(f["confidence"] as Double, 0.5) * 100) / 100.0
        for (k in profile.keys.toList()) { val v = profile[k]; if (v is List<*> && v.isEmpty()) profile.remove(k) }
        val out = JObj()
        out["source"] = opts.source ?: "text"
        out["detectedLocale"] = locale
        out["profile"] = profile
        out["fields"] = fields
        out["unmapped"] = unmapped
        out["summary"] = summary
        return out
    }

    // ====== helpers ======
    private fun simpleSection(kind: String, pre: String, fl: List<String>) {
        val ls = merged[kind] ?: mutableListOf(); if (ls.isEmpty()) return
        val items = ArrayList<JObj>(); var grp = ArrayList<L>()
        val hasDateOnly = ls.any { dateOnly(stripB(it.t)) }
        fun emit() {
            if (grp.isEmpty()) return
            val id = nid(pre); val it = JObj(); it["id"] = id
            val ptxt = ArrayList<String>(); var url: String? = null
            for (g in grp) {
                var t = stripB(g.t)
                val u = jsMatch(t, URL_RE)
                if (u != null && !EMAIL_RE.test(t) && RE_HTTP_START.test(u[0]!!)) { url = u[0]!!; t = jsReplace(t, u[0]!!, "").trim() }
                val r = findRange(t); val d = if (r != null) null else findSingleDate(t)
                if (d != null) {
                    it["date"] = d.first
                    t = jsReplace(t, jsRe(jsReplaceAll(escapeRe(d.second), jsRe("\\d", "g"), "[0-9٠-٩]"), "i"), " ")
                    t = jsReplaceAll(t, jsRe("[()]", "g"), " ")
                } else if (r != null) {
                    it["date"] = r.end ?: r.start; t = jsReplace(t, r.matched, " ")
                }
                t = jsReplaceAll(t, jsRe("^[\\s|–—-]+|[\\s|–—-]+$", "g"), "").trim()
                if (t.isNotEmpty()) ptxt.addAll(jsSplit(t, jsRe("\\s[|–—·]\\s|\\s-\\s")).map { it.trim() }.filter { it.isNotEmpty() })
            }
            if (ptxt.isEmpty()) { grp = arrayListOf(); return }
            // A certification line is often drawn "date | issuer | name" (10-ar-legacy-visual-order-pdf:
            // "2022 | Google | Google Analytics Certification"). When the second part starts with the first, the longer
            // one is the certification and the shorter is the issuer, so swap them; anything else keeps the drawn order.
            if (kind == "certifications" && ptxt.size >= 2) {
                val a = ptxt[0]; val b = ptxt[1]
                if (b.length > a.length && b.lowercase().startsWith(a.lowercase() + " ")) { ptxt[0] = b; ptxt[1] = a }
            }
            it["name"] = lt(ptxt[0], true); field("$kind.$id.name", 0.8, grp)
            val second = jsSlice(ptxt, 1).joinToString(" – ")
            if (second.isNotEmpty()) {
                if (kind == "awards" && second.length > 60) it["details"] = lt(second) else it[fl[1]] = lt(second, true)
                field("$kind.$id.${if (kind == "awards" && second.length > 60) "details" else fl[1]}", 0.65, grp)
            }
            if (it["date"] != null) field("$kind.$id.date", 0.85, grp)
            if (url != null && kind == "certifications") it["url"] = url
            use(grp); items.add(it); grp = arrayListOf()
        }
        for (l in ls) {
            grp.add(l)
            if (hasDateOnly) { if (dateOnly(stripB(l.t))) emit() } else emit()
        }
        emit()
        if (items.isNotEmpty()) profile[kind] = items
    }

    private fun dateOnly(t: String): Boolean {
        val r = findRange(t); if (r != null) return jsReplaceAll(jsReplace(t, r.matched, ""), jsRe("[\\s|()–-]", "g"), "").length < 2
        val d = findSingleDate(t); if (d != null) return jsReplaceAll(jsReplace(t, jsRe(jsReplaceAll(escapeRe(d.second), jsRe("\\d", "g"), "[0-9٠-٩]"), "i"), ""), jsRe("[\\s|()–-]", "g"), "").length < 2
        return false
    }

    private fun hasWord(low: String, words: List<String>): Boolean = words.any { w ->
        val wl = w.lowercase()
        jsRe("(^|[^\\p{L}])${escapeRe(wl)}(?![\\p{L}])", "iu").test(low)
    }

    private fun isTitleLike(t: String, strictNo: Boolean = false) = hasWord(t.lowercase(), DictData.TITLE_WORDS)
    private fun isSentence(t: String) = TERMINAL.test(t) || jsSplit(t, RE_WS1).size > 14

    private fun originalMatch(part: String, key: String): String? {
        val src = key.toCharArray().joinToString("[\\u064B-\\u065F]*") { escapeRe(it.toString()) }
        val m = jsMatch(part, jsRe(src, "i")); if (m != null) return m[0]
        val n = normHead(key)
        val w = jsSplit(part, RE_WS1).find { normHead(it) == n }
        return w
    }

    private fun splitSegments(t: String): List<String> = jsSplit(t, jsRe("\\s*[|•·]\\s*|\\s{3,}|\\s+[–—]\\s+")).map { it.trim() }.filter { it.isNotEmpty() }

    private fun splitList(t: String, langMode: Boolean = false): List<String> {
        val out = ArrayList<String>(); var depth = 0; val cur = StringBuilder()
        for (ch in codePoints(t)) {
            if ("([{".contains(ch)) depth++
            if (")]}".contains(ch)) depth = maxOf(0, depth - 1)
            if (depth == 0 && (",،;|•·•".contains(ch))) { out.add(cur.toString()); cur.clear() } else cur.append(ch)
        }
        out.add(cur.toString())
        return out.map { it.trim() }.filter { it.isNotEmpty() }
    }

    private fun lineWrapOf(text: String): Boolean { val l = lines.find { it.t == text }; return if (l != null) wrapped(l) else false }

    private fun joinWrapped(arr: List<String>): List<String> {
        if (arr.isEmpty()) return emptyList()
        val out = ArrayList<String>(); var prevWrap = false
        for (a in arr) {
            if (out.isNotEmpty() && prevWrap && !isBullet(a)) out[out.size - 1] = out[out.size - 1] + " " + a
            else out.add(a)
            prevWrap = lineWrapOf(a)
        }
        return out
    }

    private fun bulletsOf(body: List<L>): List<Bullet> {
        if (body.isEmpty()) return emptyList()
        val marked = body.any { isBullet(it.t) }; val out = ArrayList<Bullet>()
        if (marked) {
            for (l in body) {
                if (isBullet(l.t) || out.isEmpty()) out.add(Bullet(stripB(l.t), arrayListOf(l)))
                else { out[out.size - 1].text += " " + l.t; out[out.size - 1].ls.add(l) }
            }
            return out
        }
        for (l in body) {
            val prev = out.lastOrNull()
            if (prev != null && wrapped(prev.ls[prev.ls.size - 1])) { prev.text += " " + l.t; prev.ls.add(l) }
            else out.add(Bullet(l.t, arrayListOf(l)))
        }
        return out
    }

    private fun anchorOf(t: String, allowSingle: Boolean): Anchor? {
        val r = findRange(t); if (r != null) return Anchor(r.start, r.end, r.matched)
        if (allowSingle && dateOnly(t)) { val d = findSingleDate(t)!!; return Anchor(null, d.first, d.second) }
        return null
    }

    private val RE_YEAR_ONLY = jsRe("^\\d{4}$")
    private val RE_YM = jsRe("^\\d{4}-\\d{2}$")

    private fun segmentEntries(ls: List<L>, allowSingle: Boolean = false): List<Entry> {
        val anchors = ArrayList<Int>()
        ls.forEachIndexed { ix, l -> if (anchorOf(l.t, allowSingle || true) != null && (findRange(l.t) != null || dateOnly(l.t))) anchors.add(ix) }
        // a year-only range inside a title line right before a month-precision date line is part of the title, not an entry
        for (k in anchors.size - 2 downTo 0) {
            val a = anchorOf(ls[anchors[k]].t, true); val b = anchorOf(ls[anchors[k + 1]].t, true)
            fun yearOnly(x: Anchor?) = x != null && RE_YEAR_ONLY.test(x.start ?: "") && (x.end == null || RE_YEAR_ONLY.test(x.end ?: ""))
            if (anchors[k + 1] - anchors[k] <= 2 && yearOnly(a) && b != null && RE_YM.test(b.start ?: "") && !dateOnly(ls[anchors[k]].t)) anchors.removeAt(k)
        }
        if (anchors.isEmpty()) return fallbackEntries(ls)
        val first = anchors[0]
        val anchorIsOnly = dateOnly(ls[first].t)
        val pre = jsSlice(ls, 0, first).filter { !isBullet(it.t) }
        var h = minOf(pre.size, 3)
        val dateFirst = anchorIsOnly && first == 0
        if (!dateFirst) h = maxOf(h, if (anchorIsOnly) 1 else 0)
        val entries = ArrayList<Entry>()
        for (k in anchors.indices) {
            val a = anchors[k]; val nextA = if (k + 1 < anchors.size) anchors[k + 1] else ls.size
            fun headStart(ak: Int, prevA: Int): Int { var x = ak; while (x - 1 > prevA && ak - x < h && !isBullet(ls[x - 1].t)) x--; return x }
            val startIx = if (k == 0) 0 else headStart(a, anchors[k - 1])
            val hs = if (dateFirst) a else startIx
            val endIx = if (k + 1 < anchors.size && !dateFirst) headStart(nextA, a) else nextA
            val e = Entry(arrayListOf(), anchorOf(ls[a].t, true), arrayListOf())
            var bodyStart = a + 1
            e.headLines = ArrayList(jsSlice(ls, hs, a + 1))
            if (!dateFirst && !anchorIsOnly && h == 0 && bodyStart < endIx) {
                val nx = ls[bodyStart]
                val rest = jsReplaceAll(jsReplace(ls[a].t, anchorOf(ls[a].t, true)!!.matched, ""), jsRe("[\\s|–-]", "g"), "")
                if (rest.isNotEmpty() && !isBullet(nx.t) && nx.t.length <= 45 && !TERMINAL.test(nx.t) && jsSplit(nx.t, RE_WS1).size <= 6 && !jsRe("^[a-z]").test(nx.t) && pieceList(listOf(ls[a])).size == 1) { e.headLines.add(nx); bodyStart++ }
            }
            if (dateFirst) { // title lines after the date
                var n = 0
                while (bodyStart < endIx && n < 2 && !isBullet(ls[bodyStart].t) && ls[bodyStart].t.length <= 70 && !TERMINAL.test(ls[bodyStart].t) && !(n == 1 && ls[bodyStart].t.length > 60)) { e.headLines.add(ls[bodyStart]); bodyStart++; n++ }
            }
            // a date cell can be painted BEFORE its subtitle (an RTL layout draws the date to the right of the title and
            // the company line below both): when the head ends on a date and the next line is a short non-bullet line
            // that looks like a company or school, that line is the subtitle, not body text. Never claims the entry's
            // only body line.
            if (bodyStart < endIx && !isBullet(ls[bodyStart].t) && e.headLines.any { dateOnly(it.t) }
                && ls[bodyStart].t.length <= 60 && jsSplit(ls[bodyStart].t, RE_WS1).size <= 6 && !TERMINAL.test(ls[bodyStart].t)
                && (endIx - bodyStart) >= 2) { e.headLines.add(ls[bodyStart]); bodyStart++ }
            e.body = ArrayList(jsSlice(ls, bodyStart, endIx))
            entries.add(e)
        }
        return entries
    }

    private fun fallbackEntries(ls: List<L>): List<Entry> {
        val out = ArrayList<Entry>(); var cur: Entry? = null; var sawBody = false
        for (l in ls) {
            if (isBullet(l.t)) { if (cur == null) { cur = Entry(arrayListOf(), null, arrayListOf()); out.add(cur!!) }; cur!!.body.add(l); sawBody = true; continue }
            if (cur == null || sawBody) { cur = Entry(arrayListOf(l), null, arrayListOf()); out.add(cur!!); sawBody = false; continue }
            if (cur!!.headLines.size < 2) cur!!.headLines.add(l) else { cur!!.body.add(l); sawBody = true }
        }
        return out
    }

    private val RE_EMPTY_PARENS = jsRe("\\(\\s*\\)|\\[\\s*\\]", "g")
    private val RE_EDGE_SEPS = jsRe("^[\\s|–—,،-]+|[\\s|–—,،-]+$", "g")
    private val RE_PIECE_SPLIT = jsRe("\\s[|•·]\\s|\\s[–—]\\s|\\s@\\s|\\s-\\s|\\s(?:لدى|chez)\\s| at ", "i")
    private val RE_COMMA = jsRe("[،,]", "g")
    private val RE_COMMA_SPLIT = jsRe("[،,]")
    private val RE_EDGE_SEPS2 = jsRe("^[\\s,،;:-]+|[\\s,،;:-]+$", "g")

    private fun pieceList(headLines: List<L>): List<Piece> {
        val pcs = ArrayList<Piece>()
        headLines.forEachIndexed { li, l ->
            var t = l.t
            val r = findRange(t); if (r != null) t = jsReplace(t, r.matched, " ")
            else if (dateOnly(t)) return@forEachIndexed
            t = jsReplaceAll(jsReplaceAll(t, RE_EMPTY_PARENS, " "), RE_EDGE_SEPS, "")
            if (t.isEmpty()) return@forEachIndexed
            val parts = jsSplit(t, RE_PIECE_SPLIT)
            var ps = parts.map { it.trim() }.filter { it.isNotEmpty() }
            val commas = jsMatchAll(t, RE_COMMA).size
            if (ps.size == 1 && commas >= 2) ps = jsSplit(t, RE_COMMA_SPLIT).map { it.trim() }.filter { it.isNotEmpty() }
            else if (ps.size == 1 && commas == 1) {
                val two = jsSplit(t, RE_COMMA_SPLIT).map { it.trim() }.filter { it.isNotEmpty() }
                if (two.size == 2 && !setLoc(two[1])) ps = two
            }
            ps = ps.map { jsReplaceAll(it, RE_EDGE_SEPS2, "") }.filter { it.isNotEmpty() }
            for (x in ps) pcs.add(Piece(x, li))
        }
        return pcs
    }

    private fun headFields(headLines: List<L>): HeadFields {
        val pcs = pieceList(headLines)
        var location: String? = null; val rest = ArrayList<Piece>()
        for (pc in pcs) {
            val low = pc.text.lowercase()
            if (location == null && (setLoc(pc.text) && pc.text.length < 40) && (DictData.CITIES.contains(low) || DictData.CITIES.contains(pc.text) || jsSplit(pc.text, jsRe("[،,]")).size > 1 || DictData.COUNTRIES.containsKey(low) || DictData.COUNTRIES.containsKey(normHead(pc.text)))) location = pc.text
            else rest.add(pc)
        }
        var title: HeadField? = null; var company: HeadField? = null
        fun tScore(t: String) = if (isTitleLike(t)) 2.0 else 0.0
        fun cScore(t: String) = (if (hasWord(t.lowercase(), DictData.COMPANY_WORDS)) 2.0 else 0.0) +
            (if (jsRe("^[A-Z][A-Za-z0-9&.\\- ]+$").test(t) && !isTitleLike(t)) 1.0 else 0.0) +
            (if (RE_LATIN.test(t) && !isTitleLike(t)) 0.5 else 0.0)
        if (rest.isNotEmpty()) {
            var ti = rest.indices.reduce { b, ix -> if (tScore(rest[ix].text) > tScore(rest[b].text)) ix else b }
            if (tScore(rest[ti].text) == 0.0) ti = 0
            title = HeadField(rest[ti].text, if (tScore(rest[ti].text) != 0.0) 0.85 else 0.55)
            val others = rest.filterIndexed { ix, _ -> ix != ti }
            if (others.isNotEmpty()) {
                val ci = others.indices.reduce { b, ix -> if (cScore(others[ix].text) > cScore(others[b].text)) ix else b }
                company = HeadField(others[ci].text, if (cScore(others[ci].text) >= 1) 0.8 else 0.55)
            }
        }
        return HeadFields(title, company, location)
    }
}

private val reListCache = HashMap<List<Pair<String, String>>, List<Pair<JsRegex, String>>>()

/** Decode DictData "source" to ";flags;value" pairs into (JsRegex, value). */
fun reList(list: List<Pair<String, String>>): List<Pair<JsRegex, String>> = reListCache.getOrPut(list) {
    list.map { (src, fv) ->
        val parts = fv.split(";")
        jsRe(src, parts.getOrElse(1) { "" }) to parts.getOrElse(2) { "" }
    }
}

fun escapeRe(s: String): String = jsReplaceAll(s, jsRe("[.*+?^\\$\\{\\}()|\\[\\]\\\\]", "g"), "\\$&")

fun parseCvLines(rawIn: List<Any?>, opts: ParseOptions = ParseOptions()): Map<String, Any?> = CvParser(rawIn, opts).run()
