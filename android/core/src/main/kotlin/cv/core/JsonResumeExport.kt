package cv.core

import kotlinx.serialization.json.*

/**
 * JSON Resume export, contract page "JSON Resume mapping" v1.0.40. Exact mapping, no AI.
 * With a CV chosen, hidden sections, items, fields and the CV's own overrides apply (as in the PDF and Markdown). With no CV, the whole profile.
 * Never exported: sensitive personal fields, the photo, courses, custom sections.
 */
object JsonResumeExport {
    private val YM = Regex("^\\d{4}(-\\d{2})?$")
    private val FLUENCY = mapOf("native" to "Native speaker", "fluent" to "Fluent", "advanced" to "Advanced", "intermediate" to "Intermediate", "basic" to "Basic")

    /** Same as lane D pickText: exact, base language, und, then the first slot. A blank value means absent. */
    fun pick(t: LText?, locale: String?): String? {
        if (t == null) return null
        val base = locale?.substringBefore('-') ?: ""
        val k = if (locale != null && t.containsKey(locale)) locale else if (base.isNotEmpty() && t.containsKey(base)) base else null
        val v = if (k != null) t[k] else if (t.containsKey("und")) t["und"] else t.values.firstOrNull()
        return v?.trim()?.takeIf { it.isNotEmpty() }
    }

    fun export(doc: CvDocument, cvId: String? = null, locale: String? = null): String =
        Codec.stringify(build(doc, cvId, locale), 2) + "\n"

