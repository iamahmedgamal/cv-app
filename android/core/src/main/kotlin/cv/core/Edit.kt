package cv.core

import kotlin.random.Random
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject

/** Kinds of editable field in a profile item. */
enum class FieldType { LTEXT, TEXT, MONTH, MONTH_OR_PRESENT, ENUM }
data class FieldSpec(
    val name: String, val type: FieldType, val enumValues: List<String> = emptyList(), val multiline: Boolean = false,
    /** Catalog key for the label when it is not `ui.field.<name>` (contract v1.0.48: ui.skills.group). */
    val labelKey: String? = null,
)

/** Editor field tables per section kind. Labels come from the catalog key `ui.field.<name>`. */
object SchemaInfo {
    val sectionKinds = listOf("summary", "experience", "education", "skills", "languages", "certifications", "projects", "courses", "awards", "references", "custom")
    val presets = listOf("fresh-graduate", "experienced", "service-worker", "international", "no-personal-data", "custom")
    val templates = listOf("clean-1", "classic-1", "compact-1")
    val levels = listOf("basic", "intermediate", "advanced", "expert")
    val langLevels = listOf("native", "fluent", "advanced", "intermediate", "basic")
    val cefr = listOf("A1", "A2", "B1", "B2", "C1", "C2")
    val marital = listOf("single", "married", "divorced", "widowed")
    val military = listOf("completed", "postponed", "exempt", "serving", "not_applicable")
    /** Personal fields that are sensitive: hidden unless preset or user turns them on. */
    val sensitive = listOf("photo", "birthDate", "nationality", "maritalStatus", "militaryStatus", "address", "drivingLicense")

    private fun l(n: String, multi: Boolean = false) = FieldSpec(n, FieldType.LTEXT, multiline = multi)
    val itemFields: Map<String, List<FieldSpec>> = mapOf(
        "experience" to listOf(l("title"), l("company"), l("location"), FieldSpec("start", FieldType.MONTH), FieldSpec("end", FieldType.MONTH_OR_PRESENT)),
        "education" to listOf(l("degree"), l("field"), l("school"), l("location"), FieldSpec("start", FieldType.MONTH), FieldSpec("end", FieldType.MONTH_OR_PRESENT), l("grade"), l("details", true)),
        "skills" to listOf(l("name"), FieldSpec("level", FieldType.ENUM, levels), FieldSpec("group", FieldType.LTEXT, labelKey = "ui.skills.group")),
        "languages" to listOf(l("name"), FieldSpec("level", FieldType.ENUM, langLevels), FieldSpec("cefr", FieldType.ENUM, cefr)),
        "certifications" to listOf(l("name"), l("issuer"), FieldSpec("date", FieldType.MONTH), FieldSpec("url", FieldType.TEXT)),
        "projects" to listOf(l("name"), l("description", true), FieldSpec("url", FieldType.TEXT), FieldSpec("start", FieldType.MONTH), FieldSpec("end", FieldType.MONTH)),
        "courses" to listOf(l("name"), l("provider"), FieldSpec("date", FieldType.MONTH)),
        "awards" to listOf(l("name"), l("issuer"), FieldSpec("date", FieldType.MONTH), l("details", true)),
        "references" to listOf(l("name"), l("role"), FieldSpec("contact", FieldType.TEXT)),
        "custom" to listOf(l("heading"), l("body", true)),
    )
    val personalFields: List<FieldSpec> = listOf(
        l("fullName"), l("headline"), FieldSpec("email", FieldType.TEXT), FieldSpec("phone", FieldType.TEXT), l("city"), l("country"), l("address"),
        FieldSpec("birthDate", FieldType.TEXT), l("nationality"),
        FieldSpec("maritalStatus", FieldType.ENUM, marital), FieldSpec("militaryStatus", FieldType.ENUM, military), l("drivingLicense"),
    )
    /** Section kinds whose items each need a title-like field to show in a list. */
    fun itemTitleField(kind: String) = when (kind) { "experience" -> "title"; "education" -> "school"; "custom" -> "heading"; else -> "name" }
    val requiredLTexts = mapOf("experience" to listOf("title", "company"), "education" to listOf("school"))
}

