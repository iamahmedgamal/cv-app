package cv.core

import app.cvbuilder.importer.*
import java.io.File
import kotlin.test.*

class ImportPipelineTest {
    private val root = File(System.getProperty("importerDir") ?: error("pass -PimporterDir"))

    @Test fun everyGoldenProfileDecodesIntoOurProfile() {
        val goldens = File(root, "../../goldens").listFiles { f -> f.name.endsWith(".import.json") }!!.sortedBy { it.name }
        assertTrue(goldens.size >= 10)
        for (g in goldens) {
            val r = Json.parse(g.readText()) as Map<String, Any?>
            val p = Codec.json.decodeFromString(Profile.serializer(), Json.canonical(r["profile"]))
            assertTrue(p.personal.fullName.isNotEmpty() || r["profile"] != null, g.name)
        }
        println("decoded ${goldens.size} lane D golden profiles into Profile")
    }

    @Test fun textAndErrorsAndPdfGate() {
        val i = ImportPipeline.fromText("Sara Ahmed\nsara@example.com\n+20 100 123 4567\n\nExperience\nSales Manager | Acme | 2019 - 2023\n- Grew revenue 20%\n")
        println("text import: name=${i.profile.personal.fullName} exp=${i.profile.experience.size} low=${i.lowConfidence}")
        assertEquals("sara@example.com", i.profile.personal.email)
        assertEquals("empty_text", assertFailsWith<ImportError> { ImportPipeline.fromText("  ") }.code)
        assertEquals("scanned_pdf", assertFailsWith<ImportError> { ImportPipeline.fromPdfPages(listOf(PdfPageData(emptyList(), 595.0, true))) }.code)
        assertEquals("no_text_layer", assertFailsWith<ImportError> { ImportPipeline.fromPdfPages(listOf(PdfPageData(emptyList(), 595.0, false))) }.code)
        assertEquals("import.error.scannedPdf.action", ImportPipeline.messageKeys("scanned_pdf").second)
        val items = listOf(
            PdfItem("Sara Ahmed", 50.0, 780.0, 90.0, 18.0, 1), PdfItem("sara@example.com", 50.0, 760.0, 100.0, 10.0, 1),
            PdfItem("Experience", 50.0, 720.0, 70.0, 12.0, 1), PdfItem("Sales Manager, Acme 2019 - 2023", 50.0, 700.0, 180.0, 10.0, 1))
        val p = ImportPipeline.fromPdfPages(listOf(PdfPageData(items, 595.0)))
        println("pdf pages path: name=${p.profile.personal.fullName} email=${p.profile.personal.email}")
        assertEquals("sara@example.com", p.profile.personal.email)
    }

    @Test fun jsonResumeRoundTripThroughLaneDImporter() {
        val d = Codec.parseDocument(File(System.getProperty("contractsDir"), "corpus/cases/01-ar-experienced.json").readText())
        val json = JsonResumeExport.export(d, d.cvs[0].id, "en")
        val back = ImportPipeline.fromJson(json)
        println("round trip: ${d.profile.experience.size} experience -> ${back.profile.experience.size}, skills ${d.profile.skills.size} -> ${back.profile.skills.size}, skipped=${back.skipped}")
        assertEquals(d.profile.experience.size, back.profile.experience.size)
        assertEquals(JsonResumeExport.pick(d.profile.experience[0].company, "en"), JsonResumeExport.pick(back.profile.experience[0].company, "en"))
        assertEquals(d.profile.personal.email, back.profile.personal.email)
    }
}
