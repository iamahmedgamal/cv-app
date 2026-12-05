// Export side: JSON Resume, Markdown, backup. Pure functions, no network. Port of src/export.ts.
package app.cvbuilder.importer

/** Pick the text for a locale: exact, then language-neutral, then the first available. Never translates. */
@Suppress("UNCHECKED_CAST")
fun pickText(lt: Any?, locale: String? = null): String {
    if (lt !is Map<*, *>) return ""
    val m = lt as Map<String, Any?>
    val base = locale?.split("-")?.get(0) ?: ""
    val k = if (locale != null && m.containsKey(locale)) locale else if (base.isNotEmpty() && m.containsKey(base)) base else null
    if (k != null) return (m[k] as? String ?: "").trim()
    if (m.containsKey("und")) return (m["und"] as String).trim()
    val first = m.values.firstOrNull()
    return ((first as? String) ?: "").trim()
}

private fun dateOut(s: Any?): String? = if (s is String && jsRe("^\\d{4}(-\\d{2})?$").test(s)) s else null
private val FLUENCY = mapOf("native" to "Native speaker", "fluent" to "Fluent", "advanced" to "Advanced", "intermediate" to "Intermediate", "basic" to "Basic")

/** JS strip(): drop null/''/empty-array values. */
private fun strip(o: JObj): JObj {
    val it = o.keys.toList()
    for (k in it) { val v = o[k]; if (v == null || v == "" || (v is List<*> && v.isEmpty())) o.remove(k) }
    return o
}

private fun objOf(vararg pairs: Pair<String, Any?>): JObj { val o = JObj(); for ((k, v) in pairs) o[k] = v; return o }

@Suppress("UNCHECKED_CAST")
private fun itemsFor(cv: Map<String, Any?>?, kind: String, items: List<Any?>): List<Any?> {
    val secs = (cv?.get("sections") as? List<Any?>) ?: emptyList()
    val sec = secs.firstOrNull { (it as? Map<*, *>)?.get("kind") == kind } as? Map<String, Any?>
    val ids = sec?.get("itemIds")
    if (ids !is List<*>) return items
    return ids.mapNotNull { id -> items.firstOrNull { (it as? Map<*, *>)?.get("id") == id } }
}

@Suppress("UNCHECKED_CAST")
private fun deepCopy(v: Any?): Any? = when (v) {
    is Map<*, *> -> { val o = JObj(); for ((k, x) in v as Map<String, Any?>) o[k] = deepCopy(x); o }
    is List<*> -> v.map { deepCopy(it) }
    else -> v
}

/** A copy of the profile as one CV shows it: hidden sections, items and contact fields removed, text overrides applied. */
@Suppress("UNCHECKED_CAST")
private fun applyCv(doc: Any?, cvId: String): Map<String, Any?> {
    val d = doc as? Map<String, Any?>
    val base = d?.get("profile") as? Map<String, Any?>
    if (base?.get("personal") !is Map<*, *>) throw ImportError("not_profile", "There is no profile to export.")
    val cvs = (d?.get("cvs") as? List<Any?>) ?: emptyList()
    val cv = cvs.firstOrNull { (it as? Map<*, *>)?.get("id") == cvId } as? Map<String, Any?>
        ?: throw ImportError("cv_not_found", "That CV was not found in this document.")
    val cvFields = cv["fields"] as? Map<String, Any?> ?: emptyMap()
    fun fv(path: String) = cvFields[path] as? Map<String, Any?>
    fun hidden(path: String): Boolean { val f = fv(path) ?: return false; return f["visible"] == false || f["display"] == "hidden" }
    val secOff = ((cv["sections"] as? List<Any?>) ?: emptyList()).filter { (it as? Map<*, *>)?.get("visible") == false }.map { (it as Map<String, Any?>)["kind"] as String }.toSet()
    val overrides = cv["overrides"] as? Map<String, Any?> ?: emptyMap()
    val p = deepCopy(base) as JObj
    val personal = p["personal"] as JObj
    for (k in personal.keys.toList()) {
        if (hidden("personal.$k")) { personal.remove(k); continue }
        if (overrides.containsKey("personal.$k")) personal[k] = overrides["personal.$k"]
    }
    val links = personal["links"] as? MutableList<Any?>
    if (links != null) personal["links"] = links.filter { !hidden("personal.links." + (it as Map<*, *>)["id"]) }
    if (secOff.contains("summary") || hidden("summary")) p.remove("summary")
    else if (p.containsKey("summary")) p["summary"] = if (overrides.containsKey("summary")) overrides["summary"] else p["summary"]
    val SECTION_KEY = listOf("experience", "education", "skills", "languages", "certifications", "projects", "courses", "awards", "references")
    for (kind in SECTION_KEY) {
        val arr = p[kind] as? List<Any?> ?: continue
        val mapped = if (secOff.contains(kind)) emptyList() else itemsFor(cv, kind, arr).filter { !hidden("$kind." + (it as Map<*, *>)["id"]) }.map { i0 ->
            val i = i0 as Map<String, Any?>
            val it = LinkedHashMap(i)
            for (k in it.keys.toList()) {
                if (k == "id") continue
                if (hidden("$kind.${i["id"]}.$k")) { it.remove(k); continue }
                if (overrides.containsKey("$kind.${i["id"]}.$k")) it[k] = overrides["$kind.${i["id"]}.$k"]
            }
            val bullets = it["bullets"] as? List<Any?>
            if (bullets != null) it["bullets"] = bullets.filter { !hidden("$kind.${i["id"]}.bullets." + (it as Map<*, *>)["id"]) }.map { b0 ->
                val b = LinkedHashMap(b0 as Map<String, Any?>)
                val bp = "$kind.${i["id"]}.bullets.${b["id"]}"
                b["text"] = if (overrides.containsKey(bp)) overrides[bp] else b["text"]
                b
            }
            it
        }
        p[kind] = mapped
    }
    return p
}

