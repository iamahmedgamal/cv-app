package cv.core

import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.booleanOrNull
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive

object Codec {
    val json = Json { ignoreUnknownKeys = true; encodeDefaults = false; explicitNulls = true }

    fun parseDocument(text: String): CvDocument = json.decodeFromString(CvDocument.serializer(), text)
    fun encodeDocument(doc: CvDocument): String = stringify(json.encodeToJsonElement(CvDocument.serializer(), doc), 1)
    fun resolvedToElement(r: ResolvedCv): JsonElement = json.encodeToJsonElement(ResolvedCv.serializer(), r)

    /** Parse `locales.json` (contracts). */
    fun parseLocales(text: String): List<LocaleInfo> =
        json.parseToJsonElement(text).jsonObject["locales"]!!.jsonArray.map {
            val o = it.jsonObject
            LocaleInfo(
                o["code"]!!.jsonPrimitive.content, o["dir"]!!.jsonPrimitive.content, o["script"]!!.jsonPrimitive.content,
                o["tier"]!!.jsonPrimitive.content.toInt(), o["digits"]?.jsonPrimitive?.content, o["name"]?.jsonPrimitive?.content,
            )
        }

    /** Parse a flat string catalog (`i18n/<code>.json`). */
    fun parseCatalog(text: String): Map<String, String> =
        json.parseToJsonElement(text).jsonObject.mapValues { it.value.jsonPrimitive.content }

    /**
     * Same output as JavaScript `JSON.stringify(value, null, indent)`, so Kotlin and reference goldens can be compared byte for byte.
     */
    fun stringify(e: JsonElement, indent: Int = 1): String { val sb = StringBuilder(); write(sb, e, indent, 0); return sb.toString() }

    private fun write(sb: StringBuilder, e: JsonElement, indent: Int, depth: Int) {
        when (e) {
            is JsonNull -> sb.append("null")
            is JsonPrimitive -> if (e.isString) quote(sb, e.content) else sb.append(e.content)
            is JsonArray -> {
                if (e.isEmpty()) { sb.append("[]"); return }
                sb.append("[\n")
                e.forEachIndexed { i, v ->
                    pad(sb, indent, depth + 1); write(sb, v, indent, depth + 1)
                    if (i < e.size - 1) sb.append(',')
                    sb.append('\n')
                }
                pad(sb, indent, depth); sb.append(']')
            }
            is JsonObject -> {
                if (e.isEmpty()) { sb.append("{}"); return }
                sb.append("{\n")
                var i = 0
                for ((k, v) in e) {
                    pad(sb, indent, depth + 1); quote(sb, k); sb.append(": "); write(sb, v, indent, depth + 1)
                    if (++i < e.size) sb.append(',')
                    sb.append('\n')
                }
                pad(sb, indent, depth); sb.append('}')
            }
        }
    }

    private fun pad(sb: StringBuilder, indent: Int, depth: Int) { repeat(indent * depth) { sb.append(' ') } }

    private fun quote(sb: StringBuilder, s: String) {
        sb.append('"')
        for (c in s) when {
            c == '"' -> sb.append("\\\"")
            c == '\\' -> sb.append("\\\\")
            c == '\b' -> sb.append("\\b")
            c == '\u000C' -> sb.append("\\f")
            c == '\n' -> sb.append("\\n")
            c == '\r' -> sb.append("\\r")
            c == '\t' -> sb.append("\\t")
            c < ' ' -> sb.append("\\u").append(String.format("%04x", c.code))
            else -> sb.append(c)
        }
        sb.append('"')
    }
}
