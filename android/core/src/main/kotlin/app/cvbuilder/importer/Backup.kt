// Our own backup format = cv.schema.json document {schemaVersion:1, profile, cvs}. Port of src/backup.ts.
package app.cvbuilder.importer

@Suppress("UNCHECKED_CAST")
fun importBackup(input: Any?): Map<String, Any?> {
    var j: Any? = if (input is String) {
        try { Json.parse(input) } catch (e: Exception) { throw ImportError("bad_json", "This backup file is not valid JSON.") }
    } else input
    val jo = j as? Map<String, Any?>
    val prof0 = jo?.get("profile") as? Map<String, Any?>
    if (jo == null || jo["schemaVersion"] != 1.0 && jo["schemaVersion"] != 1 || prof0?.get("personal") == null)
        throw ImportError("not_backup", "This file is not a CV backup (missing schemaVersion 1 or profile).")
    val sv = (jo["schemaVersion"] as? Number)?.toDouble() ?: 0.0
    if (sv > 1) throw ImportError("newer_backup", "This backup comes from a newer version of the app.")
    // gender and visaStatus are no longer collected (contracts v1.0.21, v1.0.24): strip on a copy
    val personal = prof0!!["personal"] as? Map<String, Any?>
    if (personal != null && (personal.containsKey("gender") || personal.containsKey("visaStatus"))) {
        val p2 = LinkedHashMap(personal); p2.remove("gender"); p2.remove("visaStatus")
        val pr2 = LinkedHashMap(prof0); pr2["personal"] = p2
        val j2 = LinkedHashMap(jo); j2["profile"] = pr2
        j = j2
    }
    val jj = j as Map<String, Any?>
    val profile = jj["profile"] as Map<String, Any?>
    val fields = ArrayList<JObj>(); val f = JObj(); f["path"] = "profile"; f["confidence"] = 1.0; fields.add(f)
    val summary = JObj()
    summary["cvs"] = (jj["cvs"] as? List<Any?>)?.size ?: 0
    for (k in listOf("experience", "education", "skills", "languages", "certifications", "projects", "courses", "awards", "references")) {
        val v = profile[k] as? List<Any?>; if (v != null) summary[k] = v.size
    }
    val out = JObj()
    out["source"] = "cv-backup"; out["profile"] = profile; out["fields"] = fields; out["unmapped"] = emptyList<Any?>(); out["summary"] = summary
    if (jj.containsKey("cvs")) out["cvs"] = jj["cvs"]
    return out
}
