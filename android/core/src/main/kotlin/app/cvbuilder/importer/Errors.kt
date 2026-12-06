// Human import/restore errors. Port of src/errors.ts.
package app.cvbuilder.importer

/**
 * The same 48 sentences exist twice: here, and in the contract catalogs (`contracts/i18n/{en,ar}.json`, the
 * `import.error.*` keys), which the web lane reads. On Android this copy is the one that ships - [humanError] formats
 * from [ErrorsData] and never reads the app's own catalogs for these keys - so a wording change belongs here first and
 * is mirrored to the catalogs afterwards. The two copies are identical in both languages as of this patch; a change to
 * only one of them is invisible on one of the two platforms.
 */
val CATALOGS: Map<String, Map<String, String>> = mapOf("en" to ErrorsData.EN, "ar" to ErrorsData.AR)

/** ImportError.code -> catalog key. */
val CODE_KEYS: Map<String, String> = mapOf(
    "scanned_pdf" to "import.error.scannedPdf", "no_text_layer" to "import.error.noTextLayer", "pdf_encrypted" to "import.error.pdfEncrypted", "pdf_corrupt" to "import.error.pdfCorrupt",
    "bad_docx" to "import.error.badDocx", "empty_docx" to "import.error.emptyDocx", "bad_json" to "import.error.badJson", "not_json_resume" to "import.error.notJsonResume",
    "not_backup" to "import.error.notBackup", "newer_backup" to "import.error.newerBackup", "backup_invalid" to "import.error.backupInvalid", "not_profile" to "import.error.noProfile",
    "cv_not_found" to "import.error.cvNotFound", "ai_disabled" to "import.error.aiDisabled", "ai_rate_limited" to "import.error.aiRateLimited", "ai_failed" to "import.error.aiFailed", "ai_bad_shape" to "import.error.aiBadShape", "empty_text" to "import.error.emptyText",
)

private val SECTION_NAMES: Map<String, Map<String, String>> = mapOf(
    "en" to mapOf("personal" to "Personal details", "summary" to "Summary", "experience" to "Experience", "education" to "Education", "skills" to "Skills", "languages" to "Languages", "certifications" to "Certifications", "projects" to "Projects", "courses" to "Courses", "awards" to "Awards", "references" to "References", "cvs" to "CVs"),
    "ar" to mapOf("personal" to "البيانات الشخصية", "summary" to "نبذة مهنية", "experience" to "الخبرة العملية", "education" to "التعليم", "skills" to "المهارات", "languages" to "اللغات", "certifications" to "الشهادات", "projects" to "المشاريع", "courses" to "الدورات", "awards" to "الجوائز", "references" to "المراجع", "cvs" to "السير الذاتية"),
)
private val FIELD_NAMES: Map<String, Map<String, String>> = mapOf(
    "en" to mapOf("start" to "start date", "end" to "end date", "date" to "date", "title" to "job title", "company" to "company", "degree" to "degree", "school" to "school", "name" to "name", "level" to "level", "email" to "email", "phone" to "phone", "bullets" to "bullet points", "id" to "item code"),
    "ar" to mapOf("start" to "تاريخ البداية", "end" to "تاريخ النهاية", "date" to "التاريخ", "title" to "المسمى الوظيفي", "company" to "جهة العمل", "degree" to "الدرجة العلمية", "school" to "الجامعة أو المدرسة", "name" to "الاسم", "level" to "المستوى", "email" to "البريد الإلكتروني", "phone" to "الهاتف", "bullets" to "النقاط", "id" to "رمز العنصر"),
)

private fun fill(s: String, p: Map<String, Any?>): String {
    val m = jsRe("\\{(\\w+)\\}", "g").pattern.matcher(s)
    val sb = StringBuffer()
    while (m.find()) {
        val v = p[m.group(1)]
        m.appendReplacement(sb, java.util.regex.Matcher.quoteReplacement(if (v == null) "" else if (v is Double) jsNum(v) else v.toString()))
    }
    m.appendTail(sb)
    return sb.toString()
}

private fun base(loc: String?): String {
    val b = loc?.split("-")?.get(0)
    return if (b != null && CATALOGS.containsKey(b)) b else "en"
}

data class Issue(val key: String, val params: Map<String, Any?> = emptyMap())

