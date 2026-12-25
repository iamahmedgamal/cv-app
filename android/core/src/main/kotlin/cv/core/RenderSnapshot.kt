package cv.core

import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put

/**
 * The render-parameter snapshot a document carries (STYLE-SURFACE-SPEC section 6a, ruling of 2026-12-05): every value the
 * renderer needs, resolved at the moment a template is applied and stored as literal values in the document, so a change
 * to the template can never move a CV that was already saved or sent.
 *
 * The numbers are read from the template that actually renders (assets/pdf/template.typ): the per-look size table, the
 * rail constants, the band family and the margin floors. The margin computation mirrors the template's own arithmetic
 * line for line, and the fit-level compression is applied here so the stored values are the values used, never a base
 * value plus a rule to reapply later.
 *
 * [build] returns null when the template cannot be read as expected. Nothing is written in that case: the document then
 * keeps whatever block it had, which is the pre-snapshot behaviour (the template is the fallback), and that is the only
 * safe answer to "I do not understand this template".
 */
object RenderSnapshot {
    const val SCHEMA = 1

    /** One look's row of the size table. Pairs are (ltr, rtl): every look differs between the two. */
    data class Look(
        val name: Pair<String, String>, val role: Pair<String, String>, val contact: String,
        val sec: Pair<String, String>, val track: String, val body: String, val lead: Pair<String, String>,
        val secgap: String, val entrygap: String, val bulletgap: String, val marginMm: Double,
    )

    /** Everything [build] reads out of the template text. */
    class Template(
        val looks: Map<String, Look>, val railWidthMm: Double, val railGapMm: Double, val railPadMm: Double,
        val railBody: String, val railContact: String, val bandLooks: Set<String>, val reversedLooks: Set<String>,
        val marginFloorsMm: Map<String, Double>, val bandMarginFloorMm: Double, val bandSectionGapMul: Double, val bandPanelInset: String,
    ) {
        val railLooks get() = setOf("sidebar-1", "sidebarcolour-1")
    }

    private val ROW = Regex("^\\s*\"([a-z0-9-]+)\":\\s*\\((.*)\\),\\s*$")
    private fun pair(s: String, key: String): Pair<String, String>? =
        Regex("$key:\\s*\\(([^,]+),\\s*([^)]+)\\)").find(s)?.let { it.groupValues[1].trim() to it.groupValues[2].trim() }
    private fun scalar(s: String, key: String): String? =
        Regex("$key:\\s*([0-9.]+(?:pt|em|mm)?)").find(s)?.groupValues?.get(1)
    /** The right-hand side of the `#let key = ...` line, or null when the template has no such line. */
    private fun decl(s: String, key: String): String? =
        Regex("(?m)^#let ${Regex.escape(key)} = (.*)$").find(s)?.groupValues?.get(1)
    /**
     * Every number+unit literal on that line, in order. The template's constants now read the block when there is one and
     * fall back to their own literal when there is not (`#let rail-w = if rail-stored { ... } else { 58mm }`), so the
     * literal the snapshot needs is the last one on the line - the value a document without a block renders with. Reading
     * it this way means a template that learns to read one more value does not silently stop producing blocks.
     */
    private fun lits(s: String, key: String): List<String> =
        decl(s, key)?.let { Regex("[0-9.]+(?:pt|em|mm)").findAll(it).map { m -> m.value }.toList() } ?: emptyList()
    private fun mm(s: String, key: String): Double? = lits(s, key).lastOrNull { it.endsWith("mm") }?.dropLast(2)?.toDoubleOrNull()
    private fun q(s: String, key: String): String? = lits(s, key).lastOrNull { it.endsWith("pt") || it.endsWith("em") }

