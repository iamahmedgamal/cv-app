// JSON Resume (jsonresume.org schema v1) -> profile. Exact mapping. Port of src/jsonresume.ts.
package app.cvbuilder.importer

private fun jsStr(v: Any?): String = when (v) {
    null -> ""
    is String -> v
    is Double -> jsNum(v)
    is Int -> v.toString()
    is Long -> v.toString()
    is Boolean -> v.toString()
    else -> v.toString()
}

@Suppress("UNCHECKED_CAST")
fun importJsonResume(input: Any?, locale: String? = null): Map<String, Any?> {
    val j: Any? = if (input is String) {
        try { Json.parse(input) } catch (e: Exception) { throw ImportError("bad_json", "This file is not valid JSON.") }
    } else input
    val jo = j as? Map<String, Any?>
    if (jo == null || !jsTruthy(jo["basics"]) && !jsTruthy(jo["work"]) && !jsTruthy(jo["education"]) && !jsTruthy(jo["skills"]))
        throw ImportError("not_json_resume", "This JSON does not look like a JSON Resume file (no basics, work, education or skills).")
    val loc = locale ?: (if (hasArabic(Json.canonical(jo["basics"] ?: JObj()) + Json.canonical(jo["work"] ?: emptyList<Any?>()))) "ar" else "en")
    fun lt(s0: Any?, neutral: Boolean = false): LinkedHashMap<String, String> {
        val s = jsStr(s0).trim(); if (s.isEmpty()) return LinkedHashMap()
        if (hasArabic(s) && arabicRatio(s) > 0.2) return linkedMapOf("ar" to s)
        if (neutral) return linkedMapOf("und" to s)
        return linkedMapOf((if (loc == "ar") "en" else loc) to s)
    }
    fun ym(s: Any?): String? {
        if (!jsTruthy(s)) return null
        val m = jsMatch(jsStr(s), jsRe("^(\\d{4})(?:-(\\d{2}))?")) ?: return null
        return if (m[2] != null) "${m[1]}-${m[2]}" else m[1]
    }
    val fields = ArrayList<JObj>()
    fun F(p: String, c: Double = 1.0) { val f = JObj(); f["path"] = p; f["confidence"] = c; fields.add(f) }
    val b = (jo["basics"] as? Map<String, Any?>) ?: emptyMap()
    val p = JObj(); val personal = JObj(); p["personal"] = personal
    personal["fullName"] = lt(b["name"])
    F("personal.fullName", if (jsTruthy(b["name"])) 1.0 else 0.0)
    if (jsTruthy(b["label"])) { personal["headline"] = lt(b["label"]); F("personal.headline") }
    if (jsTruthy(b["email"])) { personal["email"] = b["email"]; F("personal.email") }
    if (jsTruthy(b["phone"])) { personal["phone"] = b["phone"]; F("personal.phone") }
    val bloc = b["location"] as? Map<String, Any?>
    if (jsTruthy(bloc?.get("city"))) { personal["city"] = lt(bloc!!["city"]); F("personal.city") }
    if (jsTruthy(bloc?.get("countryCode")) || jsTruthy(bloc?.get("country"))) { personal["country"] = lt(if (jsTruthy(bloc?.get("country"))) bloc!!["country"] else bloc!!["countryCode"]); F("personal.country", if (jsTruthy(bloc?.get("country"))) 1.0 else 0.7) }
    if (jsTruthy(bloc?.get("address"))) { personal["address"] = lt(bloc!!["address"]); F("personal.address") }
    val links = ArrayList<JObj>()
    if (jsTruthy(b["url"])) { val li = JObj(); li["id"] = "web"; li["url"] = b["url"]; links.add(li) }
    val profiles = (b["profiles"] as? List<Any?>) ?: emptyList()
    profiles.forEachIndexed { i, pr0 ->
        val pr = pr0 as? Map<String, Any?> ?: return@forEachIndexed
        if (!jsTruthy(pr["url"])) return@forEachIndexed
        val base0 = jsStr(if (jsTruthy(pr["network"])) pr["network"] else ("p" + i)).lowercase().replace(Regex("[^a-z0-9]"), "").take(10)
        val base = if (base0.isEmpty()) "p" + i else base0
        val id = if (links.any { it["id"] == base }) base.take(10 - i.toString().length) + i else base
        val li = JObj(); li["id"] = id; li["url"] = pr["url"]; links.add(li)
    }
    if (links.isNotEmpty()) { personal["links"] = links; for (l in links) F("personal.links.${l["id"]}") }
    if (jsTruthy(b["summary"])) { p["summary"] = lt(b["summary"]); F("summary") }
    val work = jo["work"] as? List<Any?>
    if (!work.isNullOrEmpty()) {
        p["experience"] = work.mapIndexed { i, w0 ->
            val w = w0 as? Map<String, Any?> ?: emptyMap()
            val id = "e" + (i + 1); val it = JObj()
            it["id"] = id; it["title"] = lt(w["position"]); it["company"] = lt(if (jsTruthy(w["name"])) w["name"] else w["company"], true)
            F("experience.$id.title", if (jsTruthy(w["position"])) 1.0 else 0.0)
            F("experience.$id.company", if (jsTruthy(w["name"])) 1.0 else 0.0)
            if (jsTruthy(w["location"])) it["location"] = lt(w["location"])
            val s = ym(w["startDate"]); val e = ym(w["endDate"])
            if (s != null) { it["start"] = s; F("experience.$id.start") }
            if (e != null) { it["end"] = e; F("experience.$id.end") }
            else if (s != null) { it["end"] = null; F("experience.$id.end", 0.8) }
            val hl: List<Any?> = run {
                val h = w["highlights"] as? List<Any?>
                if (h != null && h.isNotEmpty()) h
                else if (jsTruthy(w["summary"])) jsStr(w["summary"]).split(Regex("\\n+"))
                else emptyList()
            }
            if (hl.isNotEmpty()) {
                it["bullets"] = hl.mapIndexed { k, h ->
                    F("experience.$id.bullets.b${k + 1}")
                    val bi = JObj(); bi["id"] = "b" + (k + 1); bi["text"] = lt(jsStr(h)); bi
                }
            }
            it
        }
    }
    val edu = jo["education"] as? List<Any?>
    if (!edu.isNullOrEmpty()) {
        p["education"] = edu.mapIndexed { i, e0 ->
            val e = e0 as? Map<String, Any?> ?: emptyMap()
            val id = "d" + (i + 1); val it = JObj()
            it["id"] = id; it["school"] = lt(e["institution"], true)
            F("education.$id.school", if (jsTruthy(e["institution"])) 1.0 else 0.0)
            val deg = listOf(e["studyType"]).filter { jsTruthy(it) }.joinToString(" ") { jsStr(it) }
            if (deg.isNotEmpty()) { it["degree"] = lt(deg); F("education.$id.degree") }
            if (jsTruthy(e["area"])) { it["field"] = lt(e["area"]); F("education.$id.field") }
            val s = ym(e["startDate"]); val en = ym(e["endDate"])
            if (s != null) it["start"] = s; if (en != null) it["end"] = en
            if (jsTruthy(e["score"])) it["grade"] = lt(e["score"])
            it
        }
    }
    val skills = jo["skills"] as? List<Any?>
    if (!skills.isNullOrEmpty()) {
        var n = 0; val arr = ArrayList<JObj>(); p["skills"] = arr
        for (s0 in skills) {
            val s = s0 as? Map<String, Any?> ?: continue
            val kw = s["keywords"] as? List<Any?>
            if (!kw.isNullOrEmpty()) {
                for (k in kw) {
                    n++
                    val sk = JObj(); sk["id"] = "s$n"; sk["name"] = lt(k, true)
                    if (jsTruthy(s["name"])) sk["group"] = lt(s["name"])
                    arr.add(sk); F("skills.s$n.name")
                }
            } else if (jsTruthy(s["name"])) {
                n++
                val lv = mapOf("expert" to "expert", "master" to "expert", "advanced" to "advanced", "intermediate" to "intermediate", "basic" to "basic", "beginner" to "basic")[jsStr(s["level"]).lowercase()]
                val sk = JObj(); sk["id"] = "s$n"; sk["name"] = lt(s["name"], true)
                if (lv != null) sk["level"] = lv
                arr.add(sk); F("skills.s$n.name")
            }
        }
    }
    val LV = mapOf("native" to "native", "fluent" to "fluent", "advanced" to "advanced", "intermediate" to "intermediate", "basic" to "basic", "beginner" to "basic", "native speaker" to "native")
    val langs = jo["languages"] as? List<Any?>
    if (!langs.isNullOrEmpty()) {
        p["languages"] = langs.mapIndexed { i, l0 ->
            val l = l0 as? Map<String, Any?> ?: emptyMap()
            val o = JObj(); o["id"] = "l" + (i + 1); o["name"] = lt(if (jsTruthy(l["language"])) l["language"] else l["name"])
            F("languages.l${i + 1}.name")
            val lv = LV[jsStr(l["fluency"]).lowercase()]
            if (lv != null) { o["level"] = lv; F("languages.l${i + 1}.level", 0.8) }
            val c = jsMatch(jsStr(l["fluency"]), jsRe("\\b[ABC][12]\\b")); if (c != null) o["cefr"] = c[0]
            o
        }
    }
    val certs = jo["certificates"] as? List<Any?>
    if (!certs.isNullOrEmpty()) {
        p["certifications"] = certs.mapIndexed { i, c0 ->
            val c = c0 as? Map<String, Any?> ?: emptyMap()
            val o = JObj(); o["id"] = "c" + (i + 1); o["name"] = lt(c["name"]); F("certifications.c${i + 1}.name")
            if (jsTruthy(c["issuer"])) o["issuer"] = lt(c["issuer"], true)
            val d = ym(c["date"]); if (d != null) o["date"] = d
            if (jsTruthy(c["url"])) o["url"] = c["url"]
            o
        }
    }
    val projects = jo["projects"] as? List<Any?>
    if (!projects.isNullOrEmpty()) {
        p["projects"] = projects.mapIndexed { i, x0 ->
            val x = x0 as? Map<String, Any?> ?: emptyMap()
            val o = JObj(); o["id"] = "p" + (i + 1); o["name"] = lt(x["name"], true); F("projects.p${i + 1}.name")
            if (jsTruthy(x["description"])) o["description"] = lt(x["description"])
            if (jsTruthy(x["url"])) o["url"] = x["url"]
            val s = ym(x["startDate"]); val e = ym(x["endDate"])
            if (s != null) o["start"] = s; if (e != null) o["end"] = e
            o
        }
    }
    val awards = jo["awards"] as? List<Any?>
    if (!awards.isNullOrEmpty()) {
        p["awards"] = awards.mapIndexed { i, x0 ->
            val x = x0 as? Map<String, Any?> ?: emptyMap()
            val o = JObj(); o["id"] = "a" + (i + 1); o["name"] = lt(x["title"]); F("awards.a${i + 1}.name")
            if (jsTruthy(x["awarder"])) o["issuer"] = lt(x["awarder"], true)
            val d = ym(x["date"]); if (d != null) o["date"] = d
            if (jsTruthy(x["summary"])) o["details"] = lt(x["summary"])
            o
        }
    }
    val refs = jo["references"] as? List<Any?>
    if (!refs.isNullOrEmpty()) {
        p["references"] = refs.mapIndexed { i, x0 ->
            val x = x0 as? Map<String, Any?> ?: emptyMap()
            F("references.r${i + 1}.name")
            val o = JObj(); o["id"] = "r" + (i + 1); o["name"] = lt(x["name"])
            if (jsTruthy(x["reference"])) o["role"] = lt(jsStr(x["reference"]).take(120))
            o
        }
    }
    val unmapped = ArrayList<String>()
    val skippedSections = ArrayList<JObj>()
    for (k in listOf("volunteer", "publications", "interests")) {
        val v = jo[k] as? List<Any?>
        if (!v.isNullOrEmpty()) { val s = JObj(); s["section"] = k; s["count"] = v.size; skippedSections.add(s) }
    }
    val summary = JObj()
    for (k in listOf("experience", "education", "skills", "languages", "certifications", "projects", "awards", "references")) {
        val v = p[k]; if (v != null) summary[k] = (v as List<*>).size
    }
    val out = JObj()
    out["source"] = "json-resume"; out["detectedLocale"] = loc; out["profile"] = p; out["fields"] = fields
    out["unmapped"] = unmapped; out["skippedSections"] = skippedSections; out["summary"] = summary
    return out
}
