package cv.core.assist

import cv.core.assist.Text.arVariants
import cv.core.assist.Text.hasMetric
import cv.core.assist.Text.hash16
import cv.core.assist.Text.letterShares
import cv.core.assist.Text.norm
import cv.core.assist.Text.stem
import cv.core.assist.Text.tokens
import cv.core.assist.Text.wordCount
import cv.core.assist.Text.ymIndex
import kotlinx.serialization.json.*

/** Port of lane K assist (findings engine). Input is the raw CvDocument JSON so unknown fields never break it. No Date, no random, no network, no storage. */
class Finding(val id: String, val code: String, val severity: String, val path: String, val span: IntArray?, val messageKey: String, val params: Map<String, Any>?)
class Completeness(val percent: Int, val missing: List<String>)
class KeywordGap(val jobHash: String, val present: List<String>, val missing: List<String>)
class FindingsResult(val cvId: String, val findings: List<Finding>, val completeness: Completeness, val keywordGap: KeywordGap?) {
    fun toJson(): JsonObject = buildJsonObject {
        put("schemaVersion", 1); put("cvId", cvId)
        put("findings", JsonArray(findings.map { f ->
            buildJsonObject {
                put("id", f.id); put("code", f.code); put("severity", f.severity); put("path", f.path)
                f.span?.let { put("span", JsonArray(it.map { x -> JsonPrimitive(x) })) }
                put("messageKey", f.messageKey)
                f.params?.let { p -> put("params", buildJsonObject { p.forEach { (k, v) -> if (v is Int) put(k, v) else put(k, v.toString()) } }) }
            }
        }))
        put("completeness", buildJsonObject { put("percent", completeness.percent); put("missing", JsonArray(completeness.missing.map { JsonPrimitive(it) })) })
        keywordGap?.let { g -> put("keywordGap", buildJsonObject { put("jobHash", g.jobHash); put("present", JsonArray(g.present.map { JsonPrimitive(it) })); put("missing", JsonArray(g.missing.map { JsonPrimitive(it) })) }) }
    }
}

// ---- view.ts
internal class PLine(val path: String, val text: String, val role: String, val itemId: String? = null)
private fun JsonElement?.str(): String? = (this as? JsonPrimitive)?.takeIf { it.isString }?.content
private fun JsonElement?.obj(): JsonObject? = this as? JsonObject
private fun JsonElement?.arr(): JsonArray? = this as? JsonArray
private val JS_WS = Regex("^[\\s\u00A0\u1680\u2000-\u200A\u2028\u2029\u202F\u205F\u3000\uFEFF]+|[\\s\u00A0\u1680\u2000-\u200A\u2028\u2029\u202F\u205F\u3000\uFEFF]+$")
private fun jsTrim(s: String) = s.replace(JS_WS, "")

internal fun ltext(t: JsonElement?, locale: String): String {
    val o = t.obj() ?: return ""
    val v = o[locale].str() ?: o["und"].str() ?: ""
    return if (jsTrim(v).isNotEmpty()) v else ""
}
internal fun isVisible(cv: JsonObject, path: String): Boolean = (cv["fields"].obj()?.get(path).obj()?.get("visible") as? JsonPrimitive)?.let { !(it.booleanOrNull == false) } ?: true
internal fun override(cv: JsonObject, path: String, locale: String): String? = cv["overrides"].obj()?.get(path).obj()?.get(locale).str()
internal fun textAt(cv: JsonObject, path: String, base: JsonElement?, locale: String): String = override(cv, path, locale) ?: ltext(base, locale)
internal fun visibleSections(cv: JsonObject): List<JsonObject> =
    (cv["sections"].arr() ?: JsonArray(emptyList())).mapNotNull { it.obj() }.filter { (it["visible"] as? JsonPrimitive)?.booleanOrNull == true }.sortedBy { it["order"]!!.jsonPrimitive.double }
