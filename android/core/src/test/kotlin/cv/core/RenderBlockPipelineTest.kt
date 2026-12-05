package cv.core

import app.cv.pdf.PdfUnavailableException
import app.cv.pdf.TypstBackend
import app.cv.pdf.TypstPdfEngine
import java.io.File
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFailsWith
import kotlin.test.assertNotNull
import kotlin.test.assertNull
import kotlin.test.assertTrue
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive

/**
 * The render block end to end: the document JSON, the resolver, and the exact JSON the renderer is handed (the engine
 * input). This is STYLE-SURFACE-SPEC section 8, checks 11, 12 and 13, at the level the code can prove today.
 *
 * What is proved here: the block reaches the engine as one top-level key with one spelling, unchanged, with literal
 * values and the derived ones stored; the stored parameters win over the template; a document without a block still
 * renders from the template; a partial block is refused instead of filled; and the engine's completeness rule is the
 * contract's own required set, read from the schemas.
 *
 * What is NOT proved here, and cannot be in this tree yet: the rendered-page half of 12 and 13 ("the page must not
 * move"). That needs template.typ to read the block (the template fork lane, not this one) and a native render (builds
 * are stopped). Nothing in this file renders a page; the backend is a stub that captures the input.
 */
class RenderBlockPipelineTest {
    private val dir = File(System.getProperty("contractsDir") ?: "../../contracts")
    private val locales = Codec.parseLocales(File(dir, "locales.json").readText())
    private val catalogs = Catalogs(
        File(dir, "i18n").listFiles { f -> f.extension == "json" && !f.name.startsWith("ui") }!!
            .associate { it.nameWithoutExtension to Codec.parseCatalog(it.readText()) },
    )
    private val template = File("../app/src/main/assets/pdf/template.typ").readText()
    private val pageMm = mapOf("A4" to (210.0 to 297.0))

    /** Captures the engine input instead of compiling. The renderer's data string is the whole point of the test. */
    private class Capture : TypstBackend {
        var input: String? = null
        var calls = 0
        /** The footer strip asked for on the last call: 0 unless a page count of 2+ triggered the engine's second pass. */
        var foot = 0
        override fun render(template: String, data: String, level: Int, fonts: List<ByteArray>, foot: Int): Pair<ByteArray, Int> {
            calls++
            input = data
            this.foot = foot
            return ByteArray(16) to 1
        }
    }

    private fun block(look: String, margins: String = "normal", level: Int = 0, scale: Double = 1.0, accent: String = "#141414"): JsonObject =
        assertNotNull(
            RenderSnapshot.build(template, look, margins, level, false, "ltr", scale, accent, app.cv.pdf.PdfBundle.TEMPLATE_SHA_PREFIX, "A4", pageMm),
            "the block for $look",
        )

    private fun doc(look: String, render: JsonObject? = null): CvDocument {
        val base = Codec.parseDocument(File(dir, "corpus/cases/01-ar-experienced.json").readText())
        val id = base.cvs[0].id
        return base.copy(cvs = base.cvs.map { if (it.id == id) it.copy(templateId = look, render = render) else it })
    }

    private fun resolve(d: CvDocument): ResolvedCv = Resolver.resolve(d, d.cvs[0].id, locales, catalogs)

    /** The engine input, exactly as the renderer receives it (after the marks projection). */
    private fun engineInput(r: ResolvedCv): JsonObject {
        val cap = Capture()
        TypstPdfEngine(template, emptyList(), cap).renderPdf(r, PdfOptions("none", 1))
        return Json.parseToJsonElement(assertNotNull(cap.input, "the backend was handed no data")).jsonObject
    }

    /** `render.margins.end` -> the literal at that path. */
    private fun str(o: JsonObject, path: String): String {
        var cur: JsonElement = o
        for (k in path.split('.')) cur = (cur as JsonObject)[k] ?: error("no $k in $path")
        return (cur as JsonPrimitive).content
    }

    private fun leaves(e: JsonElement): List<String> = when (e) {
        is JsonPrimitive -> listOf(e.content)
        is JsonObject -> e.values.flatMap { leaves(it) }
        is JsonArray -> e.flatMap { leaves(it) }
    }

    // ---- check 11: applying a template writes concrete values, not references, and they reach the engine under one name
    @Test fun check11_theBlockReachesTheEngineUnderOneNameWithLiteralValues() {
        val b = block("clean-1")
        val d0 = doc("clean-1")
        val applied = Edit.setTemplate(d0, d0.cvs[0].id, "clean-1", b)
        assertTrue("\"render\"" in Codec.encodeDocument(applied), "the saved file carries the block")

        val input = engineInput(resolve(applied))
        assertEquals(b, input["render"], "the engine input carries the document's block, unchanged")
        assertEquals(1, input.keys.count { it.contains("render") }, "one key, one spelling: ${input.keys}")
        assertEquals(1, Regex("\"render\"").findAll(Codec.stringify(Codec.resolvedToElement(resolve(applied)))).count(), "render appears once in the engine input")

        // literal values with their units, and the only provenance is the template
        assertEquals("15mm", str(input, "render.margins.end"))
        assertEquals("10.5pt", str(input, "render.size.body"))
        assertEquals("clean-1", str(input, "render.templateId"))
        assertEquals(app.cv.pdf.PdfBundle.TEMPLATE_SHA_PREFIX, str(input, "render.templateHash"))
        assertEquals("0", str(input, "render.fitLevel"))
        val literal = Regex("^([0-9]+(\\.[0-9]+)?(pt|em|mm)|#[0-9A-Fa-f]{6}|[0-9]+(\\.[0-9]+)?|true|false|ltr|rtl|[a-z0-9-]+|[0-9a-f]{12})$")
        for (v in leaves(assertNotNull(input["render"]))) {
            assertTrue(literal.matches(v), "a stored value must be a literal, not a reference or a formula: '$v'")
        }
    }

