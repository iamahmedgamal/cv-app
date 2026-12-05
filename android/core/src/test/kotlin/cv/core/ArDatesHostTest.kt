package cv.core

import app.cv.pdf.*
import java.io.File
import kotlin.test.*
import kotlinx.serialization.json.*

/**
 * Arabic dates seen in a rendered PDF: the ar case is rendered through the native lane's host binary (same Rust crate as
 * the Android .so, no JNI), the text layer is extracted with pdftotext, and every date line of the resolved model must be
 * present on one extracted line. Host check only - nothing here ran on a phone.
 */
class ArDatesHostTest {
    private val bin = System.getProperty("cvrenderBin")
    private val dir = File(System.getProperty("contractsDir")!!)
    private val assets = File("../app/src/main/assets/pdf")
    private val out = File("build/pdf-out").apply { mkdirs() }
    private val bidi = Regex("[\\u200e\\u200f\\u202a-\\u202e\\u2066-\\u2069\\u200c\\u200d\\u061c]")

    private fun render(data: File, name: String): File {
        val fonts = File("build/pdf-out/fonts").apply { mkdirs() }
        FontPack.REQUIRED.forEach { n -> File(assets, n).copyTo(File(fonts, n), overwrite = true) }
        val pdf = File(out, name)
        val p = ProcessBuilder(bin, "--template", File(assets, "template.typ").path, "--data", data.path, "--level", "0",
            "--fonts", fonts.path, "--tplhash", PdfBundle.TEMPLATE_SHA_PREFIX, "--out", pdf.path).redirectErrorStream(true).start()
        val o = p.inputStream.bufferedReader().readText(); assertEquals(0, p.waitFor(), "render failed: $o")
        return pdf
    }

    /** pdftotext -layout text, bidi controls stripped, per line. */
    private fun textLines(pdf: File): List<String> {
        val p = ProcessBuilder("pdftotext", "-layout", pdf.path, "-").start()
        val raw = p.inputStream.bufferedReader().readText(); p.waitFor()
        return raw.replace(bidi, "").lines().map { it.trim() }
    }

    @Test fun arabicDateLinesAppearInTheRenderedPdf() {
        if (bin == null) return
        val model = File(dir, "corpus/expected/01-ar-experienced.resolved.json")
        val doc = Json.parseToJsonElement(model.readText()).jsonObject
        // the date strings the resolved model asks for, straight from the resolved file
        val dates = Regex("\"[^\"]*[0-9]{4}[^\"]*\"")
            .findAll(doc.toString()).map { it.value.trim('"') }
            .filter { it.any { c -> c.code in 0x0600..0x06FF } }
            .distinct().toList()
        assertTrue(dates.size >= 4, "expected at least 4 arabic date strings in the model, found $dates")

        val pdf = render(model, "01-ar-experienced.pdf")
        val lines = textLines(pdf)
        println("extracted lines: ${lines.size}")
        for (d in dates) {
            val tokens = d.split(' ').filter { it.isNotBlank() && it != "\u2013" && it != "-" }
            val hit = lines.firstOrNull { l -> tokens.all { t -> l.contains(t) } }
            println("date [$d] -> " + (hit ?: "NOT FOUND"))
            assertNotNull(hit, "date '$d' not on one extracted line; tokens=$tokens")
        }
        // the dates must be localized: no English month names in an ar render
        val english = listOf("January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December")
        val joined = lines.joinToString("\n")
        for (m in english) assertFalse(joined.contains(m), "english month '$m' in an arabic render")
    }
}