    fun parse(text: String): Template? {
        val looks = LinkedHashMap<String, Look>()
        for (line in text.lineSequence()) {
            val m = ROW.find(line) ?: continue
            val id = m.groupValues[1]; val body = m.groupValues[2]
            val name = pair(body, "name") ?: continue
            val role = pair(body, "role") ?: continue
            val sec = pair(body, "sec") ?: continue
            val lead = pair(body, "lead") ?: continue
            val contact = scalar(body, "contact") ?: continue
            val track = scalar(body, "track") ?: continue
            val bodySize = scalar(body, "body") ?: continue
            val secgap = scalar(body, "secgap") ?: continue
            val entrygap = scalar(body, "entrygap") ?: continue
            val bulletgap = scalar(body, "bulletgap") ?: continue
            val margin = scalar(body, "margin")?.toDoubleOrNull() ?: continue
            looks[id] = Look(name, role, contact, sec, track, bodySize, lead, secgap, entrygap, bulletgap, margin)
        }
        if (looks.isEmpty()) return null
        val railW = mm(text, "rail-w") ?: return null
        val railGap = mm(text, "rail-gap") ?: return null
        val railPad = mm(text, "rail-pad") ?: return null
        val railBody = q(text, "rbody") ?: return null
        val railContact = q(text, "rcontact") ?: return null
        // `#let band-look = if rb != none { "band" in rb } else { tpl in ("band-1", ...) }`: the else branch is the family
        fun family(name: String): Set<String> {
            val line = decl(text, name) ?: return emptySet()
            val m = Regex("tpl in \\(([^)]*)\\)").find(line) ?: return emptySet()
            return m.groupValues[1].split(',').map { it.trim().trim('"') }.filter { it.isNotEmpty() }.toSet()
        }
        val bandLooks = family("band-look")
        val reversed = family("reversed")
        if (bandLooks.isEmpty()) return null
        // margin floors: `tpl == "cards-1"` -> 15mm, `tpl in (...)` -> 14.5mm / 12.3mm, taken from the mx expression
        val floors = HashMap<String, Double>()
        var bandFloor = 0.0
        for (m in Regex("(tpl == \"([a-z0-9-]+)\"|tpl in \\(([^)]*)\\)|band-look(?: or tpl == \"twotone-1\")?) \\{ calc\\.max\\(mxb, ([0-9.]+)mm\\) \\}").findAll(text)) {
            val v = m.groupValues[4].toDoubleOrNull() ?: continue
            if (m.groupValues[2].isNotEmpty()) floors[m.groupValues[2]] = v
            for (id in m.groupValues[3].split(',').map { it.trim().trim('"') }.filter { it.isNotEmpty() }) floors[id] = v
            if (m.groupValues[1].startsWith("band-look")) bandFloor = v
        }
        val gapMul = Regex("if band-look and (?:idx == 1|first) \\{ ([0-9.]+) \\}").find(text)?.groupValues?.get(1)?.toDoubleOrNull() ?: 1.0
        // the band panel's padding: `#let bpad = if ... { ptv(rb.band.padding) } else { 0pt }`, so the else literal is it
        val inset = lits(text, "bpad").lastOrNull { it.endsWith("pt") } ?: "6pt"
        return Template(looks, railW, railGap, railPad, railBody, railContact, bandLooks, reversed, floors, bandFloor, gapMul, inset)
    }

    private fun num(s: String): Double = s.removeSuffix("pt").removeSuffix("em").removeSuffix("mm").toDoubleOrNull() ?: 0.0
    private fun fmt(v: Double): String {
        val r = Math.round(v * 100.0) / 100.0
        return if (r == Math.floor(r)) r.toInt().toString() else r.toString()
    }

    /** Level-3 compression (template.typ: name <= 24/23pt, lead <= 0.756/0.886em, secgap <= 12pt, entrygap <= 7pt). */
    private fun compress(l: Look, level: Int): Look {
        if (level < 3) return l
        // the cap wins with the template's own literal, so a value the cap does not touch is never re-formatted
        fun cap(s: String, ceiling: Double, ceilingLit: String) = if (num(s) > ceiling) ceilingLit else s
        return l.copy(
            name = cap(l.name.first, 24.0, "24pt") to cap(l.name.second, 23.0, "23pt"),
            lead = cap(l.lead.first, 0.756, "0.756em") to cap(l.lead.second, 0.886, "0.886em"),
            secgap = cap(l.secgap, 12.0, "12pt"),
            entrygap = cap(l.entrygap, 7.0, "7pt"),
        )
    }