/**
 * Pure edit operations. Every function returns a new document; the UI stores the result and autosaves.
 * Profile items are edited through JSON so one code path covers every section kind.
 */
object Edit {
    private fun toObj(d: CvDocument) = Codec.json.encodeToJsonElement(CvDocument.serializer(), d).jsonObject
    private fun fromObj(o: JsonObject) = Codec.json.decodeFromJsonElement(CvDocument.serializer(), o)

    private fun JsonObject.with(key: String, v: JsonElement?): JsonObject =
        JsonObject(LinkedHashMap(this).also { if (v == null) it.remove(key) else it[key] = v })

    private fun ltextSet(old: JsonElement?, locale: String, value: String): JsonObject {
        val m = LinkedHashMap<String, JsonElement>((old as? JsonObject) ?: emptyMap())
        if (value.isEmpty()) m.remove(locale) else m[locale] = JsonPrimitive(value)
        return JsonObject(m)
    }

    private fun profileOf(o: JsonObject) = o["profile"]!!.jsonObject
    private fun withProfile(o: JsonObject, p: JsonObject) = o.with("profile", p)

    /** List holding items for a key: a kind name, or "custom/<sectionId>". */
    private fun listOf(p: JsonObject, key: String): JsonArray =
        if (key.startsWith("custom/")) (p["custom"] as? JsonObject)?.get(key.removePrefix("custom/"))?.jsonArray ?: JsonArray(emptyList())
        else (p[key] as? JsonArray) ?: JsonArray(emptyList())

    private fun withList(p: JsonObject, key: String, list: JsonArray): JsonObject =
        if (key.startsWith("custom/")) p.with("custom", ((p["custom"] as? JsonObject) ?: JsonObject(emptyMap())).with(key.removePrefix("custom/"), list))
        else p.with(key, list)

    private fun mapItem(d: CvDocument, key: String, itemId: String, f: (JsonObject) -> JsonObject): CvDocument {
        val o = toObj(d); val p = profileOf(o)
        val list = JsonArray(listOf(p, key).map { if (it.jsonObject["id"].let { v -> (v as? JsonPrimitive)?.content } == itemId) f(it.jsonObject) else it })
        return fromObj(withProfile(o, withList(p, key, list)))
    }

    // ---------------- profile
    fun setPersonalText(d: CvDocument, field: String, locale: String, value: String): CvDocument {
        val o = toObj(d); val p = profileOf(o); val pe = p["personal"]!!.jsonObject
        return fromObj(withProfile(o, p.with("personal", pe.with(field, ltextSet(pe[field], locale, value)))))
    }

    /** Plain string personal field (email, phone, birthDate, enums). Blank removes it. */
    fun setPersonalString(d: CvDocument, field: String, value: String?): CvDocument {
        val o = toObj(d); val p = profileOf(o); val pe = p["personal"]!!.jsonObject
        return fromObj(withProfile(o, p.with("personal", pe.with(field, if (value.isNullOrBlank()) null else JsonPrimitive(value.trim())))))
    }

    /** Links are shared profile data. The existing per-CV field path controls visibility independently. */
    fun addPersonalLink(d: CvDocument, url: String): CvDocument {
        val value = url.trim()
        if (value.isEmpty()) return d
        val p = d.profile.personal
        // Never recycle a deleted link's id: old history and per-CV visibility paths can still reference it.
        val id = "l-" + java.util.UUID.randomUUID().toString()
        return d.copy(profile = d.profile.copy(personal = p.copy(links = p.links + Link(id = id, url = value))))
    }

    fun setPersonalLink(d: CvDocument, id: String, url: String): CvDocument {
        val value = url.trim()
        val p = d.profile.personal
        if (value.isEmpty() || p.links.none { it.id == id }) return d
        return d.copy(profile = d.profile.copy(personal = p.copy(links = p.links.map {
            if (it.id == id) it.copy(url = value) else it
        })))
    }