/** Profile -> JSON Resume v1. See src/export.ts for the mapping contract. */
@Suppress("UNCHECKED_CAST")
fun exportJsonResume(input: Any?, locale: String? = null, cvId: String? = null): Any? {
    var p = (input as? Map<String, Any?>)?.get("profile") ?: input
    if (cvId != null) p = applyCv(input, cvId)
    val loc = locale
    fun t(x: Any?) = pickText(x, loc)
    val pm = p as? Map<String, Any?>
    if (pm == null || pm["personal"] !is Map<*, *>) throw ImportError("not_profile", "There is no profile to export.")
    val pe = pm["personal"] as Map<String, Any?>
    val links = (pe["links"] as? List<Any?>) ?: emptyList()
    val profiles = links.filter { jsTruthy((it as? Map<*, *>)?.get("url")) }.map { l0 ->
        val l = l0 as Map<String, Any?>
        strip(objOf("network" to l["id"], "url" to l["url"], "username" to (if (t(l["label"]).isNotEmpty()) t(l["label"]) else null)))
    }
    val out = JObj()
    out["basics"] = strip(objOf(
        "name" to t(pe["fullName"]), "label" to t(pe["headline"]), "email" to pe["email"], "phone" to pe["phone"], "summary" to t(pm["summary"]),
        "location" to strip(objOf("address" to t(pe["address"]), "city" to t(pe["city"]), "country" to t(pe["country"]))),
        "profiles" to profiles,
    ))
    val basics = out["basics"] as JObj
    if ((basics["location"] as? JObj)?.isEmpty() == true) basics.remove("location")
    out["work"] = ((pm["experience"] as? List<Any?>) ?: emptyList()).map { e0 ->
        val e = e0 as Map<String, Any?>
        strip(objOf("name" to t(e["company"]), "position" to t(e["title"]), "location" to t(e["location"]), "startDate" to dateOut(e["start"]), "endDate" to dateOut(e["end"]),
            "highlights" to ((e["bullets"] as? List<Any?>) ?: emptyList()).map { t((it as Map<String, Any?>)["text"]) }.filter { it.isNotEmpty() }))
    }
    out["education"] = ((pm["education"] as? List<Any?>) ?: emptyList()).map { e0 ->
        val e = e0 as Map<String, Any?>
        strip(objOf("institution" to t(e["school"]), "area" to t(e["field"]), "studyType" to t(e["degree"]), "startDate" to dateOut(e["start"]), "endDate" to dateOut(e["end"]), "score" to t(e["grade"])))
    }
    val groups = LinkedHashMap<String, MutableList<String>>(); val flat = ArrayList<JObj>()
    for (s0 in (pm["skills"] as? List<Any?>) ?: emptyList()) {
        val s = s0 as Map<String, Any?>
        val g = t(s["group"]); val n = t(s["name"]); if (n.isEmpty()) continue
        if (g.isNotEmpty() && s["level"] == null) groups.getOrPut(g) { arrayListOf() }.add(n)
        else flat.add(strip(objOf("name" to n, "level" to s["level"])))
    }
    val skillsArr = ArrayList<Any?>()
    for ((name, keywords) in groups) { val o = JObj(); o["name"] = name; o["keywords"] = keywords; skillsArr.add(o) }
    skillsArr.addAll(flat)
    out["skills"] = skillsArr
    out["languages"] = ((pm["languages"] as? List<Any?>) ?: emptyList()).map { l0 ->
        val l = l0 as Map<String, Any?>
        strip(objOf("language" to t(l["name"]), "fluency" to FLUENCY[l["level"] as? String]))
    }
    out["certificates"] = ((pm["certifications"] as? List<Any?>) ?: emptyList()).map { c0 ->
        val c = c0 as Map<String, Any?>
        strip(objOf("name" to t(c["name"]), "issuer" to t(c["issuer"]), "date" to dateOut(c["date"]), "url" to c["url"]))
    }
    out["projects"] = ((pm["projects"] as? List<Any?>) ?: emptyList()).map { x0 ->
        val x = x0 as Map<String, Any?>
        strip(objOf("name" to t(x["name"]), "description" to t(x["description"]), "url" to x["url"], "startDate" to dateOut(x["start"]), "endDate" to dateOut(x["end"])))
    }
    out["awards"] = ((pm["awards"] as? List<Any?>) ?: emptyList()).map { a0 ->
        val a = a0 as Map<String, Any?>
        strip(objOf("title" to t(a["name"]), "awarder" to t(a["issuer"]), "date" to dateOut(a["date"]), "summary" to t(a["details"])))
    }
    out["references"] = ((pm["references"] as? List<Any?>) ?: emptyList()).map { r0 ->
        val r = r0 as Map<String, Any?>
        strip(objOf("name" to t(r["name"]), "reference" to t(r["role"])))
    }
    for (k in listOf("work", "education", "skills", "languages", "certificates", "projects", "awards", "references")) if ((out[k] as List<*>).isEmpty()) out.remove(k)
    val meta = JObj(); meta["version"] = "v1.0.0"; out["meta"] = meta
    return out
}