    /**
     * The block, or null when the template does not parse or the look is not in it. [footer] is the page footer switch the
     * engine takes; [marginsKey] is style.margins; [level] is the fit level this document is rendered at.
     */
    fun build(
        templateText: String, lookId: String, marginsKey: String, level: Int, footer: Boolean, dir: String,
        fontSizeScale: Double, accent: String, templateHash: String, page: String, pageMm: Map<String, Pair<Double, Double>>,
        variant: String = "a",
    ): JsonObject? {
        val t = parse(templateText) ?: return null
        val raw = t.looks[lookId] ?: return null
        val modern = LayoutVersion.hashes.filterKeys { it != "native-legacy" }.values.any { templateHash == it || templateHash == it.take(12) }
        val b = modern && variant == "b"
        // The immutable B template applies these overrides AFTER level-3 caps, not before.
        val compressed = compress(raw, level)
        val l = if (b) when(lookId) {
            "minimal-1" -> compressed.copy(name="21pt" to "20pt",track="0.16em",secgap="19pt",entrygap="14pt")
            "executive-1" -> compressed.copy(name="31pt" to "29pt",sec="10pt" to "12.5pt")
            "classic-1" -> compressed.copy(name="25pt" to "23pt",track="0.16em")
            "clean-1" -> compressed.copy(name="22pt" to "21pt")
            else -> compressed
        } else compressed
        val band = lookId in t.bandLooks || (b && lookId == "organised-1")
        val reversed = if(modern && lookId=="creative-1") !b else lookId in t.reversedLooks
        // body: min(10pt, body) at level 3, otherwise the table's body scaled by the document's fontSizeScale
        val bodyUsed = if (level >= 3) {
            if (num(l.body) > 10.0) "10pt" else l.body
        } else {
            val scaled = num(l.body) * fontSizeScale
            fmt(Math.round(scaled * 100.0) / 100.0) + "pt"
        }
        val off = when (marginsKey) { "compact" -> -3.0; "relaxed" -> 4.0; else -> 0.0 }
        val mx0 = Math.max(12.0, raw.marginMm + off)
        val mxb = if (level >= 2) Math.min(mx0, 12.0) else mx0
        // the template's own side floor: `tpl == "cards-1"` 15mm, band looks and twotone-1 14.5mm, the colour looks 12.3mm
        val floor = t.marginFloorsMm[lookId] ?: if (band || lookId == "twotone-1") t.bandMarginFloorMm else 0.0
        val side = if (floor > 0) Math.max(mxb, floor) else mxb
        val hasRail = lookId in t.railLooks
        val start = side + if (hasRail) t.railWidthMm + t.railGapMm else 0.0
        val my = if (level >= 2) 12.0 else Math.max(12.0, mx0 - 4.0)
        val top = my + if (level >= 3) 0.3 else 1.0
        val bottom = my + if (footer) 5.2 else 1.2
        val bandPad = lits(templateText, "bpad").lastOrNull { it.endsWith("pt") }
        // `#let bset = if ... { ... } else if tpl == "creative-1" { 8pt } else { 6pt }`: the two literals, creative first
        val outsets = lits(templateText, "bset").filter { it.endsWith("pt") }
        val (w, h) = pageMm[page] ?: pageMm["A4"] ?: (210.0 to 297.0)

        return buildJsonObject {
            put("schema", JsonPrimitive(SCHEMA))
            put("fitLevel", JsonPrimitive(level))
            put("templateId", JsonPrimitive(lookId))
            put("templateHash", JsonPrimitive(templateHash))
            put("page", buildJsonObject { put("width", JsonPrimitive(fmt(w) + "mm")); put("height", JsonPrimitive(fmt(h) + "mm")) })
            put("size", buildJsonObject {
                put("name", pairObj(l.name)); put("role", pairObj(l.role)); put("contact", JsonPrimitive(l.contact))
                put("sec", pairObj(l.sec)); put("track", JsonPrimitive(l.track)); put("body", JsonPrimitive(bodyUsed))
                put("lead", pairObj(l.lead)); put("secgap", JsonPrimitive(l.secgap)); put("entrygap", JsonPrimitive(l.entrygap))
                put("bulletgap", JsonPrimitive(l.bulletgap))
            })
            put("margins", buildJsonObject {
                put("top", JsonPrimitive(fmt(top) + "mm")); put("bottom", JsonPrimitive(fmt(bottom) + "mm"))
                put("start", JsonPrimitive(fmt(start) + "mm")); put("end", JsonPrimitive(fmt(side) + "mm"))
            })
            put("rail", if (hasRail) buildJsonObject {
                put("dropped", JsonPrimitive(false))
                put("width", JsonPrimitive(fmt(t.railWidthMm) + "mm")); put("gap", JsonPrimitive(fmt(t.railGapMm) + "mm"))
                put("pad", JsonPrimitive(fmt(t.railPadMm) + "mm")); put("textWidth", JsonPrimitive(fmt(t.railWidthMm - 2 * t.railPadMm) + "mm"))
                put("body", JsonPrimitive(t.railBody)); put("contact", JsonPrimitive(t.railContact))
            } else buildJsonObject { put("dropped", JsonPrimitive(true)) })
            put("accent", JsonPrimitive(accent))
            put("inputs", buildJsonObject {
                put("footer", JsonPrimitive(footer)); put("dir", JsonPrimitive(dir))
                put("fontSizeScale", JsonPrimitive(fontSizeScale))
            })
            if (band) put("band", buildJsonObject {
                put("reversed", JsonPrimitive(reversed))
                // band-fill: accent for bandcolour-1, #EDEDED for creative-1, #F2F2F2 otherwise
                put("fill", JsonPrimitive(if (lookId == "bandcolour-1" || (modern && lookId=="creative-1")) accent else if (lookId == "creative-1") "#EDEDED" else if(b && lookId=="organised-1") "#E8EEEE" else "#F2F2F2"))
                put("padding", JsonPrimitive(bandPad ?: "0pt"))
                put("outset", JsonPrimitive(if (lookId == "creative-1") (outsets.getOrNull(0) ?: "8pt") else (outsets.getOrNull(1) ?: "6pt")))
                // the panel insets scale with the fit level's pad: 1.0 at levels 0-2, 0.3 at level 3
                val padF = if (level >= 3) 0.3 else 1.0
                put("insetTop", JsonPrimitive(fmt(Math.round(6.5 * padF * 100.0) / 100.0) + "pt"))
                put("insetBottom", JsonPrimitive(fmt(Math.round(Math.max(5.0 * padF, 9.0) * 100.0) / 100.0) + "pt"))
                put("marginFloor", JsonPrimitive(fmt(t.bandMarginFloorMm) + "mm"))
                put("sectionGapMul", JsonPrimitive(t.bandSectionGapMul))
            })
        }
    }