internal fun section(cv: JsonObject, kind: String): JsonObject? = cv["sections"].arr()?.mapNotNull { it.obj() }?.firstOrNull { it["kind"].str() == kind }
private val KINDS = setOf("experience", "education", "skills", "languages", "certifications", "projects", "courses", "awards", "references")
internal fun sectionItems(profile: JsonObject, cv: JsonObject, sec: JsonObject): List<JsonObject> {
    val kind = sec["kind"].str()!!
    var arr: List<JsonObject> = emptyList()
    if (kind == "custom") arr = profile["custom"].obj()?.get(sec["id"].str() ?: "").arr()?.mapNotNull { it.obj() } ?: emptyList()
    else if (kind in KINDS) arr = profile[kind].arr()?.mapNotNull { it.obj() } ?: emptyList()
    val ids = sec["itemIds"].arr()
    if (ids != null) arr = ids.mapNotNull { id -> arr.firstOrNull { it["id"].str() == id.str() } }
    return arr.filter { isVisible(cv, "$kind.${it["id"].str()}") }
}
internal class Bul(val path: String, val id: String, val text: String)
internal fun expBullets(cv: JsonObject, e: JsonObject, cvPath: String): List<Bul> {
    val out = ArrayList<Bul>()
    for (b in e["bullets"].arr() ?: JsonArray(emptyList())) {
        val bo = b.obj() ?: continue
        val rel = "experience.${e["id"].str()}.bullets.${bo["id"].str()}"
        if (!isVisible(cv, rel)) continue
        val text = textAt(cv, rel, bo["text"], cv["locale"].str()!!)
        if (jsTrim(text).isNotEmpty()) out.add(Bul("$cvPath.$rel", bo["id"].str()!!, text))
    }
    return out
}
internal fun proseLines(profile: JsonObject, cv: JsonObject, cvPath: String): List<PLine> {
    val out = ArrayList<PLine>(); val loc = cv["locale"].str()!!
    for (sec in visibleSections(cv)) {
        val kind = sec["kind"].str()
        if (kind == "summary") {
            val t = textAt(cv, "summary", profile["summary"], loc)
            if (jsTrim(t).isNotEmpty()) out.add(PLine("$cvPath.summary", t, "summary"))
        } else if (kind == "experience") {
            for (e in sectionItems(profile, cv, sec)) for (b in expBullets(cv, e, cvPath)) out.add(PLine(b.path, b.text, "bullet", e["id"].str()))
        }
    }
    return out
}

class Assist(private val data: AssistData) {
    private val AR = setOf("ar", "fa", "ur")
    private val LATIN = setOf("en", "fr", "es", "de", "tr", "pt", "it", "id")
    private val dict = data.dict; private val limits = data.limits

    private class Weak(val id: String, val groupId: String, val words: List<String>, val lang: String, val reviewed: Boolean)
    private fun words(s: String) = tokens(s).map { norm(it.text) }
    private val verbForm: Map<String, String>
    private val weak: List<Weak>
    private val result: Set<String>
    init {
        val vf = LinkedHashMap<String, String>()
        for (v in dict.verbs) for (lang in listOf("en", "ar")) for (f in (if (lang == "en") v.en else v.ar)) { val k = norm(f); if (k !in vf) vf[k] = v.id }
        verbForm = vf
        val w = ArrayList<Weak>()
        for (e in dict.weakPhrases) for (lang in listOf("en", "ar")) for (p in (if (lang == "en") e.en else e.ar)) w.add(Weak(e.id, e.groupId, words(p), lang, e.reviewed))
        weak = w.sortedWith { a, b -> if (a.words.size != b.words.size) b.words.size - a.words.size else a.id.compareTo(b.id) }
        result = (dict.resultEn + dict.resultAr).map { norm(it) }.toSet()
    }
    private fun lookupVerb(w: String): String? { for (v in listOf(w) + arVariants(w)) verbForm[v]?.let { return it }; return null }
    private fun looksLikeVerb(w: String, ar: Boolean): Boolean =
        if (!ar) Regex("^[a-z]{3,}ed$").matches(w) else Regex("^[\u0621-\u064A]{3,}ت$").matches(w) && !w.endsWith("ات") && !w.startsWith("ال")
    private fun startsWithPhrase(ws: List<String>, phrase: List<String>) = phrase.isNotEmpty() && phrase.size <= ws.size && phrase.indices.all { ws[it] == phrase[it] }

