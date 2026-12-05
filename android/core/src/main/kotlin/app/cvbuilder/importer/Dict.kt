// Heading matcher + dictionary access. Port of src/dict.ts logic (data in DictData.kt, generated).
package app.cvbuilder.importer

import java.text.Normalizer

private val extra = LinkedHashMap<String, MutableList<String>>()

private val RE_DIACRITICS = jsRe("[\\u0640\\u064B-\\u065F]", "g")
private val RE_ALEF = jsRe("[أإآ]", "g")
private val RE_YAA = jsRe("ى", "g")
private val RE_TAA = jsRe("ة", "g")
private val RE_PUNCT = jsRe("[:：\\-–—_|•·*#.()\\[\\]/\\\\]+", "g")
private val RE_WS = jsRe("\\s+", "g")

val normHead = { s: String ->
    jsReplaceAll(
        jsReplaceAll(
            jsReplaceAll(
                jsReplaceAll(
                    jsReplaceAll(
                        jsReplaceAll(Normalizer.normalize(s, Normalizer.Form.NFKC).lowercase(), RE_DIACRITICS, ""),
                        RE_ALEF, "ا"),
                    RE_YAA, "ي"),
                RE_TAA, "ه"),
            RE_PUNCT, " "),
        RE_WS, " ").trim()
}

private fun buildIndex(): LinkedHashMap<String, String> {
    val idx = LinkedHashMap<String, String>()
    for ((k, list) in DictData.HEADINGS) for (h in list + (extra[k] ?: emptyList())) idx[normHead(h)] = k
    return idx
}

private var HEAD_INDEX = buildIndex()

/** Lane F supplies richer data later; these add to the built-in fallback headings. */
fun setExtraHeadings(more: Map<String, List<String>>) {
    for ((k, v) in more) extra.getOrPut(k) { mutableListOf() }.addAll(v)
    HEAD_INDEX = buildIndex()
}

/** Returns the section kind if the whole line is a heading. */
fun matchHeading(line: String): String? {
    if (line.length > 50) return null
    val n = normHead(line)
    if (n.isEmpty()) return null
    return HEAD_INDEX[n]
}
