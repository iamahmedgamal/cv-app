package cv.core

import app.cv.pdf.*
import java.io.File
import kotlin.test.*
import kotlinx.serialization.json.*

/**
 * The 1.0.63 render projection, proved on the host: a marked case is resolved, rendered through TypstPdfEngine (the same
 * class the app uses, host backend), and its PDF text layer is extracted. The text layer must carry no harakat and every
 * marked word must arrive whole in its unmarked form. The model itself must keep the marks.
 * Host check only - nothing here ran on a phone.
 */
class MarksProjectionTest {
    private val bin = System.getProperty("cvrenderBin")
    private val dir = File(System.getProperty("contractsDir")!!)
    private val assets = File("../app/src/main/assets/pdf")
    private val out = File("build/pdf-out").apply { mkdirs() }
    private val marks = Regex("[\\u064B-\\u065F\\u0670]")

    private class HostBackend(val bin: String) : TypstBackend {
        override fun render(template: String, data: String, level: Int, fonts: List<ByteArray>, foot: Int): Pair<ByteArray, Int> {
            // cvrender has no --foot yet (docs/OPEN-FOOTER-TWO-PASS.md), so the host path declares the gap instead of
            // silently typesetting without the strip; the engine catches this and renders as it always did.
            if (foot != 0) throw app.cv.pdf.FooterStripUnsupported("cvrender has no --foot yet")
            val d = java.nio.file.Files.createTempDirectory("cvp").toFile()
            val fd = File(d, "fonts").apply { mkdirs() }; fonts.forEachIndexed { i, b -> File(fd, "f$i.ttf").writeBytes(b) }
            File(d, "t.typ").writeText(template); File(d, "d.json").writeText(data)
            val p = ProcessBuilder(bin, "--template", File(d, "t.typ").path, "--data", File(d, "d.json").path, "--level", "$level",
                "--fonts", fd.path, "--tplhash", PdfBundle.TEMPLATE_SHA_PREFIX, "--out", File(d, "o.pdf").path).redirectErrorStream(true).start()
            val o = p.inputStream.bufferedReader().readText(); check(p.waitFor() == 0) { "native render failed: $o" }
            val pages = Json.parseToJsonElement(o.trim().lines().last()).jsonObject["pageCount"]!!.jsonPrimitive.int
            val pdf = File(d, "o.pdf").readBytes(); d.deleteRecursively()
            return NativePost.finish(pdf) to pages
        }
    }

    private fun resolve(caseFile: String): ResolvedCv {
        val locales = Codec.parseLocales(File(dir, "locales.json").readText())
        val catalogs = Catalogs(File(dir, "i18n").listFiles { f -> f.extension == "json" && !f.name.startsWith("ui") }!!.associate { it.nameWithoutExtension to Codec.parseCatalog(it.readText()) })
        val doc = Codec.parseDocument(File(dir, "corpus/cases/$caseFile").readText())
        return Resolver.resolve(doc, doc.cvs[0].id, locales, catalogs)
    }

    private fun markedStrings(r: ResolvedCv): List<String> {
        val outList = ArrayList<String>()
        fun walk(e: JsonElement) {
            when (e) {
                is JsonPrimitive -> if (e.isString && marks.containsMatchIn(e.content)) outList.add(e.content)
                is JsonArray -> e.forEach(::walk)
                is JsonObject -> e.forEach { (_, v) -> walk(v) }
            }
        }
        walk(Codec.resolvedToElement(r))
        return outList
    }

    private fun textLayer(pdf: File): String {
        val p = ProcessBuilder("pdftotext", "-layout", pdf.path, "-").start()
        val t = p.inputStream.bufferedReader().readText(); p.waitFor(); return t
    }

    @Test fun markedCaseRendersWithoutMarksAndWordsWhole() {
        if (bin == null) return
        val r = resolve("01-ar-experienced.json")
        val marked = markedStrings(r)
        assertTrue(marked.isNotEmpty(), "the case must carry marks for this test to prove anything")
        // the model keeps every mark
        assertEquals(true, marked.any { it.contains('\u064B') || it.contains('\u064C') || it.contains('\u064D') || it.contains('\u064E') || it.contains('\u064F') || it.contains('\u0650') || it.contains('\u0651') || it.contains('\u0652') || it.contains('\u0670') })

        val fonts = FontPack.verified(File(assets, "fonts.lock.json").readText(), { n -> File(assets, n).readBytes() })
        val engine = TypstPdfEngine(File(assets, "template.typ").readText(), fonts, HostBackend(bin))
        val pdf = File(out, "01-ar-experienced-marks.pdf").apply { writeBytes(engine.renderPdf(r, PdfOptions()).pdf) }
        val text = textLayer(pdf)
        println("marked strings in model: ${marked.size}; extracted text chars: ${text.length}")
        assertFalse(marks.containsMatchIn(text), "the text layer still carries harakat: " + marks.findAll(text).take(5).map { it.value }.toList())
        // word level, like markgate: a multi-word string may wrap across lines, but every word must arrive whole and
        // unmarked, and the marked form must appear nowhere
        var words = 0; var whole = 0
        for (s in marked) {
            val unmarked = s.replace(marks, "")
            for (w in unmarked.split(' ', '\u00a0').filter { it.isNotBlank() }) {
                words++
                if (text.contains(w)) whole++ else println("NOT WHOLE: word '$w' (from marked '$s')")
            }
            assertFalse(text.contains(s), "the marked form survived in the text layer: '$s'")
        }
        println("marked words whole in the text layer: $whole/$words (from ${marked.size} marked strings)")
        assertEquals(words, whole, "every marked word must arrive whole in its unmarked form")
    }
}
