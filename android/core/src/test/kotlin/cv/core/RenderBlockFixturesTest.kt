package cv.core

import kotlinx.serialization.ExperimentalSerializationApi
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.jsonObject
import java.io.File
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNotNull
import kotlin.test.fail

/**
 * The committed block fixtures in engine-pdf/web/blocks against the real generator.
 *
 * The fixtures were written by `engine-pdf/web/blocks/gen.py`, a transcription of [RenderSnapshot.build], on a machine
 * with no JVM: the template fork lane needs them to measure the template's block branches, and nothing else could produce
 * them there. This test is the check that the transcription was faithful - it rebuilds every fixture with the shipped
 * function and fails on the first path that differs, so "the blocks match what the app would write" stops being an
 * assumption the moment Gradle runs.
 *
 * A failure here means one of two things and the diff says which: the transcription drifted (fix gen.py and regenerate),
 * or [RenderSnapshot] changed and the fixtures are stale (regenerate and review the diff - it is a change in what every
 * saved document renders with).
 */
@OptIn(ExperimentalSerializationApi::class)
class RenderBlockFixturesTest {
    /** android/core is the working directory for the core tests, so the repository root is two levels up. */
    private val repo = File("../..")
    private val blocks = File(repo, "engine-pdf/web/blocks")
    private val template = File("../app/src/main/assets/pdf/template.typ").readText()
    private val tokens = File("../app/src/main/assets/contract/tokens.json")
    private val pageMm = mapOf("A4" to (210.0 to 297.0), "Letter" to (215.9 to 279.4))
    private val pretty = Json { prettyPrint = true; prettyPrintIndent = "  " }

    /** The look ids the fixtures cover: every look the template's own table has, in its order. */
    private val looks: List<String>
        get() = assertNotNull(RenderSnapshot.parse(template), "template.typ must parse").looks.keys.toList()

    /** The looks with a signature colour in contracts/tokens.json, and the colour. */
    private val colours: Map<String, String>
        get() {
            val root = Json.parseToJsonElement(tokens.readText()).jsonObject
            val items = root["templates"]?.jsonObject?.get("items")?.jsonObject ?: JsonObject(emptyMap())
            return items.mapNotNull { (id, v) ->
                (v.jsonObject["colour"] as? JsonPrimitive)?.contentOrNull?.takeIf { it.isNotBlank() }?.let { id to it }
            }.toMap()
        }

    private fun build(look: String, level: Int, dir: String = "ltr", scale: Double = 1.0, accent: String = "#141414",
                      page: String = "A4") =
        assertNotNull(
            RenderSnapshot.build(template, look, "normal", level, false, dir, scale, accent,
                app.cv.pdf.PdfBundle.TEMPLATE_SHA_PREFIX, page, pageMm),
            "RenderSnapshot.build returned null for $look at level $level: the template no longer parses into the table",
        )

    private fun check(path: String, block: JsonObject) {
        val f = File(blocks, path)
        if (!f.exists()) fail("fixture missing: engine-pdf/web/blocks/$path (regenerate with gen.py)")
        assertEquals(
            f.readText().trimEnd(),
            pretty.encodeToString(JsonObject.serializer(), block).trimEnd(),
            "fixture differs: engine-pdf/web/blocks/$path",
        )
    }

    /** 20 looks x levels 0-3, from case 02-en-experienced: A4, LTR, normal margins, scale 1.0, accent #141414. */
    @Test fun theBaseSetMatches() {
        for (look in looks) for (level in 0..3) check("$look.L$level.json", build(look, level))
    }

    /** The same blocks at each look's own signature colour. */
    @Test fun theSignatureColourSetMatches() {
        for ((look, colour) in colours) for (level in 0..3) check("tokens/$look.L$level.json", build(look, level, accent = colour))
    }

    /** Case 06-ar-multi-page: RTL, and band-1 at level 0 with fontSizeScale 1.4. */
    @Test fun theStressSetMatches() {
        check("stress/sidebar-1.L0.json", build("sidebar-1", 0, dir = "rtl"))
        check("stress/sidebar-1.L3.json", build("sidebar-1", 3, dir = "rtl"))
        check("stress/band-1.L0.s1.4.json", build("band-1", 0, dir = "rtl", scale = 1.4))
        check("stress/band-1.L3.json", build("band-1", 3, dir = "rtl"))
        check("stress/creative-1.L0.json", build("creative-1", 0, dir = "rtl"))
        check("stress/creative-1.L3.json", build("creative-1", 3, dir = "rtl"))
    }

    /** The page-size axis: Letter, at levels 0 and 3. Every value except the page differs from the base set. */
    @Test fun theLetterSetMatches() {
        for (look in looks) for (level in intArrayOf(0, 3)) check("letter/$look.L$level.json", build(look, level, page = "Letter"))
    }

    /** The direction axis: RTL, at levels 0 and 3. Only inputs.dir differs from the base set. */
    @Test fun theRtlSetMatches() {
        for (look in looks) for (level in intArrayOf(0, 3)) check("rtl/$look.L$level.json", build(look, level, dir = "rtl"))
    }

    /** The set is only evidence if it is complete: 80 + 40 + 6 + 40 + 40, and nothing the template has is missing. */
    @Test fun everyLookAndLevelIsCovered() {
        assertEquals(20, looks.size, "the template's look table")
        assertEquals(80, blocks.listFiles()!!.count { it.isFile && it.name.endsWith(".json") && it.name != "MANIFEST.json" })
        assertEquals(40, File(blocks, "tokens").listFiles()!!.count { it.isFile })
        assertEquals(6, File(blocks, "stress").listFiles()!!.count { it.isFile })
        assertEquals(40, File(blocks, "letter").listFiles()!!.count { it.isFile }, "20 looks x levels 0 and 3")
        assertEquals(40, File(blocks, "rtl").listFiles()!!.count { it.isFile }, "20 looks x levels 0 and 3")
        for (look in looks) for (level in 0..3) {
            if (!File(blocks, "$look.L$level.json").exists()) fail("no fixture for $look at level $level")
        }
    }
}
