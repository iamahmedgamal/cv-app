package cv.core

import java.io.File
import kotlin.test.*

class LooksTest {
    /** The bundled template the app ships; the picker enumerates exactly what it declares. */
    private val bundled = File("../app/src/main/assets/pdf/template.typ")

    @Test fun bundledTemplateDeclaresAllShippedLooks() {
        assertTrue(bundled.exists(), "bundled template missing at ${bundled.absolutePath}")
        // Template (contracts 1.0.59): 20 looks, declaration order; institutional-1 was in the registry but had no look.
        assertEquals(
            listOf("clean-1", "classic-1", "compact-1", "minimal-1", "executive-1", "boldheaders-1", "magazine-1", "cards-1", "marker-1", "organised-1", "creative-1", "twotone-1", "band-1", "bandcolour-1", "sidebar-1", "sidebarcolour-1", "timeline-1", "tabular-1", "framed-1", "institutional-1"),
            Looks.declared(bundled.readText()),
        )
    }

    @Test fun declarationOrderIsKeptAndGrows() {
        val src = """
            #let data = json(bytes(sys.inputs.at("data")))
            #let P = (
              "clean-1": (name: (24pt, 23pt), body: 10.5pt, margin: 15),
              "band-1": (name: (23pt, 22pt), body: 10.5pt, margin: 15),
              "bandcolour-1": (name: (23pt, 22pt), body: 10.5pt, margin: 15),
              "twotone-1": (name: (22pt, 21pt), body: 10pt, margin: 14),
              "creative-1": (name: (25pt, 24pt), body: 10.5pt, margin: 15),
              "organised-1": (name: (22pt, 21pt), body: 10pt, margin: 14),
              "sidebar-1": (name: (21pt, 20pt), body: 10pt, margin: 14),
              "sidebarcolour-1": (name: (21pt, 20pt), body: 10pt, margin: 14),
              "classic-1": (name: (26pt, 24pt), body: 10.5pt, margin: 18),
              "compact-1": (name: (20pt, 20pt), body: 10pt, margin: 14),
            ).at(data.templateId, default: none)
        """.trimIndent()
        assertEquals(
            listOf("clean-1", "band-1", "bandcolour-1", "twotone-1", "creative-1", "organised-1", "sidebar-1", "sidebarcolour-1", "classic-1", "compact-1"),
            Looks.declared(src),
        )
    }

    @Test fun familiesFollowDeclarationOrder() {
        val tokens = File(System.getProperty("contractsDir") + "/tokens.json").readText()
        val fams = Looks.families(bundled.readText(), tokens)
        assertEquals(listOf("single", "centred", "organised", "panel", "band", "sidebar", "timeline"), fams.map { it.first })
        assertEquals(20, fams.sumOf { it.second.size })
        assertEquals(listOf("sidebar-1", "sidebarcolour-1"), fams.first { it.first == "sidebar" }.second)
        assertEquals(listOf("timeline-1", "tabular-1"), fams.first { it.first == "timeline" }.second)
    }

    @Test fun noPDictionaryMeansNoLooks() {
        assertEquals(emptyList(), Looks.declared("#let data = json(bytes(sys.inputs.at(\"data\")))"))
    }
}
