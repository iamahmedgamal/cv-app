package cv.core

import java.io.File
import kotlin.test.*

/** Lane D Kotlin importer v0.5.0 parity against its TS goldens (same data and runner as lane D's build.sh). */
class ImporterTest {
    private val root = File(System.getProperty("importerDir") ?: error("pass -PimporterDir=<lane D kotlin/tests>"))
    private fun gate(name: String) {
        val (p, f, msg) = runImporterParity(File(root, name))
        println("importer parity $name: $p/${p + f}")
        assertEquals(0, f, msg); assertTrue(p > 0)
    }
    @Test fun parseAndExport() = gate("data")
    @Test fun layout() = gate("layout-data")
    @Test fun docx() = gate("docx-data")
    @Test fun linkedinCsv() = gate("csv-data")
}
