package cv.app

import cv.core.ImportPipeline
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.annotation.Config
import java.io.File
import kotlin.test.assertEquals
import kotlin.test.assertTrue

/**
 * PDF import on the host JVM: the real app path (PdfBox-Android extraction -> lane D's hook -> facade) run against a real
 * corpus PDF, with a Robolectric Android Context. Proves the extraction and the resolved profile on the host x86_64 JVM.
 * It does NOT prove PdfBox-Android on a phone (no device run).
 */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [33])
class PdfImportHostTest {
    private val fixtures = File(System.getProperty("importFixturesDir") ?: error("pass -PimportFixturesDir=<lane-a fixtures dir>"))

    @Test fun pdfImportResolvesTheEnglishModel() {
        val pdf = File(fixtures, "02-en-experienced.pdf")
        val imported = importPdfBytes(RuntimeEnvironment.getApplication(), pdf.readBytes())
        val p = imported.profile
        val name = p.personal.fullName.values.firstOrNull().orEmpty()
        println("import 02-en: source=${imported.source} locale=${imported.locale} name='$name' exp=${p.experience.size} edu=${p.education.size} skills=${p.skills.size} low=${imported.lowConfidence.size}")
        assertEquals("en", imported.locale)
        assertEquals("Ahmed Gamal", name)
        // against the fixture's own expected resolved model (corpus/expected/02-en-experienced.resolved.json)
        assertEquals(2, p.experience.size, "experience entries")
        assertEquals(1, p.education.size, "education entries")
        assertEquals(3, p.skills.size, "skill entries")
        assertTrue(p.personal.email.orEmpty().contains("test.user@example.com"), "email '${p.personal.email}'")
        assertTrue(p.personal.phone.orEmpty().contains("100 123 4567"), "phone '${p.personal.phone}'")
    }

    @Test fun pdfImportResolvesTheArabicModel() {
        val pdf = File(fixtures, "01-ar-experienced.pdf")
        val imported = importPdfBytes(RuntimeEnvironment.getApplication(), pdf.readBytes())
        val p = imported.profile
        val name = p.personal.fullName.values.firstOrNull().orEmpty()
        println("import 01-ar: source=${imported.source} locale=${imported.locale} name='$name' exp=${p.experience.size} edu=${p.education.size}")
        assertEquals("ar", imported.locale)
        assertTrue(name.contains("أحمد") || name.contains("احمد"), "arabic name in '$name'")
        assertTrue(p.experience.isNotEmpty(), "experience entries")
    }
}
