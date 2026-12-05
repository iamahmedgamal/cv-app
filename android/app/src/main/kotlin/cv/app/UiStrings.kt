package cv.app

import android.content.Context
import cv.core.Catalogs
import cv.core.Codec
import cv.core.IcuFormat
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import cv.core.LocaleInfo

/**
 * All user-visible text. Layers (later wins): contracts catalog (`contract/i18n/<code>.json`) then this app's `ui/<code>.json`.
 * Missing key in a locale falls back to English, and finally to a visible `⟦key⟧` marker so QA can see it (never silently shown as a bare key).
 */
class UiStrings(private val ctx: Context) {
    private val cache = HashMap<String, Map<String, String>>()
    val locales: List<LocaleInfo> = Codec.parseLocales(read("contract/locales.json")!!)
    val catalogs: Catalogs by lazy {
        val codes = (ctx.assets.list("contract/i18n") ?: emptyArray()).map { it.removeSuffix(".json") }.filter { !it.contains(".") && !it.startsWith("ui-") }
        Catalogs(codes.associateWith { Codec.parseCatalog(read("contract/i18n/$it.json")!!) })
    }

    private fun read(path: String): String? = try { ctx.assets.open(path).bufferedReader(Charsets.UTF_8).use { it.readText() } } catch (e: Exception) { null }

    private fun layer(code: String): Map<String, String> = cache.getOrPut(code) {
        val a = read("contract/i18n/$code.json")?.let { Codec.parseCatalog(it) } ?: emptyMap()
        val c = read("contract/i18n/ui.$code.json")?.let { Codec.parseCatalog(it) } ?: emptyMap()
        val b = read("ui/$code.json")?.let { Codec.parseCatalog(it) } ?: emptyMap()
        a + b + c
    }

    fun has(code: String) = read("ui/$code.json") != null
    val uiLocales: List<String> get() = locales.map { it.code }.filter { has(it) }

    /** Text for [key] in [code] (English fallback), or null when the key does not exist anywhere. */
    fun find(code: String, key: String): String? = layer(code)[key] ?: layer("en")[key]

    fun get(code: String, key: String, vararg args: Any): String {
        val raw = layer(code)[key] ?: layer("en")[key] ?: return "\u27E6$key\u27E7"
        return fill(code, key, raw, args)
    }

    private val params: Map<String, Map<String, Any>> by lazy {
        val el = read("contract/i18n/ui-params.json")?.let { Codec.json.parseToJsonElement(it) } ?: return@lazy emptyMap()
        el.jsonObject.filterKeys { it != "note" }.mapValues { (_, v) ->
            v.jsonObject.mapValues { (_, p) -> p.jsonObject["value"]?.jsonPrimitive?.content?.toLongOrNull() ?: p.jsonObject["value"]?.jsonPrimitive?.content ?: "" }
        }
    }

    /** ICU subset (named, positional, plural with Arabic categories) via the tested core [IcuFormat]; numbers about the product come from ui-params.json. */
    private fun fill(code: String, key: String, raw: String, args: Array<out Any>): String =
        IcuFormat.format(raw, code, (params[key] ?: emptyMap()) + args.filterIsInstance<Pair<*, *>>().associate { it.first.toString() to (it.second ?: "") }, args.filter { it !is Pair<*, *> })
}