    private fun f(code: String, severity: String, path: String, variant: String, params: Map<String, Any>? = null, span: IntArray? = null): Finding {
        val id = "$code:$path${if (variant.isNotEmpty()) ":$variant" else ""}"
        val pr = LinkedHashMap<String, Any>(); params?.let { pr.putAll(it) }
        if (variant.isNotEmpty() && variant != "default" && !Regex("^\\d+$").matches(variant)) pr["reason"] = variant
        return Finding(id, code, severity, path, span, "check.${code.lowercase()}", if (pr.isEmpty()) null else pr)
    }

    private val BULLET_LEAD = Regex("^[\\s\\-–—•·*▪●]+")
    fun openingWord(text: String): String { val t = tokens(text.replace(BULLET_LEAD, "")).firstOrNull(); return if (t != null) norm(t.text) else "" }

    class BR(val code: String, val variant: String, val severity: String, val params: Map<String, Any>? = null)
    fun analyzeBulletText(text: String, locale: String): List<BR> {
        val out = ArrayList<BR>(); val ar = locale in AR
        val clean = text.replace(BULLET_LEAD, ""); val ws = words(clean)
        val lim = limits.bullet(locale); val n = wordCount(text)
        if (n < lim[0]) out.add(BR("TOO_SHORT", "default", "suggest", mapOf("n" to n, "min" to lim[0])))
        if (n > lim[1]) out.add(BR("TOO_LONG", "default", "suggest", mapOf("n" to n, "max" to lim[1])))
        val wp = weak.firstOrNull { (if (ar) it.lang == "ar" else it.lang == "en") && startsWithPhrase(ws, it.words) }
        if (wp != null) out.add(BR("WEAK_OPENING", "weak_phrase", if (data.weakSeverity[wp.id] == "info") "info" else "suggest", mapOf("phraseId" to wp.id, "groupId" to wp.groupId, "reviewed" to (if (wp.reviewed) 1 else 0))))
        else if (ws.isNotEmpty()) { val w0 = ws[0]; if (lookupVerb(w0) == null && !looksLikeVerb(w0, ar)) out.add(BR("WEAK_OPENING", "not_verb", "suggest")) }
        if (!hasMetric(text) && ws.any { it in result || arVariants(it).any { v -> v in result } }) out.add(BR("NO_METRIC", "ask_number", "suggest", mapOf("ask" to "number")))
        return out
    }

    fun firstPersonSpans(text: String, locale: String): List<IntArray> {
        val out = ArrayList<IntArray>(); val ar = locale in AR; val toks = tokens(text)
        for (t in toks) {
            if (ar) { if (norm(t.text) in listOf("انا", "انني", "اني", "نفسي", "قمت")) out.add(intArrayOf(t.start, t.end)); continue }
            if (locale != "en") continue
            val raw = t.text
            if (raw == "I" && !(t.end < text.length && (text[t.end] == '.' || text[t.end] == '/'))) out.add(intArrayOf(t.start, t.end))
            else if (Regex("^I['\u2019](m|ve|ll|d)$", RegexOption.IGNORE_CASE).matches(raw) && raw[0] == 'I') out.add(intArrayOf(t.start, t.end))
            else if (Regex("^(my|me|myself)$", RegexOption.IGNORE_CASE).matches(raw)) out.add(intArrayOf(t.start, t.end))
        }
        return out
    }

