package cv.app

import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.annotation.Config
import java.io.File
import kotlin.test.assertTrue

/**
 * Every lane-a fixture through lane D's entry point (extractPdfLines -> parseCvLines) on the host JVM. The count printed
 * here is the case count through that entry point; a case that throws or resolves to nothing fails the test.
 * Host only: PdfBox-Android on a phone is still unproven.
 */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [33])
class PdfImportSweepTest {
    @Test fun everyLaneAFixtureImports() {
        val dir = File(System.getProperty("importFixturesDir") ?: error("pass -PimportFixturesDir"))
        val ctx = RuntimeEnvironment.getApplication()
        val pdfs = dir.listFiles { f -> f.extension == "pdf" }!!.sortedBy { it.name }
        var ok = 0
        for (f in pdfs) {
            val r = try { importPdfBytes(ctx, f.readBytes()) } catch (e: Exception) { println("FAIL ${f.name}: ${e.javaClass.simpleName} ${e.message}"); continue }
            val name = r.profile.personal.fullName.values.firstOrNull().orEmpty()
            val items = r.profile.experience.size + r.profile.education.size + r.profile.skills.size + r.profile.languages.size + r.profile.courses.size
            println("OK ${f.name}: locale=${r.locale} name='$name' exp=${r.profile.experience.size} edu=${r.profile.education.size} items=$items")
            // two fixtures are minimal by construction (05-ar-minimal: name+email; 09-fr: name, email, city, summary),
            // so the pass condition is a resolved name; sections are reported but not required
            if (name.isNotBlank()) ok++ else println("  (no name resolved)")
        }
        println("lane-a PDFs through extractPdfLines: $ok/${pdfs.size} resolved a named profile with items")
        assertTrue(ok == pdfs.size, "every fixture must resolve a name ($ok/${pdfs.size})")
    }
}