    // ---- check 12: the stored parameters win over the template, and a document without a block falls back to it
    @Test fun check12_theStoredParametersWinOverTheTemplate() {
        // a block saved before the template was retuned: a rail of 62mm and a body of 11pt, values the current template
        // does not have. If anything re-derived them from template.typ, these assertions would fail.
        val stored = block("sidebar-1")
        val retuned = JsonObject(
            stored.toMutableMap().apply {
                put("rail", JsonObject((stored["rail"] as JsonObject).toMutableMap().apply { put("width", JsonPrimitive("62mm")) }))
                put("size", JsonObject((stored["size"] as JsonObject).toMutableMap().apply { put("body", JsonPrimitive("11pt")) }))
            },
        )
        val input = engineInput(resolve(doc("sidebar-1", retuned)))
        assertEquals("62mm", str(input, "render.rail.width"), "the stored rail width, not the template's 58mm")
        assertEquals("11pt", str(input, "render.size.body"), "the stored body, not the template's table value")
        assertEquals("sidebar-1", str(input, "render.templateId"))
    }

    @Test fun check12_aDocumentWithoutABlockStillRendersFromTheTemplate() {
        val input = engineInput(resolve(doc("clean-1")))
        assertNull(input["render"], "no block, no key: the template is the fallback, exactly as before the block existed")
        // and the low-level render path works on the same document
        val cap = Capture()
        val pdf = TypstPdfEngine(template, emptyList(), cap).render(resolve(doc("clean-1")), template)
        assertTrue(pdf.isNotEmpty())
        assertEquals(1, cap.calls)
    }

    // ---- check 13: the derived values are the stored ones
    @Test fun check13_theDerivedValuesAreTheStoredOnes() {
        val l3 = block("magazine-1", level = 3)
        val i3 = engineInput(resolve(doc("magazine-1", l3)))
        assertEquals("3", str(i3, "render.fitLevel"))
        assertEquals("24pt", str(i3, "render.size.name.ltr"), "the capped name, not the table's 32pt")
        assertEquals("23pt", str(i3, "render.size.name.rtl"))
        assertEquals("12pt", str(i3, "render.size.secgap"), "min(secgap, 12pt) at level 3")
        assertEquals("7pt", str(i3, "render.size.entrygap"))
        assertEquals("10pt", str(i3, "render.size.body"), "min(10pt, body) at level 3")
        assertEquals("12.3mm", str(i3, "render.margins.end"), "the level-2 collapse stored with the look's own floor, not re-derived")

        val l2 = engineInput(resolve(doc("clean-1", block("clean-1", level = 2))))
        assertEquals("12mm", str(l2, "render.margins.end"), "mxb = min(15, 12) at level 2, stored")
        assertEquals("2", str(l2, "render.fitLevel"))

        val scaled = block("clean-1", scale = 1.4)
        assertEquals("14.7pt", str(engineInput(resolve(doc("clean-1", scaled))), "render.size.body"), "the scaled body, not the table's 10.5pt")

        val band = block("band-1")
        val ib = engineInput(resolve(doc("band-1", band)))
        assertEquals("#F2F2F2", str(ib, "render.band.fill"))
        assertEquals("14.5mm", str(ib, "render.band.marginFloor"))
        assertEquals("0.5", str(ib, "render.band.sectionGapMul"))
    }

    // ---- the contract's refusal rule: a present block must be complete, and is refused rather than filled
    @Test fun anIncompleteBlockIsRefusedBeforeAnythingCompiles() {
        assertTrue(RenderSnapshot.problems(block("clean-1")).isEmpty(), "a built block is complete")
        for (key in RenderSnapshot.REQUIRED_TOP) {
            val partial = JsonObject(block("clean-1").toMutableMap().apply { remove(key) })
            assertTrue(key in RenderSnapshot.problems(partial), "removing $key must be a problem: ${RenderSnapshot.problems(partial)}")
        }
        val nested = JsonObject(
            block("clean-1").toMutableMap().apply {
                put("size", JsonObject((get("size") as JsonObject).toMutableMap().apply { remove("body") }))
            },
        )
        assertTrue("size.body" in RenderSnapshot.problems(nested), "a nested hole is named: ${RenderSnapshot.problems(nested)}")

        val cap = Capture()
        val engine = TypstPdfEngine(template, emptyList(), cap)
        val e = assertFailsWith<PdfUnavailableException> { engine.renderPdf(resolve(doc("clean-1", nested)), PdfOptions("none", 1)) }
        assertTrue("size.body" in (e.message ?: ""), "the refusal names what is missing: ${e.message}")
        assertEquals(0, cap.calls, "a partial block never reaches the renderer")
        assertFailsWith<PdfUnavailableException> { engine.render(resolve(doc("clean-1", nested)), template) }
    }

}
