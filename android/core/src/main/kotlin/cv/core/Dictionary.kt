package cv.core

import cv.core.assist.Text
import kotlinx.serialization.json.*

/** Reads one domain file ("job-titles") as JSON text, or null when it does not exist. Never fetches from the network. */
fun interface DictSource { fun read(domain: String): String? }

/** One suggestion. [label] is in the asked locale, [other] is the other language (for display only). Nothing here is ever applied automatically. */
data class Suggestion(val id: String, val label: String, val other: String, val reviewed: Boolean, val group: String?, val source: String)

/**
 * Lane F dictionary suggestions. Domain files are loaded lazily, one at a time. Suggestions only: the caller shows them and the user picks.
 * Arabic labels are shown only when reviewed, or when [showUnreviewed] is true (SHOW_UNREVIEWED, local builds). English is always shown.
 */
class Dictionary(private val source: DictSource, private val showUnreviewed: Boolean) {
    private class Entry(val id: String, val en: String, val ar: String, val reviewed: Boolean, val group: String?, val src: String, val keys: List<String>, val enN: String, val arN: String)
    private val cache = HashMap<String, List<Entry>>()
    val loadedDomains: Set<String> get() = cache.keys

    private fun load(domain: String): List<Entry> = cache.getOrPut(domain) {
        val text = source.read(domain) ?: return@getOrPut emptyList()
        Json.parseToJsonElement(text).jsonArray.mapNotNull { e ->
            val o = e.jsonObject
            val en = o["en"]?.jsonPrimitive?.contentOrNull ?: return@mapNotNull null
            val ar = o["ar"]?.jsonPrimitive?.contentOrNull ?: return@mapNotNull null
            val al = o["aliases"]?.jsonObject?.values?.flatMap { it.jsonArray.map { x -> x.jsonPrimitive.content } } ?: emptyList()
            Entry(o["id"]!!.jsonPrimitive.content, en, ar, o["reviewed"]?.jsonPrimitive?.booleanOrNull ?: false, o["group"]?.jsonPrimitive?.contentOrNull,
                o["source"]?.jsonPrimitive?.contentOrNull ?: "", (listOf(en, ar) + al).map { Text.norm(it) }, Text.norm(en), Text.norm(ar))
        }
    }

    /** Best matches for [query] in [domain] for a CV in [locale] ("ar", "en", "ar-EG"...). Empty query gives nothing. */
    fun suggest(domain: String, query: String, locale: String, limit: Int = 8): List<Suggestion> {
        val q = Text.norm(query).trim(); if (q.isEmpty()) return emptyList()
        val ar = locale.substringBefore('-') == "ar"
        val scored = ArrayList<Pair<Int, Entry>>()
        for (e in load(domain)) {
            if (ar && !e.reviewed && !showUnreviewed) continue
            val s = score(e, q); if (s > 0) scored.add(s to e)
        }
        return scored.sortedWith(compareBy({ -it.first }, { it.second.id })).take(limit).map { (_, e) ->
            Suggestion(e.id, if (ar) e.ar else e.en, if (ar) e.en else e.ar, e.reviewed, e.group, e.src)
        }
    }

    private fun score(e: Entry, q: String): Int {
        var best = 0
        for ((i, k) in e.keys.withIndex()) {
            val primary = i < 2
            val s = when {
                k == q -> 100
                k.startsWith(q) -> 80
                k.split(' ', '-', '/').any { it.startsWith(q) } -> 60
                k.contains(q) -> 40
                else -> 0
            }
            if (s > 0) best = maxOf(best, if (primary) s else s - 5)
        }
        return best
    }
}
