package cv.core

import java.io.File
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue
import kotlinx.serialization.json.Json

class CorpusTest {
    private val dir = File(System.getProperty("contractsDir") ?: "../../contracts")
    private val locales = Codec.parseLocales(File(dir, "locales.json").readText())
    private val catalogs = Catalogs(
        File(dir, "i18n").listFiles { f -> f.extension == "json" && !f.name.startsWith("ui") }!!.associate { it.nameWithoutExtension to Codec.parseCatalog(it.readText()) },
    )
    private val cases = File(dir, "corpus/cases").listFiles { f -> f.extension == "json" }!!.sortedBy { it.name }
    private val tokensJson = File(dir, "tokens.json").readText()
    private val colours = TemplateColours.parse(tokensJson)
    private val coloursB = TemplateColours.parseB(tokensJson)

    @Test fun everyCaseHasAGolden() {
        // no hard-coded case count: the contract grows cases (v1.0.46 added the two skill-group cases)
        assertTrue(cases.size >= 9, "corpus shrank: ${cases.size} cases")
        for (c in cases) assertTrue(File(dir, "corpus/expected/${c.nameWithoutExtension}.resolved.json").exists(), "no golden for ${c.name}")
    }

    @Test fun resolvedEqualsGoldens() {
        for (c in cases) {
            val name = c.nameWithoutExtension
            val doc = Codec.parseDocument(c.readText())
            val resolved = Resolver.resolve(doc, doc.cvs[0].id, locales, catalogs, templateColours = colours, templateColoursB = coloursB)
            val goldenText = File(dir, "corpus/expected/$name.resolved.json").readText()
            val expected = Json.parseToJsonElement(goldenText)
            val actual = Codec.resolvedToElement(resolved)
            assertEquals(expected, actual, "deep-equal mismatch for $name")
            // Byte-identical: our JSON.stringify(..., null, 1) clone of the Kotlin output equals the golden file text.
            assertEquals(goldenText, Codec.stringify(actual, 1), "byte mismatch for $name")
            println("OK resolved $name  warnings=${resolved.warnings.size}")
        }
    }

    @Test fun extractedLinesEqualGoldens() {
        for (c in cases) {
            val name = c.nameWithoutExtension
            val doc = Codec.parseDocument(c.readText())
            val lines = Resolver.expectedLines(Resolver.resolve(doc, doc.cvs[0].id, locales, catalogs, templateColours = colours, templateColoursB = coloursB))
            val g = Json.parseToJsonElement(File(dir, "corpus/expected/$name.lines.json").readText())
            val expected = (g as kotlinx.serialization.json.JsonObject)["lines"]!!.let { (it as kotlinx.serialization.json.JsonArray).map { e -> (e as kotlinx.serialization.json.JsonPrimitive).content } }
            assertEquals(expected, lines, "lines mismatch for $name")
        }
    }

    @Test fun inputsRoundTripThroughModels() {
        for (c in cases) {
            val doc = Codec.parseDocument(c.readText())
            assertEquals(doc, Codec.parseDocument(Codec.encodeDocument(doc)), "round trip ${c.name}")
        }
    }

    @Test fun hiddenFieldsNeverAppear() {
        // Toggle every sensitive personal field off on the service-worker case and check no value leaks.
        val c = cases.first { it.name.startsWith("04") }
        val doc = Codec.parseDocument(c.readText())
        val off = doc.copy(cvs = doc.cvs.map { cv ->
            cv.copy(fields = cv.fields + listOf("photo", "birthDate", "nationality", "maritalStatus", "militaryStatus", "drivingLicense").associate { "personal.$it" to FieldView(visible = false) })
        })
        val r = Resolver.resolve(off, "cv1", locales, catalogs)
        val all = Codec.stringify(Codec.resolvedToElement(r))
        assertTrue(!all.contains("blob:photo-1") && !all.contains("مصري") && !all.contains("رخصة") && !all.contains("1996"), "sensitive value leaked")
        assertTrue(r.sections.none { it.kind == "personal" })
    }
}
