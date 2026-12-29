package cv.core

import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive

/**
 * Signature colours per template id from contracts `tokens.json` (`templates.items.<id>.colour`).
 * Contract v1.0.48: a look with a colour sets the CV's default accent; looks without one use ink (#141414).
 */
object TemplateColours {
    /** The look's second colour (`colourB`): variant b starts on it, exactly as the web resolver does (Muse 2026-12-28). */
    fun parseB(tokensJson: String): Map<String, String> {
        val root = Codec.json.parseToJsonElement(tokensJson).jsonObject
        val items = root["templates"]?.jsonObject?.get("items")?.jsonObject ?: return emptyMap()
        val out = LinkedHashMap<String, String>()
        for ((id, v) in items) {
            val c = v.jsonObject["colourB"]?.jsonPrimitive?.contentOrNull ?: continue
            if (c.isNotBlank()) out[id] = c
        }
        return out
    }

    fun parse(tokensJson: String): Map<String, String> {
        val root = Codec.json.parseToJsonElement(tokensJson).jsonObject
        val items = root["templates"]?.jsonObject?.get("items")?.jsonObject ?: return emptyMap()
        val out = LinkedHashMap<String, String>()
        for ((id, v) in items) {
            val c = v.jsonObject["colour"]?.jsonPrimitive?.contentOrNull ?: continue
            if (c.isNotBlank()) out[id] = c
        }
        return out
    }
}