    fun build(doc: CvDocument, cvId: String?, localeArg: String?): JsonObject {
        val cv = cvId?.let { id -> doc.cvs.firstOrNull { it.id == id } ?: error("unknown cv") }
        val loc = localeArg
        val p = doc.profile
        fun fieldShown(path: String) = cv == null || cv.fields[path].let { it == null || (it.visible != false && it.display != "hidden") }
        fun text(lt: LText?, path: String): String? = pick((cv?.overrides?.get(path)) ?: lt, loc)
        fun date(d: String?): String? = d?.takeIf { YM.matches(it) }
        fun sectionOk(kind: String) = cv == null || cv.sections.any { it.kind == kind && it.visible }
        /** Items of [kind] this CV shows (all items without a CV). */
        fun <T : ProfileItem> items(kind: String, all: List<T>): List<T> {
            if (!sectionOk(kind)) return emptyList()
            val sv = cv?.sections?.firstOrNull { it.kind == kind }
            val pick = if (sv?.itemIds != null) sv.itemIds.mapNotNull { id -> all.firstOrNull { it.id == id } } else all
            return pick.filter { fieldShown("$kind.${it.id}") }
        }

        val root = LinkedHashMap<String, JsonElement>()
        // ---- basics
        val b = LinkedHashMap<String, JsonElement>()
        fun personalText(field: String, lt: LText?) = if (fieldShown("personal.$field")) text(lt, "personal.$field") else null
        fun personalStr(field: String, v: String?) = if (fieldShown("personal.$field")) (cv?.overrides?.get("personal.$field")?.let { pick(it, loc) } ?: v)?.takeIf { it.isNotBlank() } else null
        personalText("fullName", p.personal.fullName)?.let { b["name"] = JsonPrimitive(it) }
        personalText("headline", p.personal.headline)?.let { b["label"] = JsonPrimitive(it) }
        personalStr("email", p.personal.email)?.let { b["email"] = JsonPrimitive(it) }
        personalStr("phone", p.personal.phone)?.let { b["phone"] = JsonPrimitive(it) }
        if (sectionOk("summary") && fieldShown("summary")) text(p.summary, "summary")?.let { b["summary"] = JsonPrimitive(it) }
        val loc2 = LinkedHashMap<String, JsonElement>()
        if (cv == null || cv.fields["personal.address"]?.visible == true) personalText("address", p.personal.address)?.let { loc2["address"] = JsonPrimitive(it) }
        personalText("city", p.personal.city)?.let { loc2["city"] = JsonPrimitive(it) }
        personalText("country", p.personal.country)?.let { loc2["country"] = JsonPrimitive(it) }
        if (loc2.isNotEmpty()) b["location"] = JsonObject(loc2)
        val profiles = ArrayList<JsonElement>()
        for (l in p.personal.links) {
            if (l.url.isBlank() || !fieldShown("personal.links.${l.id}")) continue
            val m = LinkedHashMap<String, JsonElement>(); m["network"] = JsonPrimitive(l.id); m["url"] = JsonPrimitive(l.url)
            pick(l.label, loc)?.let { m["username"] = JsonPrimitive(it) }
            profiles.add(JsonObject(m))
        }
        if (profiles.isNotEmpty()) b["profiles"] = JsonArray(profiles)
        if (b.isNotEmpty()) root["basics"] = JsonObject(b)

        fun obj(vararg kv: Pair<String, JsonElement?>): JsonObject = JsonObject(kv.mapNotNull { (k, v) -> v?.let { k to it } }.toMap(LinkedHashMap()))
        fun s(v: String?): JsonElement? = v?.takeIf { it.isNotBlank() }?.let { JsonPrimitive(it) }
        fun section(name: String, list: List<JsonObject>) { val l = list.filter { it.isNotEmpty() }; if (l.isNotEmpty()) root[name] = JsonArray(l) }
        fun shown(kind: String, id: String, f: String) = fieldShown("$kind.$id.$f")

        // ---- work
        section("work", items("experience", p.experience).map { e ->
            fun t(f: String, lt: LText?) = if (shown("experience", e.id, f)) text(lt, "experience.${e.id}.$f") else null
            val hl = e.bullets.filter { fieldShown("experience.${e.id}.bullets.${it.id}") }.mapNotNull { text(it.text, "experience.${e.id}.bullets.${it.id}") }.map { JsonPrimitive(it) }
            obj("name" to s(t("company", e.company)), "position" to s(t("title", e.title)), "location" to s(t("location", e.location)),
                "startDate" to s(if (shown("experience", e.id, "start")) date(e.start) else null),
                "endDate" to s(if (shown("experience", e.id, "end")) date(e.end) else null),
                "highlights" to hl.takeIf { it.isNotEmpty() }?.let { JsonArray(it) })
        })
        // ---- education
        section("education", items("education", p.education).map { e ->
            fun t(f: String, lt: LText?) = if (shown("education", e.id, f)) text(lt, "education.${e.id}.$f") else null
            obj("institution" to s(t("school", e.school)), "area" to s(t("field", e.field)), "studyType" to s(t("degree", e.degree)),
                "startDate" to s(if (shown("education", e.id, "start")) date(e.start) else null),
                "endDate" to s(if (shown("education", e.id, "end")) date(e.end) else null),
                "score" to s(t("grade", e.grade)))
        })
        // ---- skills: grouped (group, no level) with keywords; the rest flat with their level
        val sk = items("skills", p.skills).mapNotNull { k -> if (shown("skills", k.id, "name")) text(k.name, "skills.${k.id}.name")?.let { k to it } else null }
        val groups = LinkedHashMap<String, MutableList<String>>(); val skillsOut = ArrayList<JsonObject>()
        for ((k, name) in sk) {
            val g = if (shown("skills",k.id,"group")) text(k.group,"skills.${k.id}.group") else null
            if (g != null && k.level == null) groups.getOrPut(g) { ArrayList() }.add(name)
            else skillsOut.add(obj("name" to s(name), "level" to s(if (shown("skills",k.id,"level")) k.level else null)))
        }
        val grouped = groups.map { (g, ks) -> obj("name" to JsonPrimitive(g), "keywords" to JsonArray(ks.map { JsonPrimitive(it) })) }
        section("skills", grouped + skillsOut)
        // ---- languages
        section("languages", items("languages", p.languages).mapNotNull { l ->
            val n = if (shown("languages", l.id, "name")) text(l.name, "languages.${l.id}.name") else null
            val fl = if (shown("languages", l.id, "level")) l.level?.let { FLUENCY[it] } else null
            n?.let { obj("language" to JsonPrimitive(it), "fluency" to s(fl)) }
        })
        // ---- certificates, projects, awards, references
        section("certificates", items("certifications", p.certifications).map { c ->
            fun t(f: String, lt: LText?) = if (shown("certifications", c.id, f)) text(lt, "certifications.${c.id}.$f") else null
            obj("name" to s(t("name", c.name)), "issuer" to s(t("issuer", c.issuer)),
                "date" to s(if (shown("certifications", c.id, "date")) date(c.date) else null), "url" to s(if (shown("certifications",c.id,"url")) c.url else null))
        })
        section("projects", items("projects", p.projects).map { c ->
            fun t(f: String, lt: LText?) = if (shown("projects", c.id, f)) text(lt, "projects.${c.id}.$f") else null
            obj("name" to s(t("name", c.name)), "description" to s(t("description", c.description)), "url" to s(if (shown("projects",c.id,"url")) c.url else null),
                "startDate" to s(if (shown("projects", c.id, "start")) date(c.start) else null),
                "endDate" to s(if (shown("projects", c.id, "end")) date(c.end) else null))
        })
        section("awards", items("awards", p.awards).map { c ->
            fun t(f: String, lt: LText?) = if (shown("awards", c.id, f)) text(lt, "awards.${c.id}.$f") else null
            obj("title" to s(t("name", c.name)), "awarder" to s(t("issuer", c.issuer)),
                "date" to s(if (shown("awards", c.id, "date")) date(c.date) else null), "summary" to s(t("details", c.details)))
        })
        section("references", items("references", p.references).map { c ->
            fun t(f: String, lt: LText?) = if (shown("references", c.id, f)) text(lt, "references.${c.id}.$f") else null
            obj("name" to s(t("name", c.name)), "reference" to s(t("role", c.role)))
        })
        root["meta"] = JsonObject(mapOf("version" to JsonPrimitive("v1.0.0")))
        return JsonObject(root)
    }
}