    fun analyze(doc: JsonObject, cvIndex: Int, pageCount: Int?): List<Finding> {
        val profile = doc["profile"].obj()!!; val cv = doc["cvs"]!!.jsonArray[cvIndex].jsonObject
        val cp = "cvs[$cvIndex]"; val loc = cv["locale"].str()!!
        val out = ArrayList<Finding>()
        val p = profile["personal"].obj() ?: JsonObject(emptyMap())
        fun has(k: String) = p[k].str()?.let { jsTrim(it).isNotEmpty() } == true && isVisible(cv, "personal.$k")
        if (!has("email") && !has("phone")) out.add(f("MISSING_CONTACT", "warn", "$cp.personal", "default"))

        for (sec in visibleSections(cv)) {
            val kind = sec["kind"].str()!!
            val empty = if (kind == "summary") jsTrim(textAt(cv, "summary", profile["summary"], loc)).isEmpty() else sectionItems(profile, cv, sec).isEmpty()
            if (empty) out.add(f("SECTION_EMPTY", "suggest", "$cp.sections.${sec["id"].str()}", "default", mapOf("section" to kind)))
        }

        for (l in proseLines(profile, cv, cp)) {
            val fp = firstPersonSpans(l.text, loc)
            if (l.role == "bullet") for (r in analyzeBulletText(l.text, loc)) if (!(fp.isNotEmpty() && r.code == "WEAK_OPENING")) out.add(f(r.code, r.severity, l.path, if (r.variant == "default") "" else r.variant, r.params))
            for (sp in fp) out.add(f("FIRST_PERSON", "suggest", l.path, "${sp[0]}", null, sp))
        }

        val expSec = visibleSections(cv).firstOrNull { it["kind"].str() == "experience" }
        if (expSec != null) for (e in sectionItems(profile, cv, expSec)) {
            val seen = HashMap<String, Int>(); val bl = expBullets(cv, e, cp); val total = HashMap<String, Int>()
            val keys = bl.map { val w = openingWord(it.text); if (w.length >= 2) w else "" }
            keys.forEach { if (it.isNotEmpty()) total[it] = (total[it] ?: 0) + 1 }
            bl.forEachIndexed { i, b ->
                val k = keys[i]; if (k.isEmpty()) return@forEachIndexed
                val c = (seen[k] ?: 0) + 1; seen[k] = c; val tot = total[k]!!
                if (tot >= limits.repeatedVerbMin && c >= limits.repeatedVerbMin) out.add(f("REPEATED_WORD", "suggest", b.path, "default", mapOf("word" to k, "n" to tot)))
            }
        }

        class Period(val path: String, val s: Long, val e: Long, val kind: String)
        val periods = ArrayList<Period>()
        for (sec in visibleSections(cv)) {
            val kind = sec["kind"].str()!!
            if (kind !in listOf("experience", "education", "projects")) continue
            for (it in sectionItems(profile, cv, sec)) {
                val path = "$cp.$kind.${it["id"].str()}"
                val s = it["start"].str()?.let { x -> ymIndex(x, false) }
                val endStr = it["end"].str()
                val e = endStr?.let { x -> ymIndex(x, true) }
                if (s != null && e != null && e < s) { out.add(f("DATE_ORDER", "warn", path, "default")); continue }
                val endNullish = it["end"] == null || it["end"] is JsonNull
                if (s != null && kind != "projects") periods.add(Period(path, s, if (endNullish) Long.MAX_VALUE else (e ?: s), kind))
            }
        }
        val jobs = periods.filter { it.kind == "experience" }.sortedWith { x, y -> if (x.s != y.s) x.s.compareTo(y.s) else x.path.compareTo(y.path) }
        var maxEnd = Long.MIN_VALUE
        for (pr in jobs) {
            if (maxEnd != Long.MIN_VALUE) { val gap = pr.s - maxEnd - 1; if (gap > limits.gapMonths) out.add(f("DATE_GAP", "info", pr.path, "default", mapOf("n" to gap.toInt()))) }
            maxEnd = maxOf(maxEnd, pr.e)
        }

        for (l in proseLines(profile, cv, cp)) {
            val sh = letterShares(l.text)
            if (sh.total < limits.mixedMinLetters) continue
            if (loc in AR && sh.latin.toDouble() / sh.total > limits.mixedShare) out.add(f("MIXED_LANGUAGE", "info", l.path, "latin_in_arabic", mapOf("percent" to Math.floor(100.0 * sh.latin / sh.total + 0.5).toInt())))
            else if (loc in LATIN && sh.arabic.toDouble() / sh.total > limits.mixedShare) out.add(f("MIXED_LANGUAGE", "info", l.path, "arabic_in_latin", mapOf("percent" to Math.floor(100.0 * sh.arabic / sh.total + 0.5).toInt())))
        }

        if (pageCount != null && pageCount > limits.shortPageTarget) out.add(f("PAGE_COUNT", "info", cp, "default", mapOf("n" to pageCount)))
        return out
    }