/** Check a backup document and list every problem in user terms. Empty list means it can be restored. */
@Suppress("UNCHECKED_CAST")
fun validateBackup(doc: Any?): List<Issue> {
    val out = ArrayList<Issue>()
    fun bad(key: String, params: Map<String, Any?> = emptyMap()) { out.add(Issue(key, params)) }
    if (doc !is Map<*, *>) { bad("import.error.notBackup"); return out }
    if (doc["schemaVersion"] != 1.0 && doc["schemaVersion"] != 1) {
        val sv = doc["schemaVersion"] as? Number
        bad(if (sv != null && sv.toDouble() > 1) "import.error.newerBackup" else "import.error.notBackup"); return out
    }
    val p = doc["profile"] as? Map<String, Any?>
    if (p == null || p["personal"] !is Map<*, *>) { bad("import.error.noProfile"); return out }
    val personal = p["personal"] as Map<String, Any?>
    fun isL(x: Any?) = x is Map<*, *> && x.values.all { it is String }
    val YM = jsRe("^\\d{4}(-\\d{2})?$"); val ID = jsRe("^[a-z0-9][a-z0-9_-]{0,39}$")
    for (k in listOf("fullName", "headline", "city", "country", "address")) if (personal.containsKey(k) && !isL(personal[k])) bad("import.error.backupBadField", mapOf("section" to "personal", "item" to 0, "field" to k))
    if (p.containsKey("summary") && !isL(p["summary"])) bad("import.error.backupBadField", mapOf("section" to "summary", "item" to 0, "field" to "name"))
    val LT = linkedMapOf("experience" to listOf("title", "company", "location"), "education" to listOf("degree", "field", "school", "grade"), "skills" to listOf("name", "group"), "languages" to listOf("name"), "certifications" to listOf("name", "issuer"), "projects" to listOf("name", "description"), "courses" to listOf("name", "provider"), "awards" to listOf("name", "issuer", "details"), "references" to listOf("name", "role"))
    val DT = listOf("start", "end", "date")
    for ((kind, fields) in LT) {
        if (!p.containsKey(kind)) continue
        val arr = p[kind]
        if (arr !is List<*>) { bad("import.error.backupBadSection", mapOf("section" to kind)); continue }
        val seen = HashSet<String>()
        arr.forEachIndexed { i, it0 ->
            val n = i + 1
            if (it0 !is Map<*, *>) { bad("import.error.backupBadItem", mapOf("section" to kind, "item" to n)); return@forEachIndexed }
            val it = it0 as Map<String, Any?>
            val id = it["id"]
            if (id !is String || !ID.test(id)) bad("import.error.backupBadField", mapOf("section" to kind, "item" to n, "field" to "id"))
            else if (seen.contains(id)) bad("import.error.backupDuplicate", mapOf("section" to kind, "item" to n)) else seen.add(id)
            for (f in fields) if (it.containsKey(f) && !isL(it[f])) bad("import.error.backupBadField", mapOf("section" to kind, "item" to n, "field" to f))
            for (f in DT) if (it.containsKey(f) && it[f] != null && !(it[f] is String && YM.test(it[f] as String))) bad("import.error.backupBadDate", mapOf("section" to kind, "item" to n, "field" to f, "value" to it[f].toString().take(20)))
        }
    }
    if (doc.containsKey("cvs") && doc["cvs"] !is List<*>) bad("import.error.backupBadSection", mapOf("section" to "cvs"))
    else (doc["cvs"] as? List<*>)?.forEachIndexed { i, c ->
        if (c !is Map<*, *> || c["id"] !is String || c["locale"] !is String || c["sections"] !is List<*>) bad("import.error.backupBadItem", mapOf("section" to "cvs", "item" to i + 1))
    }
    return out
}

/** Turn any thrown import/restore error (or an Issue) into a message a person can act on. */
fun humanError(e: Any?, locale: String? = null): Map<String, Any?> {
    val loc = base(locale); val cat = CATALOGS[loc]!!; val en = CATALOGS["en"]!!
    var key: String; var params: Map<String, Any?> = emptyMap()
    if (e is Issue || (e is Map<*, *> && (e["key"] as? String)?.startsWith("import.error.") == true)) {
        key = if (e is Issue) e.key else (e as Map<*, *>)["key"] as String
        params = if (e is Issue) e.params else ((e as Map<*, *>)["params"] as? Map<String, Any?>) ?: emptyMap()
    } else if (e is ImportError) { key = CODE_KEYS[e.code] ?: "import.error.unknown" }
    else if (e is Exception && e.javaClass.simpleName == "PasswordException") key = "import.error.pdfEncrypted"
    else if (e is Exception && (e.javaClass.simpleName == "InvalidPDFException" || e.javaClass.simpleName == "FormatError")) key = "import.error.pdfCorrupt"
    else key = "import.error.unknown"
    val p = LinkedHashMap(params)
    val sec = p["section"] as? String
    if (sec != null) p["section"] = SECTION_NAMES[loc]?.get(sec) ?: SECTION_NAMES["en"]!![sec] ?: sec
    val fld = p["field"] as? String
    if (fld != null) p["field"] = FIELD_NAMES[loc]?.get(fld) ?: FIELD_NAMES["en"]!![fld] ?: fld
    val message = fill(cat[key] ?: en[key] ?: en["import.error.unknown"]!!, p)
    val action = fill(cat[key + ".action"] ?: en[key + ".action"] ?: en["import.error.unknown.action"]!!, p)
    val out = JObj()
    out["key"] = key; out["message"] = message; out["action"] = action
    if (p["field"] != null) out["field"] = p["field"]
    val item = params["item"]; if (jsTruthy(item)) out["item"] = item
    out["params"] = params
    return out
}