    private fun pairObj(p: Pair<String, String>) = buildJsonObject {
        put("ltr", JsonPrimitive(p.first)); put("rtl", JsonPrimitive(p.second))
    }

    /** The fit level a stored block was computed at, or null when the document has no block. */
    fun levelOf(render: JsonObject?): Int? =
        (render?.get("fitLevel") as? JsonPrimitive)?.content?.toIntOrNull()

    /**
     * The block's required keys, exactly the contract's own list (contracts/resolved-cv.schema.json and cv.schema.json,
     * `$defs/Render.required`). A test reads both schemas and fails if these lists drift apart, so the rule the engine
     * enforces cannot quietly stop being the rule the contract states.
     */
    val REQUIRED_TOP = listOf("schema", "fitLevel", "templateId", "templateHash", "page", "size", "margins", "rail", "accent", "inputs")
    internal val REQUIRED_PAGE = listOf("width", "height")
    internal val REQUIRED_PAIR = listOf("ltr", "rtl")
    internal val REQUIRED_SIZE = listOf("name", "role", "contact", "sec", "track", "body", "lead", "secgap", "entrygap", "bulletgap")
    internal val REQUIRED_MARGINS = listOf("top", "bottom", "start", "end")
    internal val REQUIRED_RAIL = listOf("dropped", "width", "gap", "pad", "textWidth", "body", "contact")
    internal val REQUIRED_INPUTS = listOf("footer", "dir", "fontSizeScale")
    internal val REQUIRED_BAND = listOf("reversed", "fill", "padding", "outset", "insetTop", "insetBottom", "marginFloor", "sectionGapMul")

    /**
     * What a present block is missing, as dotted paths, empty when it may render. Unknown keys are never a problem:
     * forward compatibility means a field a newer build wrote survives an older build, so only absence is refused.
     */
    fun problems(render: JsonObject): List<String> {
        val bad = ArrayList<String>()
        fun obj(path: String): JsonObject? {
            var cur: JsonObject? = render
            for (k in path.split('/')) if (k.isNotEmpty()) cur = cur?.get(k) as? JsonObject
            return cur
        }
        fun req(path: String, keys: List<String>) {
            val node = obj(path)
            if (node == null) { bad.add(path); return }
            for (k in keys) if (node[k] == null) bad.add(if (path.isEmpty()) k else "$path.$k")
        }
        req("", REQUIRED_TOP)
        req("page", REQUIRED_PAGE)
        req("size", REQUIRED_SIZE)
        for (pair in listOf("name", "role", "sec", "lead")) req("size/$pair", REQUIRED_PAIR)
        req("margins", REQUIRED_MARGINS)
        // a dropped rail is the whole rail block; a rail that draws carries its numbers
        val rail = obj("rail")
        if (rail == null) bad.add("rail")
        else if ((rail["dropped"] as? JsonPrimitive)?.content != "true") req("rail", REQUIRED_RAIL)
        req("inputs", REQUIRED_INPUTS)
        if (render["band"] != null) req("band", REQUIRED_BAND)
        if ((render["schema"] as? JsonPrimitive)?.content?.toIntOrNull() != SCHEMA) bad.add("schema")
        val level = (render["fitLevel"] as? JsonPrimitive)?.content?.toIntOrNull()
        if (level == null || level < 0 || level > 3) bad.add("fitLevel")
        return bad
    }
}
