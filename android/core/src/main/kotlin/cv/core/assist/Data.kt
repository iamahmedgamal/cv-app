package cv.core.assist

import cv.core.assist.Text.norm
import kotlinx.serialization.json.*

/** Reads the shared lane K / lane F data files by relative name (e.g. "lane-f/weak-phrases.json"). Wording lives in those files, never in Kotlin. */
fun interface DataSource { fun read(name: String): String }

class DictEntry(val id: String, val en: List<String> = emptyList(), val ar: List<String> = emptyList(), val groupId: String = "", val aliases: List<String> = emptyList(), val reviewed: Boolean = false)
class Dictionaries(val verbs: List<DictEntry>, val weakPhrases: List<DictEntry>, val skills: List<DictEntry>, val resultEn: List<String>, val resultAr: List<String>, val stopEn: List<String>, val stopAr: List<String>)
class Limits(val bulletEn: IntArray, val bulletAr: IntArray, val bulletDefault: IntArray, val gapMonths: Int, val repeatedVerbMin: Int, val shortPageTarget: Int, val mixedShare: Double, val mixedMinLetters: Int) {
    fun bullet(locale: String) = when (locale) { "en" -> bulletEn; "ar" -> bulletAr; else -> bulletDefault }
}
class Rule(val path: String, val kind: String, val field: String?, val section: String?, val min: Int?, val weight: Int)

class AssistData(private val src: DataSource) {
    private val js = Json
    private fun parse(n: String) = js.parseToJsonElement(src.read(n))
    private fun JsonElement.strs(): List<String> = this.jsonArray.map { it.jsonPrimitive.content }
    private fun uniq(a: List<String>): List<String> = a.map { it.trim() }.filter { it.isNotEmpty() }.distinct()
    private fun forms(e: JsonObject): Pair<List<String>, List<String>> {
        val al = e["aliases"] as? JsonObject
        return uniq(listOf(e["en"]!!.jsonPrimitive.content) + (al?.get("en")?.strs() ?: emptyList())) to
            uniq(listOf(e["ar"]!!.jsonPrimitive.content) + (al?.get("ar")?.strs() ?: emptyList()))
    }
    val weakSeverity: Map<String, String> = parse("weak-phrase-severity.json").jsonObject["severity"]!!.jsonObject.mapValues { it.value.jsonPrimitive.content }
    val limits: Limits = parse("limits.json").jsonObject.let { o ->
        val b = o["bulletWords"]!!.jsonObject
        fun mm(k: String) = b[k]!!.jsonObject.let { intArrayOf(it["min"]!!.jsonPrimitive.int, it["max"]!!.jsonPrimitive.int) }
        Limits(mm("en"), mm("ar"), mm("default"), o["gapMonths"]!!.jsonPrimitive.int, o["repeatedVerbMin"]!!.jsonPrimitive.int, o["shortPageTarget"]!!.jsonPrimitive.int, o["mixedLanguageShare"]!!.jsonPrimitive.double, o["mixedLanguageMinLetters"]!!.jsonPrimitive.int)
    }
    val rules: List<Rule> = parse("completeness-weights.json").jsonObject["rules"]!!.jsonArray.map { r ->
        val o = r.jsonObject
        Rule(o["path"]!!.jsonPrimitive.content, o["kind"]!!.jsonPrimitive.content, o["field"]?.jsonPrimitive?.content, o["section"]?.jsonPrimitive?.content, o["min"]?.jsonPrimitive?.int, o["weight"]!!.jsonPrimitive.int)
    }
    val dict: Dictionaries = run {
        val ex = (parse("weak-phrase-exclusions.json").jsonObject.let { it["ar"]!!.strs() + it["en"]!!.strs() }).map { norm(it) }.toSet()
        val verbs = ArrayList<DictEntry>()
        for (e in parse("lane-f/action-verbs.json").jsonArray) {
            val o = e.jsonObject; val (en, ar) = forms(o)
            verbs.add(DictEntry(o["group"]?.jsonPrimitive?.contentOrNull ?: o["id"]!!.jsonPrimitive.content, en.map { it.split(Regex("\\s+"))[0] }, ar.map { it.split(Regex("\\s+"))[0] }))
        }
        for (s in parse("verb-forms-supplement.json").jsonObject["entries"]!!.jsonArray) {
            val o = s.jsonObject; val f = o["forms"]!!.jsonObject
            verbs.add(DictEntry(o["id"]!!.jsonPrimitive.content, f["en"]!!.strs(), f["ar"]!!.strs()))
        }
        val weak = parse("lane-f/weak-phrases.json").jsonArray.map { e ->
            val o = e.jsonObject; val (en, ar) = forms(o)
            DictEntry(o["id"]!!.jsonPrimitive.content, en.filter { norm(it) !in ex }, ar.filter { norm(it) !in ex }, o["group"]?.jsonPrimitive?.contentOrNull ?: "", reviewed = o["reviewed"]?.jsonPrimitive?.booleanOrNull == true)
        }
        val skills = parse("lane-f/skills.json").jsonArray.map { e ->
            val o = e.jsonObject; val (en, ar) = forms(o)
            DictEntry(o["id"]!!.jsonPrimitive.content, aliases = uniq(en + ar))
        }
        val rv = parse("result-verbs.json").jsonObject; val sw = parse("stopwords.json").jsonObject
        Dictionaries(verbs, weak, skills, rv["en"]!!.strs(), rv["ar"]!!.strs(), sw["en"]!!.strs(), sw["ar"]!!.strs())
    }
}