private val DEFAULT_ORDER = listOf("summary", "experience", "education", "skills", "languages", "certifications", "projects", "courses", "awards", "references")
private val EN_LABELS = mapOf("section.summary" to "Summary", "section.experience" to "Experience", "section.education" to "Education", "section.skills" to "Skills", "section.languages" to "Languages", "section.certifications" to "Certifications", "section.projects" to "Projects", "section.courses" to "Courses", "section.awards" to "Awards", "section.references" to "References", "present" to "Present", "level.native" to "Native", "level.fluent" to "Fluent", "level.advanced" to "Advanced", "level.intermediate" to "Intermediate", "level.basic" to "Basic", "level.expert" to "Expert")
private val SENSITIVE = listOf("birthDate", "nationality", "maritalStatus", "militaryStatus", "drivingLicense")

/** Plain readable Markdown. Port of exportMarkdown in src/export.ts. */
@Suppress("UNCHECKED_CAST")
fun exportMarkdown(doc: Any?, cvId: String? = null, locale: String? = null, strings: Map<String, String>? = null): String {
    val d = doc as? Map<String, Any?>
    val p = d?.get("profile") as? Map<String, Any?>
    if (p?.get("personal") !is Map<*, *>) throw ImportError("not_profile", "There is no profile to export.")
    val cvs = (d?.get("cvs") as? List<Any?>) ?: emptyList()
    val cv = if (cvId != null) cvs.firstOrNull { (it as? Map<*, *>)?.get("id") == cvId } as? Map<String, Any?> else null
    if (cvId != null && cv == null) throw ImportError("cv_not_found", "That CV was not found in this document.")
    val loc = locale ?: (cv?.get("locale") as? String)
    fun S(k: String) = strings?.get(k) ?: EN_LABELS[k] ?: k
    val cvFields = cv?.get("fields") as? Map<String, Any?> ?: emptyMap()
    fun fv(path: String) = cvFields[path] as? Map<String, Any?>
    fun hidden(path: String): Boolean { val f = fv(path) ?: return false; return f["visible"] == false || f["display"] == "hidden" }
    val overrides = cv?.get("overrides") as? Map<String, Any?> ?: emptyMap()
    fun t(x: Any?, path: String? = null): String {
        val o = if (path != null) overrides[path] else null
        return pickText(if (jsTruthy(o)) o else x, loc)
    }
    val pe = p!!["personal"] as Map<String, Any?>
    val L = ArrayList<String>()
    val name = t(pe["fullName"], "personal.fullName"); if (name.isNotEmpty()) { L.add("# $name"); L.add("") }
    val head = t(pe["headline"], "personal.headline"); if (head.isNotEmpty()) { L.add(head); L.add("") }
    run {
        val c = ArrayList<String>()
        if (!hidden("personal.email")) (pe["email"] as? String)?.let { if (it.isNotEmpty()) c.add(it) }
        if (!hidden("personal.phone")) (pe["phone"] as? String)?.let { if (it.isNotEmpty()) c.add(it) }
        if (!hidden("personal.city")) listOf(t(pe["city"]), t(pe["country"])).filter { it.isNotEmpty() }.joinToString(", ").let { if (it.isNotEmpty()) c.add(it) }
        for (l in (pe["links"] as? List<Any?>) ?: emptyList()) ((l as? Map<*, *>)?.get("url") as? String)?.let { if (it.isNotEmpty()) c.add(it) }
        if (c.isNotEmpty()) { L.add(c.joinToString(" | ")); L.add("") }
    }
    for (key in SENSITIVE) {
        val f = fv("personal.$key")
        val on = if (cv != null) f?.get("visible") == true else false
        if (!on || !pe.containsKey(key)) continue
        val v = if (pe[key] is Map<*, *>) t(pe[key]) else pe[key].toString()
        if (v.isNotEmpty()) L.add("- $key: $v")
    }
    if (L.isNotEmpty() && L[L.size - 1] != "") L.add("")
    val order: List<String> = if (cv != null) ((cv["sections"] as? List<Any?>) ?: emptyList())
        .filter { (it as? Map<*, *>)?.get("visible") != false }
        .sortedBy { ((it as Map<String, Any?>)["order"] as? Number)?.toDouble() ?: 0.0 }
        .map { (it as Map<String, Any?>)["kind"] as String }
    else DEFAULT_ORDER
    fun range(s: Any?, e: Any?): String = if (s is String && s.isNotEmpty()) "$s - ${if (e == null) S("present") else e}" else ""
    fun itemOn(kind: String, id: Any?) = !hidden("$kind.$id")
    for (kind in order) {
        if (kind == "summary") { val s = t(p["summary"], "summary"); if (s.isNotEmpty()) { L.add("## " + S("section.summary")); L.add(""); L.add(s); L.add("") }; continue }
        val sec = p[kind]
        val items = itemsFor(cv, kind, if (sec is List<*>) sec else emptyList()).filter { itemOn(kind, (it as Map<*, *>)["id"]) }
        if (items.isEmpty()) continue
        L.add("## " + S("section.$kind")); L.add("")
        when (kind) {
            "experience" -> for (e0 in items) {
                val e = e0 as Map<String, Any?>
                L.add("### " + listOf(t(e["title"]), t(e["company"])).filter { it.isNotEmpty() }.joinToString(" | "))
                val m = listOf(range(e["start"], e["end"]), t(e["location"])).filter { it.isNotEmpty() }.joinToString(" | ")
                if (m.isNotEmpty()) L.add(m)
                L.add("")
                val bullets = (e["bullets"] as? List<Any?>) ?: emptyList()
                for (b0 in bullets) { val b = b0 as Map<String, Any?>; val x = t(b["text"], "experience.${e["id"]}.bullets.${b["id"]}"); if (x.isNotEmpty()) L.add("- $x") }
                if (bullets.isNotEmpty()) L.add("")
            }
            "education" -> for (e0 in items) {
                val e = e0 as Map<String, Any?>
                L.add("### " + listOf(t(e["degree"]), t(e["field"])).filter { it.isNotEmpty() }.joinToString(" | "))
                val m = listOf(t(e["school"]), range(e["start"], e["end"])).filter { it.isNotEmpty() }.joinToString(" | ")
                if (m.isNotEmpty()) L.add(m)
                if (t(e["grade"]).isNotEmpty()) L.add(t(e["grade"]))
                if (t(e["details"]).isNotEmpty()) L.add(t(e["details"]))
                L.add("")
            }
            "skills" -> {
                val by = LinkedHashMap<String, MutableList<String>>()
                for (s0 in items) {
                    val s = s0 as Map<String, Any?>
                    val g = t(s["group"]); val n = t(s["name"]) + (if (s["level"] != null) " (${S("level." + s["level"])})" else "")
                    by.getOrPut(g) { arrayListOf() }.add(n)
                }
                for ((g, ns) in by) L.add(if (g.isNotEmpty()) "- $g: ${ns.joinToString(", ")}" else "- ${ns.joinToString(", ")}")
                L.add("")
            }
            "languages" -> {
                for (l0 in items) {
                    val l = l0 as Map<String, Any?>
                    L.add("- " + listOf(t(l["name"]), if (l["level"] != null) S("level." + l["level"]) else "", (l["cefr"] as? String) ?: "").filter { it.isNotEmpty() }.joinToString(" | "))
                }
                L.add("")
            }
            "certifications", "courses", "awards" -> {
                for (c0 in items) {
                    val c = c0 as Map<String, Any?>
                    L.add("- " + listOf(t(c["name"]), t(c["issuer"]).ifEmpty { t(c["provider"]) }, (c["date"] as? String) ?: "", (c["url"] as? String) ?: "").filter { it.isNotEmpty() }.joinToString(" | "))
                }
                L.add("")
            }
            "projects" -> for (x0 in items) {
                val x = x0 as Map<String, Any?>
                L.add("### " + t(x["name"]))
                val m = listOf(range(x["start"], x["end"]), (x["url"] as? String) ?: "").filter { it.isNotEmpty() }.joinToString(" | ")
                if (m.isNotEmpty() && (jsTruthy(x["start"]) || jsTruthy(x["url"]))) L.add(m)
                if (t(x["description"]).isNotEmpty()) { L.add(""); L.add(t(x["description"])) }
                L.add("")
            }
            "references" -> {
                for (r0 in items) {
                    val r = r0 as Map<String, Any?>
                    L.add("- " + listOf(t(r["name"]), t(r["role"]), (r["contact"] as? String) ?: "").filter { it.isNotEmpty() }.joinToString(" | "))
                }
                L.add("")
            }
        }
    }
    return jsReplaceAll(L.joinToString("\n"), jsRe("\\n{3,}", "g"), "\n\n").trimEnd() + "\n"
}

