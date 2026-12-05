package app.cvbuilder.importer

// LinkedIn "Get a copy of your data" CSV export. Line-by-line port of src/linkedin-csv.ts + src/csv.ts.
// Exact mapping, no AI. UNVERIFIED against a live export (same caveat as the TS side).

/** Minimal RFC 4180 CSV parser (quoted fields, doubled quotes, CRLF, embedded newlines, BOM). */
fun parseCsv(text0: String): List<Map<String, String>> {
    val text = text0.replaceFirst("﻿", "")
    val rows = mutableListOf<List<String>>(); var row = mutableListOf<String>(); var cur = StringBuilder(); var q = false
    var i = 0
    while (i < text.length) {
        val c = text[i]
        if (q) { if (c == '"') { if (i + 1 < text.length && text[i + 1] == '"') { cur.append('"'); i++ } else q = false } else cur.append(c) }
        else if (c == '"') q = true
        else if (c == ',') { row.add(cur.toString()); cur = StringBuilder() }
        else if (c == '\n' || c == '\r') {
            if (c == '\r' && i + 1 < text.length && text[i + 1] == '\n') i++
            row.add(cur.toString()); cur = StringBuilder()
            if (row.any { it != "" }) rows.add(row); row = mutableListOf()
        }
        else cur.append(c)
        i++
    }
    row.add(cur.toString()); if (row.any { it != "" }) rows.add(row)
    if (rows.isEmpty()) return emptyList()
    // LinkedIn sometimes puts a "Notes:" preamble before the header; find the first row with >=2 columns
    var h = 0; while (h < rows.size - 1 && rows[h].size < 2 && rows[h + 1].size >= 2) h++
    val head = rows[h].map { jsReplaceAll(it, jsRe("^\\s+|\\s+$", "g"), "").lowercase() }
    return rows.drop(h + 1).map { r -> val o = LinkedHashMap<String, String>(); head.forEachIndexed { idx, k -> o[k] = jsReplaceAll(r.getOrElse(idx) { "" }, jsRe("^\\s+|\\s+$", "g"), "") }; o }
}

private fun baseName(k: String) = k.split('/').last()
private fun normFileKey(k: String) = jsReplaceAll(baseName(k), jsRe("\\.csv$", "i"), "").lowercase().replace("_", "").replace(" ", "")

private fun pick(files: Map<String, String>, name: String): List<Map<String, String>> {
    val target = name.lowercase().replace(" ", "")
    val k = files.keys.firstOrNull { normFileKey(it) == target }
    return if (k != null) parseCsv(files[k]!!) else emptyList()
}

private fun g(r: Map<String, String>, vararg keys: String): String { for (k in keys) if (!r[k].isNullOrEmpty()) return r[k]!!; return "" }
private fun ym(s: String): String? { if (s.isEmpty()) return null; val t = parseToken(s); return if (t != null && t.ym != null) t.ym else null }

private val LEVELS = listOf(
    jsRe("native|bilingual", "i") to "native",
    jsRe("full professional", "i") to "fluent",
    jsRe("professional working", "i") to "advanced",
    jsRe("limited working", "i") to "intermediate",
    jsRe("elementary", "i") to "basic")