    fun removePersonalLink(d: CvDocument, id: String): CvDocument {
        val p = d.profile.personal
        if (p.links.none { it.id == id }) return d
        val path = "personal.links.$id"
        return d.copy(
            profile = d.profile.copy(personal = p.copy(links = p.links.filterNot { it.id == id })),
            cvs = d.cvs.map { cv -> cv.copy(fields = cv.fields - path, overrides = cv.overrides - path) },
        )
    }

    fun setSummary(d: CvDocument, locale: String, value: String): CvDocument {
        val o = toObj(d); val p = profileOf(o)
        val s = ltextSet(p["summary"], locale, value)
        return fromObj(withProfile(o, p.with("summary", if (s.isEmpty()) null else s)))
    }

    /**
     * A CV id that belongs to this install. The old id was the position in this device's own list, so every install
     * named its first CV "cv1", and two devices that each created a CV offline both named it "cv2". Sync sees one id
     * on both sides and can keep only one of them, which loses a CV rather than a version. The random tail makes the
     * id this device's own; the readable prefix stays, so a stored document can still be read by eye.
     */
    fun newCvId(existing: Collection<String>): String {
        while (true) {
            val id = "cv" + (existing.size + 1) + "-" + Random.nextInt(0x10000, 0x100000).toString(36)
            if (id !in existing) return id
        }
    }

    fun newId(prefix: String, existing: Collection<String>): String {
        var n = existing.size + 1
        while ("$prefix$n" in existing) n++
        return "$prefix$n"
    }

    fun itemIds(d: CvDocument, key: String): List<String> = toObj(d).let { listOf(profileOf(it), key).map { e -> (e.jsonObject["id"] as JsonPrimitive).content } }

    fun addItem(d: CvDocument, key: String): Pair<CvDocument, String> {
        val kind = if (key.startsWith("custom/")) "custom" else key
        val o = toObj(d); val p = profileOf(o)
        val ids = listOf(p, key).map { (it.jsonObject["id"] as JsonPrimitive).content }
        val id = newId(kind.take(1), ids)
        val stub = buildJsonObject {
            put("id", JsonPrimitive(id))
            for (r in SchemaInfo.requiredLTexts[kind].orEmpty()) put(r, JsonObject(emptyMap()))
            if (kind in listOf("skills", "languages", "certifications", "projects", "courses", "awards", "references")) put("name", JsonObject(emptyMap()))
        }
        return fromObj(withProfile(o, withList(p, key, JsonArray(listOf(p, key) + stub)))) to id
    }

    fun removeItem(d: CvDocument, key: String, itemId: String): CvDocument {
        val o = toObj(d); val p = profileOf(o)
        val list = JsonArray(listOf(p, key).filter { (it.jsonObject["id"] as JsonPrimitive).content != itemId })
        val removed = fromObj(withProfile(o, withList(p, key, list)))
        val kind = if (key.startsWith("custom/")) key.removePrefix("custom/") else key
        // drop the id from CV item selections so no dangling reference stays
        return removed.copy(cvs = removed.cvs.map { cv ->
            cv.copy(sections = cv.sections.map { s -> if (s.itemIds != null && (s.id == kind || s.kind == kind)) s.copy(itemIds = s.itemIds.filter { it != itemId }) else s })
        })
    }

    fun setItemText(d: CvDocument, key: String, itemId: String, field: String, locale: String, value: String) =
        mapItem(d, key, itemId) { it.with(field, ltextSet(it[field], locale, value)) }

    fun setItemString(d: CvDocument, key: String, itemId: String, field: String, value: String?) =
        mapItem(d, key, itemId) { it.with(field, if (value.isNullOrBlank()) null else JsonPrimitive(value.trim())) }

    fun addBullet(d: CvDocument, itemId: String): Pair<CvDocument, String> {
        var newBullet = ""
        val nd = mapItem(d, "experience", itemId) { it0 ->
            val bs = (it0["bullets"] as? JsonArray) ?: JsonArray(emptyList())
            newBullet = newId("b", bs.map { (it.jsonObject["id"] as JsonPrimitive).content })
            it0.with("bullets", JsonArray(bs + buildJsonObject { put("id", JsonPrimitive(newBullet)); put("text", JsonObject(emptyMap())) }))
        }
        return nd to newBullet
    }

