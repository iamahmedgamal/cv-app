package cv.core

import java.io.File
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue
import kotlinx.serialization.json.jsonPrimitive

/** Contract v1.0.48: a look with a signature colour sets the default accent; looks without one use ink (#141414). */
class TemplateAccentTest {
    private val dir = File(System.getProperty("contractsDir") ?: "../../contracts")
    private val tokensJson = File(dir, "tokens.json").readText()
    private val colours = TemplateColours.parse(tokensJson)
    private val coloursB = TemplateColours.parseB(tokensJson)
    private val locales = Codec.parseLocales(File(dir, "locales.json").readText())
    private val catalogs = Catalogs(
        File(dir, "i18n").listFiles { f -> f.extension == "json" && !f.name.startsWith("ui") }!!.associate { it.nameWithoutExtension to Codec.parseCatalog(it.readText()) },
    )

    private fun accentFor(templateId: String, variant: String = "b"): String {
        val doc = Codec.parseDocument(File(dir, "corpus/cases/05-ar-minimal.json").readText())
        val cv = doc.cvs[0].copy(templateId = templateId, style = kotlinx.serialization.json.buildJsonObject {
            put("variant", kotlinx.serialization.json.JsonPrimitive(variant))
        })
        val d = doc.copy(cvs = listOf(cv) + doc.cvs.drop(1))
        return Resolver.resolve(d, cv.id, locales, catalogs, templateColours = colours, templateColoursB = coloursB).style["accent"]!!.jsonPrimitive.content
    }

    @Test fun templateColourIsTheDefaultAccent() {
        // Variant b starts on the look's second colour when it has one (clean-1: #1F3A5F), else the first, else ink;
        // variant a starts on the first. This is the web resolver's rule and the phone now follows it, so the same CV
        // is not blue on the site and black in the app (Muse 2026-12-28).
        assertTrue(colours.isNotEmpty(), "registry lost its coloured looks")
        for (id in (colours.keys + coloursB.keys)) {
            assertEquals(coloursB[id] ?: colours[id] ?: "#141414", accentFor(id, "b"), "variant b accent for $id")
            assertEquals(colours[id] ?: "#141414", accentFor(id, "a"), "variant a accent for $id")
        }
        assertEquals("#1F3A5F", accentFor("clean-1", "b"), "clean-1 starts on its second colour")
        assertEquals("#141414", accentFor("clean-1", "a"), "clean-1 has no first colour, so variant a is ink")
        assertEquals("#141414", accentFor("no-such-look"), "an unknown id falls back to ink")
    }
}
