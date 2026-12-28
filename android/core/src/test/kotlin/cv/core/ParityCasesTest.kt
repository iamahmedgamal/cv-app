package cv.core

import java.io.File
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.jsonObject

/** Lane H parity cases T01..T04 (contracts/parity-cases). Also writes build/parity-out/<case>.resolved.json for lane H's parity.mjs. */
class ParityCasesTest {
    private val dir = File(System.getProperty("contractsDir") ?: "../../contracts")
    private val locales = Codec.parseLocales(File(dir, "locales.json").readText())
    private val catalogs = Catalogs(File(dir, "i18n").listFiles { f -> f.extension == "json" && !f.name.startsWith("ui") }!!.associate { it.nameWithoutExtension to Codec.parseCatalog(it.readText()) })
    private val tokensJson = File(dir, "tokens.json").readText()
    private val colours = TemplateColours.parse(tokensJson)
    private val coloursB = TemplateColours.parseB(tokensJson)

    @Test fun parityCasesMatchReference() {
        val cases = File(dir, "parity-cases/cases").listFiles { f -> f.extension == "json" }!!.sortedBy { it.name }
        assertTrue(cases.size >= 4)
        val out = File("build/parity-out").apply { mkdirs() }
        for (c in cases) {
            val name = c.nameWithoutExtension
            val el0 = Json.parseToJsonElement(c.readText()); val docEl = el0.jsonObject["doc"] ?: el0
            val doc = Codec.json.decodeFromJsonElement(CvDocument.serializer(), docEl)
            val r = Resolver.resolve(doc, doc.cvs[0].id, locales, catalogs, templateColours = colours, templateColoursB = coloursB)
            val golden = File(dir, "parity-cases/expected/$name.resolved.json").readText()
            val actual = Codec.resolvedToElement(r)
            assertEquals(Json.parseToJsonElement(golden), actual, "parity $name")
            File(out, "$name.resolved.json").writeText(Codec.stringify(actual, 1))
            println("OK parity $name")
        }
    }

    /** Writes Kotlin resolver output for corpus + lane H cases (only when -PlabDir=<lane H folder> is given); lane H's parity.mjs compares it. */
    @Test fun writeParityOutputForLaneH() {
        val lab = System.getProperty("labDir") ?: return
        val out = File("build/parity-out").apply { mkdirs() }
        val sets = listOf(File(dir, "corpus/cases"), File(lab, "cases"))
        var n = 0
        for (set in sets) for (c in set.listFiles { f -> f.extension == "json" }!!.sortedBy { it.name }) {
            val el = Json.parseToJsonElement(c.readText())
            val docEl = if (el.jsonObject.containsKey("doc")) el.jsonObject["doc"]!! else el
            val doc = Codec.json.decodeFromJsonElement(CvDocument.serializer(), docEl)
            val r = Resolver.resolve(doc, "cv1", locales, catalogs)
            File(out, c.nameWithoutExtension + ".resolved.json").writeText(Codec.stringify(Codec.resolvedToElement(r), 1))
            n++
        }
        println("wrote $n kotlin resolved outputs")
    }
}