fun importLinkedInCsv(files: Map<String, String>): Any? {
    val fields = ArrayList<Any?>(); val unmapped = ArrayList<Any?>()
    fun F(path: String, c: Double = 1.0) { val o = JObj(); o["path"] = path; o["confidence"] = c; fields.add(o) }
    val loc0 = run {
        val sample = (pick(files, "Profile") + pick(files, "Positions")).joinToString(" ") { r -> r.values.joinToString(" ") }
        detectLocale(sample)
    }
    fun lt(s: String, neutral: Boolean = false, loc: String = "en"): Any? {
        return if (hasArabic(s) && arabicRatio(s) > 0.2) { val o = JObj(); o["ar"] = s; o }
        else if (neutral && !hasArabic(s)) { val o = JObj(); o["und"] = s; o }
        else { val o = JObj(); o[loc] = s; o }
    }
    fun L(s: String, n: Boolean = false) = lt(s, n, if (loc0 == "ar") "en" else loc0)
    val profile = JObj(); val personal = JObj(); val fullName = JObj(); personal["fullName"] = fullName; profile["personal"] = personal
    val pr = pick(files, "Profile").firstOrNull()
    if (pr != null) {
        val name = listOf(g(pr, "first name"), g(pr, "last name")).filter { it.isNotEmpty() }.joinToString(" ")
        if (name.isNotEmpty()) { personal["fullName"] = L(name); F("personal.fullName") }
        if (g(pr, "headline").isNotEmpty()) { personal["headline"] = L(g(pr, "headline")); F("personal.headline") }
        if (g(pr, "summary").isNotEmpty()) { profile["summary"] = L(g(pr, "summary")); F("summary") }
        val geo = g(pr, "geo location", "location")
        if (geo.isNotEmpty()) {
            val parts = geo.split(',').map { jsReplaceAll(it, jsRe("^\\s+|\\s+$", "g"), "") }
            personal["city"] = L(parts[0]); F("personal.city", 0.9)
            if (parts.size > 1) { personal["country"] = L(parts[parts.size - 1]); F("personal.country", 0.8) }
        }
        val bd = g(pr, "birth date"); val bdIso = if (bd.isNotEmpty()) parseFullDate(bd) else null
        if (bdIso != null) { personal["birthDate"] = bdIso; F("personal.birthDate", 0.9) }
        val sites = g(pr, "websites")
        if (sites.isNotEmpty()) {
            val urls = jsReplaceAll(sites, jsRe("[\\[\\]]", "g"), "").let { jsSplit(it, jsRe("[,;]")) }.map {
                jsReplaceAll(jsReplaceAll(it, jsRe("^[^:]*:(?=https?)"), ""), jsRe("^\\s+|\\s+$", "g"), "")
            }.filter { jsMatch(it, jsRe("^(https?://|www\\.)")) != null }
            if (urls.isNotEmpty()) {
                val links = ArrayList<Any?>()
                urls.forEachIndexed { i, u -> val o = JObj(); o["id"] = "web${i + 1}"; o["url"] = u; links.add(o); F("personal.links.web${i + 1}") }
                personal["links"] = links
            }
        }
    }
    val em = pick(files, "Email Addresses")
    val prim = em.firstOrNull { jsMatch(g(it, "primary"), jsRe("yes|true", "i")) != null } ?: em.firstOrNull()
    if (prim != null && g(prim, "email address").isNotEmpty()) { personal["email"] = g(prim, "email address"); F("personal.email") }
    val ph = pick(files, "PhoneNumbers").firstOrNull()
    if (ph != null && g(ph, "number").isNotEmpty()) { personal["phone"] = g(ph, "number"); F("personal.phone") }
    val pos = pick(files, "Positions")
    if (pos.isNotEmpty()) {
        val arr = ArrayList<Any?>()
        pos.forEachIndexed { i, r ->
            val id = "e${i + 1}"; val it = JObj()
            it["id"] = id; it["title"] = L(g(r, "title")); it["company"] = L(g(r, "company name"), true)
            F("experience.$id.title"); F("experience.$id.company")
            if (g(r, "location").isNotEmpty()) { it["location"] = L(g(r, "location")); F("experience.$id.location") }
            val s = ym(g(r, "started on")); if (s != null) { it["start"] = s; F("experience.$id.start") }
            val fin = g(r, "finished on")
            if (fin.isNotEmpty()) { val e = ym(fin); if (e != null) { it["end"] = e; F("experience.$id.end") } }
            else if (s != null) { it["end"] = null; F("experience.$id.end", 0.8) }
            val d = g(r, "description")
            if (d.isNotEmpty()) {
                val parts = jsSplit(d, jsRe("\\n+|\\s*[•●▪]\\s*")).map { jsReplaceAll(jsReplaceAll(it, jsRe("^[-–*]\\s*"), ""), jsRe("^\\s+|\\s+$", "g"), "") }.filter { it.isNotEmpty() }
                val bl = ArrayList<Any?>()
                parts.forEachIndexed { k, p0 -> F("experience.$id.bullets.b${k + 1}", 0.95); val o = JObj(); o["id"] = "b${k + 1}"; o["text"] = L(p0); bl.add(o) }
                it["bullets"] = bl
            }
            arr.add(it)
        }
        profile["experience"] = arr
    }
    val edu = pick(files, "Education")
    if (edu.isNotEmpty()) {
        val arr = ArrayList<Any?>()
        edu.forEachIndexed { i, r ->
            val id = "d${i + 1}"; val it = JObj()
            it["id"] = id; it["school"] = L(g(r, "school name"), true); F("education.$id.school")
            val deg = g(r, "degree name"); if (deg.isNotEmpty()) { it["degree"] = L(deg); F("education.$id.degree") }
            val s = ym(g(r, "start date")); val e = ym(g(r, "end date"))
            if (s != null) { it["start"] = s; F("education.$id.start") }; if (e != null) { it["end"] = e; F("education.$id.end") }
            val notes = listOf(g(r, "notes"), g(r, "activities")).filter { it.isNotEmpty() }.joinToString(" ")
            if (notes.isNotEmpty()) { it["details"] = L(notes); F("education.$id.details", 0.9) }
            arr.add(it)
        }
        profile["education"] = arr
    }
    val sk = pick(files, "Skills")
    if (sk.isNotEmpty()) {
        val arr = ArrayList<Any?>(); var i = 0
        for (r in sk) { if (g(r, "name").isEmpty()) continue; i++; F("skills.s$i.name"); val o = JObj(); o["id"] = "s$i"; o["name"] = L(g(r, "name"), true); arr.add(o) }
        profile["skills"] = arr
    }
    val lg = pick(files, "Languages")
    if (lg.isNotEmpty()) {
        val arr = ArrayList<Any?>(); var i = 0
        for (r in lg) {
            if (g(r, "name").isEmpty()) continue; i++
            val o = JObj(); o["id"] = "l$i"; o["name"] = L(g(r, "name")); F("languages.l$i.name")
            val lv = LEVELS.firstOrNull { jsMatch(g(r, "proficiency"), it.first) != null }
            if (lv != null) { o["level"] = lv.second; F("languages.l$i.level", 0.85) }
            arr.add(o)
        }
        profile["languages"] = arr
    }
    val ce = pick(files, "Certifications")
    if (ce.isNotEmpty()) {
        val arr = ArrayList<Any?>(); var i = 0
        for (r in ce) {
            if (g(r, "name").isEmpty()) continue; i++
            val id = "c$i"; val o = JObj(); o["id"] = id; o["name"] = L(g(r, "name")); F("certifications.$id.name")
            if (g(r, "authority").isNotEmpty()) { o["issuer"] = L(g(r, "authority"), true); F("certifications.$id.issuer") }
            val d = ym(g(r, "started on")); if (d != null) { o["date"] = d; F("certifications.$id.date") }
            if (g(r, "url").isNotEmpty()) o["url"] = g(r, "url")
            arr.add(o)
        }
        profile["certifications"] = arr
    }
    val pj = pick(files, "Projects")
    if (pj.isNotEmpty()) {
        val arr = ArrayList<Any?>(); var i = 0
        for (r in pj) {
            if (g(r, "title").isEmpty()) continue; i++
            val id = "p$i"; val o = JObj(); o["id"] = id; o["name"] = L(g(r, "title"), true); F("projects.$id.name")
            if (g(r, "description").isNotEmpty()) { o["description"] = L(g(r, "description")); F("projects.$id.description") }
            if (g(r, "url").isNotEmpty()) o["url"] = g(r, "url")
            val s = ym(g(r, "started on")); val e = ym(g(r, "finished on"))
            if (s != null) o["start"] = s; if (e != null) o["end"] = e
            arr.add(o)
        }
        profile["projects"] = arr
    }
    val known = setOf("profile", "positions", "education", "skills", "languages", "certifications", "projects", "emailaddresses", "phonenumbers")
    for (k in files.keys) { if (!known.contains(normFileKey(k))) unmapped.add(baseName(k)) }
    val summary = JObj()
    for (k in listOf("experience", "education", "skills", "languages", "certifications", "projects")) {
        val v = profile[k]; if (v is List<*>) summary[k] = v.size.toDouble()
    }
    val out = JObj()
    out["source"] = "linkedin-csv"; out["detectedLocale"] = loc0; out["profile"] = profile
    out["fields"] = fields; out["unmapped"] = unmapped; out["summary"] = summary
    return out
}
