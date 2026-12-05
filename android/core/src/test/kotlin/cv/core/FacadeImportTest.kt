package cv.core

import app.cvbuilder.importer.CvImporter
import app.cvbuilder.importer.ImportError
import app.cvbuilder.importer.LineIn
import app.cvbuilder.importer.PdfExtractIn
import app.cvbuilder.importer.PdfExtractor
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFailsWith
import kotlin.test.assertTrue

/** Lane D v0.5.1 facade (`CvImporter`): the app's ImportPipeline goes through it, and the PDF hook is swappable. */
class FacadeImportTest {
    private val text = "Sara Ahmed\nsara@example.com\n\nExperience\nSales Manager | Acme | 2019 - 2023\n- Grew revenue 20%\n"

    @Test fun textGoesThroughTheFacade() {
        val r = ImportPipeline.fromText(text)
        assertEquals("text", r.source)
        assertEquals("Sara Ahmed", r.profile.personal.fullName.values.firstOrNull())
        assertEquals("sara@example.com", r.profile.personal.email)
        assertTrue(r.fieldCount > 0, "the facade reported no fields")
        @Suppress("UNCHECKED_CAST") val facade = CvImporter.importText(text) as Map<String, Any?>
        assertEquals("text", facade["source"])
        @Suppress("UNCHECKED_CAST") val prof = facade["profile"] as Map<String, Any?>
        assertTrue(prof.isNotEmpty(), "facade profile is empty")
    }

    @Test fun thePdfHookIsSwappable() {
        val stub = PdfExtractor { PdfExtractIn(listOf(LineIn("Sara Ahmed", false), LineIn("sara@example.com", false)), pages = 2, columns = 1, reversedRepaired = false) }
        @Suppress("UNCHECKED_CAST") val r = CvImporter.importPdf(ByteArray(0), stub) as Map<String, Any?>
        assertEquals("pdf", r["source"])
        @Suppress("UNCHECKED_CAST") val summary = r["summary"] as Map<String, Any?>
        assertEquals(2.0, summary["pages"])
        assertEquals(1.0, summary["columns"])
        val viaPipeline = ImportPipeline.fromPdf(ByteArray(0), stub)
        assertEquals("pdf", viaPipeline.source)
        assertEquals("Sara Ahmed", viaPipeline.profile.personal.fullName.values.firstOrNull())
        assertEquals("sara@example.com", viaPipeline.profile.personal.email)
    }

    @Test fun skillGroupLabelsAreNotSectionsAndNotSkills() {
        // lane D v0.5.2 + template-spec 1.0.49: "Label:" inside skills is a group label, never a heading and never a skill
        val r = ImportPipeline.fromText("Sara Ahmed\n\nSkills\nTools: Figma, Sketch\nCommunication\n")
        val names = r.profile.skills.map { it.name.values.firstOrNull() ?: "" }
        assertTrue(names.any { it.contains("Figma") }, "Figma missing from $names")
        assertTrue(names.none { it.trim() == "Tools" }, "the label line became a skill: $names")
        val figma = r.profile.skills.first { (it.name.values.firstOrNull() ?: "").contains("Figma") }
        assertEquals("Tools", figma.group?.values?.firstOrNull(), "group label not carried onto the keyword")
    }

    @Test fun extractorErrorsReachTheCaller() {
        val encrypted = PdfExtractor { throw ImportError("pdf_encrypted", "encrypted") }
        assertEquals("pdf_encrypted", assertFailsWith<ImportError> { CvImporter.importPdf(ByteArray(0), encrypted) }.code)
        assertEquals("no_text_layer", assertFailsWith<ImportError> { ImportPipeline.extractIn(listOf(PdfPageData(emptyList(), 595.0))) }.code)
    }
}
