package cv.core

import java.io.File
import kotlin.test.*

/** Every look the bundled template declares must resolve for a real CV, with the 1.0.55 accent default. */
class LooksResolveTest {
    private val dir = File(System.getProperty("contractsDir") ?: "../../contracts")
    private val locales = Codec.parseLocales(File(dir, "locales.json").readText())
    private val catalogs = Catalogs(
        File(dir, "i18n").listFiles { f -> f.extension == "json" && !f.name.startsWith("ui") }!!.associate { it.nameWithoutExtension to Codec.parseCatalog(it.readText()) },
    )
    private val tokensJson = File(dir, "tokens.json").readText()
    private val colours = TemplateColours.parse(tokensJson)
    private val coloursB = TemplateColours.parseB(tokensJson)
    private val looks = Looks.declared(File("../app/src/main/assets/pdf/template.typ").readText())

    private fun resolveIn(caseFile: String, look: String): ResolvedCv {
        val doc = Codec.parseDocument(File(dir, "corpus/cases/$caseFile").readText())
        val patched = doc.copy(cvs = doc.cvs.map { it.copy(templateId = look) })
        return Resolver.resolve(patched, doc.cvs[0].id, locales, catalogs, templateColours = colours, templateColoursB = coloursB)
    }

    @Test fun everyDeclaredLookResolvesArabicAndEnglish() {
        assertTrue(looks.size >= 10, "template grew backwards: $looks")
        for (look in looks) for (caseFile in listOf("01-ar-experienced.json", "02-en-experienced.json")) {
            val r = resolveIn(caseFile, look)
            assertEquals(look, r.templateId)
            assertTrue(Resolver.expectedLines(r).size > 3, "$look resolved almost nothing on $caseFile")
            // 1.0.55: no user accent pick -> the look's own signature colour, ink looks get #141414.
            val want = coloursB[look] ?: colours[look] ?: "#141414"
            val got = (r.style["accent"] as kotlinx.serialization.json.JsonPrimitive).content
            assertEquals(want, got, "accent default wrong for $look")
        }
        println("OK ${looks.size} looks x 2 cases resolved, accent defaults match tokens")
    }
}