/** JSON.stringify(v, null, 1) pretty printer. */
fun jsonPretty(v: Any?): String {
    val sb = StringBuilder()
    fun w(v: Any?, ind: Int) {
        when (v) {
            null -> sb.append("null")
            is Boolean -> sb.append(if (v) "true" else "false")
            is Double -> sb.append(jsNum(v))
            is Int -> sb.append(v)
            is Long -> sb.append(v)
            is String -> { sb.append('"'); for (c in v) when (c) { '"' -> sb.append("\\\""); '\\' -> sb.append("\\\\"); '\n' -> sb.append("\\n"); '\r' -> sb.append("\\r"); '\t' -> sb.append("\\t"); '\b' -> sb.append("\\b"); '\u000C' -> sb.append("\\f"); else -> if (c < ' ') sb.append("\\u%04x".format(c.code)) else sb.append(c) }; sb.append('"') }
            is Map<*, *> -> {
                if (v.isEmpty()) { sb.append("{}"); return }
                sb.append("{\n")
                val entries = v.entries.toList()
                entries.forEachIndexed { i, (k, x) ->
                    sb.append(" ".repeat(ind + 1)).append('"').append(k as String).append("\": ")
                    w(x, ind + 1)
                    if (i < entries.size - 1) sb.append(",")
                    sb.append("\n")
                }
                sb.append(" ".repeat(ind)).append("}")
            }
            is List<*> -> {
                if (v.isEmpty()) { sb.append("[]"); return }
                sb.append("[\n")
                v.forEachIndexed { i, x ->
                    sb.append(" ".repeat(ind + 1))
                    w(x, ind + 1)
                    if (i < v.size - 1) sb.append(",")
                    sb.append("\n")
                }
                sb.append(" ".repeat(ind)).append("]")
            }
            else -> sb.append(v.toString())
        }
    }
    w(v, 0)
    return sb.toString()
}

/** Our own backup: {schemaVersion:1, profile, cvs}. Throws ImportError('backup_invalid') with human issues if broken. */
@Suppress("UNCHECKED_CAST")
fun exportBackup(doc: Any?): String {
    val issues = validateBackup(doc)
    if (issues.isNotEmpty()) throw ImportError("backup_invalid", "The data cannot be saved as a backup.")
    val d = doc as Map<String, Any?>
    val out = JObj()
    out["schemaVersion"] = 1.0
    out["profile"] = d["profile"]
    out["cvs"] = d["cvs"] ?: emptyList<Any?>()
    return jsonPretty(out)
}
