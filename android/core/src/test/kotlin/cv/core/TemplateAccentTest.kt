package cv.core

import java.io.File
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue
import kotlinx.serialization.json.jsonPrimitive

/** Contract v1.0.48: a look with a signature colour sets the default accent; looks without one use ink (#141414). */
class TemplateAccentTest {
    private val dir = File(System.getProperty("contractsDir") ?: "../../contracts")
    private val colours = TemplateColours.parse(File(dir, "tokens.json").readText())
    private val locales = Codec.parseLocales(File(dir, "locales.json").readText())
    private val catalogs = Catalogs(
        File(dir, "i18n").listFiles { f -> f.extension == "json" && !f.name.startsWith("ui") }!!.associate { it.nameWithoutExtension to Codec.parseCatalog(it.readText()) },
    )

    private fun accentFor(templateId: String): String {
        val doc = Codec.parseDocument(File(dir, "corpus/cases/05-ar-minimal.json").readText())
        val cv = doc.cvs[0].copy(templateId = templateId)
        val d = doc.copy(cvs = listOf(cv) + doc.cvs.drop(1))
        return Resolver.resolve(d, cv.id, locales, catalogs, templateColours = colours).style["accent"]!!.jsonPrimitive.content
    }

    @Test fun templateColourIsTheDefaultAccent() {
        val coloured = colours.filterValues { it.isNotBlank() }
        assertTrue(coloured.size >= 10, "registry lost its coloured looks: ${coloured.size}")
        for ((id, c) in coloured) assertEquals(c, accentFor(id), "default accent for $id")
        assertEquals("#141414", accentFor("clean-1"), "an ink look defaults to ink")
        assertEquals("#141414", accentFor("no-such-look"), "an unknown id falls back to ink")
    }
}