    fun setBulletText(d: CvDocument, itemId: String, bulletId: String, locale: String, value: String) =
        mapItem(d, "experience", itemId) { it0 ->
            it0.with("bullets", JsonArray((it0["bullets"] as JsonArray).map { b ->
                if ((b.jsonObject["id"] as JsonPrimitive).content == bulletId) b.jsonObject.with("text", ltextSet(b.jsonObject["text"], locale, value)) else b
            }))
        }

    fun removeBullet(d: CvDocument, itemId: String, bulletId: String) =
        mapItem(d, "experience", itemId) { it0 ->
            it0.with("bullets", JsonArray((it0["bullets"] as JsonArray).filter { (it.jsonObject["id"] as JsonPrimitive).content != bulletId }))
        }

    // ---------------- CVs
    private fun mapCv(d: CvDocument, cvId: String, f: (CvView) -> CvView) = d.copy(cvs = d.cvs.map { if (it.id == cvId) f(it) else it })

    fun defaultSections(): List<SectionView> {
        val visible = setOf("summary", "experience", "education", "skills", "languages")
        return SchemaInfo.sectionKinds.filter { it != "custom" }.mapIndexed { i, k -> SectionView(k, k, k in visible, i) }
    }

    fun addCv(d: CvDocument, name: String, locale: String, preset: String = "experienced", templateId: String = "clean-1"): Pair<CvDocument, String> {
        val id = newCvId(d.cvs.map { it.id })
        val cv = CvView(id, name, locale, templateId, preset = preset, sections = defaultSections())
        return d.copy(cvs = d.cvs + cv) to id
    }

    fun duplicateCv(d: CvDocument, cvId: String, newName: String): Pair<CvDocument, String> {
        val src = d.cvs.first { it.id == cvId }
        val id = newCvId(d.cvs.map { it.id })
        return d.copy(cvs = d.cvs + src.copy(id = id, name = newName)) to id
    }

    fun deleteCv(d: CvDocument, cvId: String) = d.copy(cvs = d.cvs.filter { it.id != cvId })
    fun renameCv(d: CvDocument, cvId: String, name: String) = mapCv(d, cvId) { it.copy(name = name) }
    /**
     * Applying a look also writes the render-parameter snapshot (STYLE-SURFACE-SPEC 6a), so the document keeps the values
     * it will render with and a later template change cannot move it. One undo step: both fields change together.
     */
    fun setTemplate(d: CvDocument, cvId: String, templateId: String, render: kotlinx.serialization.json.JsonObject? = null) =
        mapCv(d, cvId) { it.copy(templateId = templateId, render = render ?: it.render) }
    fun setCvLocale(d: CvDocument, cvId: String, locale: String) = mapCv(d, cvId) { it.copy(locale = locale) }
    fun setPage(d: CvDocument, cvId: String, page: String) = mapCv(d, cvId) { it.copy(page = page) }

    /** Changing the preset resets explicit sensitive-field choices so the preset defaults apply (user can toggle again). */
    fun setPreset(d: CvDocument, cvId: String, preset: String) = mapCv(d, cvId) { cv ->
        cv.copy(preset = preset, fields = cv.fields.filterKeys { k -> !(k.startsWith("personal.") && k.removePrefix("personal.") in SchemaInfo.sensitive) })
    }

    fun setStyle(d: CvDocument, cvId: String, key: String, value: JsonElement?) = mapCv(d, cvId) { cv ->
        val m = LinkedHashMap(cv.style ?: JsonObject(emptyMap()))
        if (value == null) m.remove(key) else m[key] = value
        cv.copy(style = if (m.isEmpty()) null else JsonObject(m))
    }

    fun setSectionVisible(d: CvDocument, cvId: String, sectionId: String, visible: Boolean) =
        mapCv(d, cvId) { cv -> cv.copy(sections = cv.sections.map { if (it.id == sectionId) it.copy(visible = visible) else it }) }

