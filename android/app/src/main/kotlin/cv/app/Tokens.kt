package cv.app

import androidx.compose.ui.graphics.Color
import cv.core.Codec
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.doubleOrNull
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive

fun hex(s: String): Color {
    val v = s.removePrefix("#").toLong(16)
    return Color((0xFF000000L or v).toInt())
}

data class ThemeColors(
    val ink: Color, val muted: Color, val rule: Color, val surface: Color, val surfaceDim: Color,
    val surfaceRaised: Color, val primary: Color, val onPrimary: Color, val danger: Color, val focusRing: Color,
)

data class TypeRole(val sizeSp: Float, val lineSp: Float, val weight: Int)

/** Reads contracts tokens.json (v1.1.0) from assets. No colour or size is hard-coded in UI code. */
class Tokens(private val root: JsonObject) {
    private fun num(e: kotlinx.serialization.json.JsonElement) = e.jsonPrimitive.doubleOrNull!!.toFloat()
    private val ui = root["ui"]!!.jsonObject
    private val theme = root["theme"]!!.jsonObject
    private val doc = root

    val touchMinDp: Float = num(ui["touchTargetMin_dp"]!!)

    /** Contract v1.0.48: a look with a signature colour in tokens.templates is the default accent; otherwise ink. */
    val templateColours: Map<String, String> =
        (root["templates"]?.jsonObject?.get("items")?.jsonObject ?: JsonObject(emptyMap()))
            .mapNotNull { (id, v) -> v.jsonObject["colour"]?.jsonPrimitive?.contentOrNull?.takeIf { c -> c.isNotBlank() }?.let { c -> id to c } }
            .toMap()
    /** The second colour of a look (tokens colourB); variant b starts on it. */
    val templateColoursB: Map<String, String> =
        (root["templates"]?.jsonObject?.get("items")?.jsonObject ?: JsonObject(emptyMap()))
            .mapNotNull { (id, v) -> v.jsonObject["colourB"]?.jsonPrimitive?.contentOrNull?.takeIf { c -> c.isNotBlank() }?.let { c -> id to c } }
            .toMap()
    val radiusSm = num(ui["radius"]!!.jsonObject["sm"]!!)
    val radiusMd = num(ui["radius"]!!.jsonObject["md"]!!)
    val radiusLg = num(ui["radius"]!!.jsonObject["lg"]!!)
    val focusWidthDp = num(ui["focus"]!!.jsonObject["width_dp"]!!)
    fun space(key: String): Float = num(root["space"]!!.jsonObject[key]!!)
    val motionFastMs = root["motion"]!!.jsonObject["durationMs"]!!.jsonObject["fast"]!!.jsonPrimitive.content.toInt()
    val motionBaseMs = root["motion"]!!.jsonObject["durationMs"]!!.jsonObject["base"]!!.jsonPrimitive.content.toInt()

    private fun colors(o: JsonObject) = ThemeColors(
        hex(o["ink"]!!.jsonPrimitive.content), hex(o["muted"]!!.jsonPrimitive.content), hex(o["rule"]!!.jsonPrimitive.content),
        hex(o["surface"]!!.jsonPrimitive.content), hex(o["surfaceDim"]!!.jsonPrimitive.content), hex(o["surfaceRaised"]!!.jsonPrimitive.content),
        hex(o["primary"]!!.jsonPrimitive.content), hex(o["onPrimary"]!!.jsonPrimitive.content), hex(o["danger"]!!.jsonPrimitive.content),
        hex(o["focusRing"]!!.jsonPrimitive.content),
    )
    val light = colors(theme["light"]!!.jsonObject)
    val dark = colors(theme["dark"]!!.jsonObject)

    val type: Map<String, TypeRole> = ui["type"]!!.jsonObject["sizesSp"]!!.jsonObject.mapValues {
        val o = it.value.jsonObject
        TypeRole(num(o["size"]!!), num(o["line"]!!), o["weight"]!!.jsonPrimitive.content.toInt())
    }
    fun role(name: String) = type[name] ?: type["body"]!!

    // Document (CV) tokens: never themed.
    val docInk = hex(root["color"]!!.jsonObject["ink"]!!.jsonPrimitive.content)
    val docMuted = hex(root["color"]!!.jsonObject["muted"]!!.jsonPrimitive.content)
    val docRule = hex(root["color"]!!.jsonObject["rule"]!!.jsonPrimitive.content)
    val docPaper = hex(root["doc"]!!.jsonObject["color"]!!.jsonObject["paper"]!!.jsonPrimitive.content)
    val accents: List<String> = root["color"]!!.jsonObject["accents"]!!.jsonArray.map { it.jsonPrimitive.content }
    val sizesPt: Map<String, Float> = root["font"]!!.jsonObject["sizesPt"]!!.jsonObject.mapValues { num(it.value) }
    val docLineHeight = num(root["font"]!!.jsonObject["lineHeight"]!!)
    val arabicLineHeightMul: Float = num(root["type"]!!.jsonObject["optical"]!!.jsonObject["ar"]!!.jsonObject["body"]!!.jsonObject["lineHeight"]!!)
    val marginsMm: Map<String, Float> = root["margins_mm"]!!.jsonObject.mapValues { num(it.value) }
    fun pageMm(page: String): Pair<Float, Float> {
        val p = root["page"]!!.jsonObject[page]!!.jsonObject
        return num(p["w_mm"]!!) to num(p["h_mm"]!!)
    }
    fun spacingPt(key: String): Float = num(root["spacingPt"]!!.jsonObject[key]!!)

    companion object {
        fun parse(text: String) = Tokens(Codec.json.parseToJsonElement(text).jsonObject)
    }
}