    // ---- completeness.ts
    fun completeness(doc: JsonObject, cvIndex: Int): Completeness {
        val profile = doc["profile"].obj()!!; val cv = doc["cvs"]!!.jsonArray[cvIndex].jsonObject; val loc = cv["locale"].str()!!
        val p = profile["personal"].obj() ?: JsonObject(emptyMap())
        var earned = 0; var applicable = 0; val missing = ArrayList<String>()
        for (r in data.rules) {
            var appl = true; var ok = false
            if (r.kind == "personal") {
                appl = isVisible(cv, "personal.${r.field}")
                val v = p[r.field!!]; ok = if (v is JsonPrimitive && v.isString) jsTrim(v.content).isNotEmpty() else ltext(v, loc).isNotEmpty()
            } else if (r.kind == "links") {
                appl = isVisible(cv, "personal.links")
                ok = (p["links"].arr() ?: JsonArray(emptyList())).count { l -> val lo = l.obj(); lo != null && lo["url"].str()?.let { jsTrim(it).isNotEmpty() } == true && isVisible(cv, "personal.links.${lo["id"].str()}") } >= (r.min ?: 1)
            } else {
                val sec = section(cv, r.section!!); appl = sec != null && (sec["visible"] as? JsonPrimitive)?.booleanOrNull == true
                if (appl) {
                    if (r.kind == "section" && r.section == "summary") ok = jsTrim(textAt(cv, "summary", profile["summary"], loc)).isNotEmpty()
                    else if (r.kind == "section") {
                        val items = sectionItems(profile, cv, sec!!)
                        val named = items.filter { r.section != "skills" || ltext(it["name"], loc).isNotEmpty() }
                        ok = named.size >= (r.min ?: 1)
                    } else if (r.kind == "bullets") {
                        ok = sectionItems(profile, cv, sec!!).sumOf { expBullets(cv, it, "x").size } >= (r.min ?: 1)
                    }
                }
            }
            if (!appl) continue
            applicable += r.weight; if (ok) earned += r.weight else missing.add(r.path)
        }
        return Completeness(if (applicable == 0) 100 else Math.floor(100.0 * earned / applicable + 0.5).toInt(), missing)
    }

    // ---- keywords.ts
    private class Seg(val stems: List<String>, val surf: List<String>)
    private val SPLIT = Regex("\\.(?=[\\s\u00A0\u1680\u2000-\u200A\u2028\u2029\u202F\u205F\u3000\uFEFF]|\\z)|[\\n\\r,;:!?()\\[\\]•|،؛\"\u201C\u201D]+")
    private val EDGE = Regex("^[-'\u2019./]+|[-'\u2019./]+$")
    private val NUMLIKE = Regex("^[\\d.,]+$")
    private fun segments(text: String): List<Seg> {
        val t = norm(text).replace(Regex("\\.net(?![A-Za-z0-9_])"), "dotnet")
        return t.split(SPLIT).map { s ->
            val toks = tokens(s).map { it.text.replace(EDGE, "") }.filter { it.isNotEmpty() }
            Seg(toks.map { stem(it) }, toks)
        }.filter { it.stems.isNotEmpty() }
    }
    private fun seqAt(seg: List<String>, key: List<String>): Int {
        var i = 0
        outer@ while (i + key.size <= seg.size) { for (j in key.indices) if (seg[i + j] != key[j]) { i++; continue@outer }; return i }
        return -1
    }
    private fun keyOf(phrase: String) = segments(phrase).flatMap { it.stems }

    internal fun cvTextSegments(doc: JsonObject, cvIndex: Int): List<List<String>> {
        val profile = doc["profile"].obj()!!; val cv = doc["cvs"]!!.jsonArray[cvIndex].jsonObject; val loc = cv["locale"].str()!!
        val out = ArrayList<String>(); val pe = profile["personal"].obj() ?: JsonObject(emptyMap())
        if (isVisible(cv, "personal.headline")) out.add(ltext(pe["headline"], loc))
        for (l in proseLines(profile, cv, "x")) out.add(l.text)
        val skip = setOf("id", "bullets", "start", "end", "date", "url", "contact")
        for (sec in visibleSections(cv)) {
            val kind = sec["kind"].str()
            if (kind == "summary") continue
            for (it in sectionItems(profile, cv, sec)) for ((k, v) in it) { if (k in skip) continue; if (v is JsonObject) out.add(ltext(v, loc)) }
        }
        return out.filter { it.isNotEmpty() }.flatMap { t -> segments(t).map { it.stems } }
    }