    /** Move a section up (-1) or down (+1) in display order; orders are renumbered 0..n-1. */
    fun moveSection(d: CvDocument, cvId: String, sectionId: String, delta: Int) = mapCv(d, cvId) { cv ->
        val sorted = cv.sections.sortedBy { it.order }.toMutableList()
        val i = sorted.indexOfFirst { it.id == sectionId }
        val j = i + delta
        if (i < 0 || j < 0 || j >= sorted.size) cv else {
            val s = sorted.removeAt(i); sorted.add(j, s)
            cv.copy(sections = sorted.mapIndexed { n, sv -> sv.copy(order = n) })
        }
    }

    /** Drag and drop: move the section at [from] to position [to] (positions in display order). */
    fun moveSectionTo(d: CvDocument, cvId: String, from: Int, to: Int) = mapCv(d, cvId) { cv ->
        val sorted = cv.sections.sortedBy { it.order }.toMutableList()
        if (from !in sorted.indices || to !in sorted.indices) cv else {
            val s = sorted.removeAt(from); sorted.add(to, s)
            cv.copy(sections = sorted.mapIndexed { n, sv -> sv.copy(order = n) })
        }
    }

    fun setSectionTitle(d: CvDocument, cvId: String, sectionId: String, locale: String, title: String) = mapCv(d, cvId) { cv ->
        cv.copy(sections = cv.sections.map { s ->
            if (s.id != sectionId) s else {
                val t = LinkedHashMap(s.titleOverride ?: emptyMap()); if (title.isBlank()) t.remove(locale) else t[locale] = title
                s.copy(titleOverride = t.ifEmpty { null })
            }
        })
    }

    /** Select which items show (null = all, in profile order). */
    fun setSectionItems(d: CvDocument, cvId: String, sectionId: String, itemIds: List<String>?) =
        mapCv(d, cvId) { cv -> cv.copy(sections = cv.sections.map { if (it.id == sectionId) it.copy(itemIds = itemIds) else it }) }

    fun addCustomSection(d: CvDocument, cvId: String, title: String, locale: String): Pair<CvDocument, String> {
        val cv = d.cvs.first { it.id == cvId }
        val id = newId("custom", cv.sections.map { it.id } + d.profile.custom.keys)
        val sv = SectionView(id, "custom", true, (cv.sections.maxOfOrNull { it.order } ?: -1) + 1, titleOverride = mapOf(locale to title))
        val nd = mapCv(d, cvId) { it.copy(sections = it.sections + sv) }
        return nd.copy(profile = nd.profile.copy(custom = nd.profile.custom + (id to emptyList()))) to id
    }

    /** Eye toggle. `null` visible clears the explicit choice (back to the preset default). */
    fun setFieldVisible(d: CvDocument, cvId: String, path: String, visible: Boolean?) = mapCv(d, cvId) { cv ->
        val old = cv.fields[path]
        val nv = FieldView(visible, old?.display)
        cv.copy(fields = if (nv.visible == null && nv.display == null) cv.fields - path else cv.fields + (path to nv))
    }

    fun setFieldDisplay(d: CvDocument, cvId: String, path: String, display: String?) = mapCv(d, cvId) { cv ->
        val old = cv.fields[path]
        val nv = FieldView(old?.visible, display)
        cv.copy(fields = if (nv.visible == null && nv.display == null) cv.fields - path else cv.fields + (path to nv))
    }

    fun setOverride(d: CvDocument, cvId: String, path: String, locale: String, value: String) = mapCv(d, cvId) { cv ->
        val t = LinkedHashMap(cv.overrides[path] ?: emptyMap()); if (value.isEmpty()) t.remove(locale) else t[locale] = value
        cv.copy(overrides = if (t.isEmpty()) cv.overrides - path else cv.overrides + (path to t))
    }

    fun emptyDocument(contentLocale: String, name: String): CvDocument {
        val prof = Profile(Personal(fullName = emptyMap()))
        val base = CvDocument(1, prof, emptyList())
        return addCv(base, name, contentLocale).first
    }
}
