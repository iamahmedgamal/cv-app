package cv.app

import cv.core.Codec
import cv.core.CvDocument
import cv.core.Edit
import cv.core.Resolver
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.annotation.Config
import java.io.File

/**
 * What the "N notes about missing text" counter actually counts: import each lane-a PDF through the real app path, apply
 * it the way the import screen does, resolve, and break the resolver warnings down by code and by path.
 * Host JVM only (Robolectric). Not a device run.
 */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [33])
class WarningBreakdownTest {
    private val fixtures = File(System.getProperty("importFixturesDir") ?: error("pass -PimportFixturesDir"))

    @Test fun warningsByCodeForEveryImportedFixture() {
        val app = RuntimeEnvironment.getApplication()
        val vm = AppViewModel(app)
        val base = Codec.parseDocument(File(System.getProperty("contractsDir") ?: "../../contracts", "corpus/cases/01-ar-experienced.json").readText())
        val empty = base.copy(cvs = emptyList())
        for (pdf in fixtures.listFiles().filter { it.name.endsWith(".pdf") }.sortedBy { it.name }) {
            val imported = try { importPdfBytes(app, pdf.readBytes()) } catch (e: Throwable) { println("${pdf.name}\tSKIP ${e.message}"); continue }
            val p = imported.profile
            val l = if (vm.strings.locales.any { it.code == imported.locale }) imported.locale else "en"
            val name = p.personal.fullName.let { m -> m[l] ?: m.values.firstOrNull() }.orEmpty().ifBlank { "cv" }
            val (d, id) = Edit.addCv(empty.copy(profile = p), name, l)
            val r = Resolver.resolve(d, id, vm.strings.locales, vm.strings.catalogs, templateColours = vm.tokens.templateColours)
            val by = r.warnings.groupingBy { it.code }.eachCount()
            println("WARN ${pdf.name}\tlocale=${imported.locale}->${l}\ttotal=${r.warnings.size}\t$by")
            for (w in r.warnings.filter { it.code == "missing_text" }.take(8)) println("    missing_text ${w.path}")
        }
    }

    /** What a CV looks like after the language chip is switched to a language the text was not imported in. */
    @Test fun warningsAfterSwitchingAnImportedCvToArabic() {
        val app = RuntimeEnvironment.getApplication()
        val vm = AppViewModel(app)
        val base = Codec.parseDocument(File(System.getProperty("contractsDir") ?: "../../contracts", "corpus/cases/01-ar-experienced.json").readText())
        val imported = importPdfBytes(app, File(fixtures, "02-en-experienced.pdf").readBytes())
        val (d0, id0) = Edit.addCv(base.copy(cvs = emptyList(), profile = imported.profile), "cv", "en")
        val d = d0.copy(cvs = d0.cvs.map { it.copy(locale = "ar") })
        val r = Resolver.resolve(d, id0, vm.strings.locales, vm.strings.catalogs, templateColours = vm.tokens.templateColours)
        println("SWITCH en-import -> ar: total=${r.warnings.size} ${r.warnings.groupingBy { it.code }.eachCount()}")
        for (w in r.warnings.take(6)) println("    ${w.code} ${w.path}")
    }
}