    private class Cand(val key: List<String>, var count: Int, var dict: Boolean, val disp: String)
    private class Picked(val display: String, val count: Int, val keys: List<List<String>>)
    fun keywordGap(doc: JsonObject, cvIndex: Int, jobText: String, max: Int = 25, minFreq: Int = 2): KeywordGap {
        val stops = (dict.stopEn + dict.stopAr).map { stem(norm(it)) }.toSet()
        val segs = segments(jobText)
        val jobHash = hash16(segs.joinToString("|") { it.stems.joinToString(" ") })
        val cvSegs = cvTextSegments(doc, cvIndex)
        fun inCv(key: List<String>) = cvSegs.any { seqAt(it, key) >= 0 }
        val cand = LinkedHashMap<String, Cand>()
        fun bump(key: List<String>, surf: List<String>, isDict: Boolean) {
            val k = key.joinToString(" "); val c = cand[k]
            if (c != null) { c.count++; c.dict = c.dict || isDict } else cand[k] = Cand(key, 1, isDict, surf.joinToString(" "))
        }
        val covered = HashSet<String>()
        val skillKeys = dict.skills.map { sk -> sk to sk.aliases.map { keyOf(it) }.filter { it.isNotEmpty() } }
        class Hit(val display: String, var count: Int, val keys: List<List<String>>)
        val skillHit = LinkedHashMap<String, Hit>()
        for (s in segs) for ((sk, keys) in skillKeys) for (key in keys) {
            val at = seqAt(s.stems, key)
            if (at >= 0) {
                val h = skillHit[sk.id]
                if (h != null) h.count++ else skillHit[sk.id] = Hit(s.surf.subList(at, at + key.size).joinToString(" "), 1, keys)
                key.forEach { covered.add(it) }
            }
        }
        for (s in segs) {
            val st = s.stems
            for (i in st.indices) {
                val a = st[i]; if (a in stops || a.length < 3 || NUMLIKE.matches(a)) continue
                bump(listOf(a), listOf(s.surf[i]), false)
                val b = st.getOrNull(i + 1)
                if (b != null && b !in stops && b.length >= 3 && !NUMLIKE.matches(b)) bump(listOf(a, b), listOf(s.surf[i], s.surf[i + 1]), false)
            }
        }
        val picked = ArrayList<Picked>()
        val bigrams = cand.values.filter { it.key.size == 2 && it.count >= minFreq }
        for (c in bigrams) picked.add(Picked(c.disp, c.count, listOf(c.key)))
        for (c in cand.values) {
            if (c.key.size != 1 || c.count < minFreq) continue
            if (c.key[0] in covered) continue
            if (bigrams.any { c.key[0] in it.key && it.count >= c.count }) continue
            picked.add(Picked(c.disp, c.count, listOf(c.key)))
        }
        for (h in skillHit.values) if (picked.none { it.display == h.display }) picked.add(Picked(h.display, h.count, h.keys))
        val sorted = picked.sortedWith { a, b -> if (a.count != b.count) b.count - a.count else a.display.compareTo(b.display) }
        val present = ArrayList<String>(); val missing = ArrayList<String>()
        for (p in sorted.take(max)) (if (p.keys.any { inCv(it) }) present else missing).add(p.display)
        return KeywordGap(jobHash, present, missing)
    }

    /** Text of the prose line (summary or bullet) a finding path points at, for showing the finding next to its line. Null for other paths. */
    fun lineText(doc: JsonObject, cvId: String, path: String): String? {
        val i = doc["cvs"]!!.jsonArray.indexOfFirst { it.jsonObject["id"].str() == cvId }
        if (i < 0) return null
        return proseLines(doc["profile"].obj()!!, doc["cvs"]!!.jsonArray[i].jsonObject, "cvs[$i]").firstOrNull { it.path == path }?.text
    }

    /** runChecks({doc, cvId, pageCount}); jobText is used for this call only and never stored. */
    fun runChecks(doc: JsonObject, cvId: String, pageCount: Int?, jobText: String? = null): FindingsResult {
        val i = doc["cvs"]!!.jsonArray.indexOfFirst { it.jsonObject["id"].str() == cvId }
        require(i >= 0) { "unknown cvId" }
        val findings = analyze(doc, i, pageCount)
        val gap = if (jobText != null && jsTrim(jobText).isNotEmpty()) keywordGap(doc, i, jobText) else null
        return FindingsResult(cvId, findings, completeness(doc, i), gap)
    }
}
