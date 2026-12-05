package cv.core

import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive

/**
 * The looks the bundled engine template declares, in declaration order. The template is the artifact that ships:
 * when a new template lands with more looks in its `#let P = ( ... )` dictionary, the picker grows with no code change.
 * Labels come from ui.template.<id> (app strings), colours from tokens.templates.items.<id> (contract).
 */
object Looks {
    // The P dictionary spans from `#let P = (` to the `.at(data.templateId, default: none)` lookup.
    private val P_BLOCK = Regex("(?s)#let P = \\((.*?)\\)\\.at\\(data\\.templateId")
    // Look ids are the quoted keys at the start of an entry line (values hold no quoted strings).
    private val KEY = Regex("(?m)^\\s*\"([a-z0-9-]+)\"\\s*:")

    fun declared(templateSource: String): List<String> {
        val m = P_BLOCK.find(templateSource) ?: return emptyList()
        return KEY.findAll(m.groupValues[1]).map { it.groupValues[1] }.toList()
    }

    /** Declared looks grouped by their tokens.templates.items.<id>.family, families in the order the template first
     *  declares them, looks in declaration order inside each family. The template orders by family, so the picker
     *  grouping follows the declaration, never a hard-coded list. A look with no family entry lands in "other". */
    fun families(templateSource: String, tokensJson: String): List<Pair<String, List<String>>> {
        val items = Codec.json.parseToJsonElement(tokensJson).jsonObject["templates"]?.jsonObject?.get("items")?.jsonObject
        val out = LinkedHashMap<String, MutableList<String>>()
        for (look in declared(templateSource)) {
            val fam = items?.get(look)?.jsonObject?.get("family")?.jsonPrimitive?.contentOrNull ?: "other"
            out.getOrPut(fam) { ArrayList() }.add(look)
        }
        return out.map { (f, l) -> f to l }
    }
}
