package cv.core

import app.cv.pdf.*
import java.io.File
import kotlin.test.*
import kotlinx.serialization.json.*

/**
 * The Kotlin export wrapper (fit policy, /Suspects patch, sanity, font bundle checks, uncovered characters) run for real
 * on the native lane's host binary (same Rust crate as the Android .so, no JNI). Needs -PcvrenderBin=PATH. Not a device run.
 */
class PdfWrapperTest {
    private val bin = System.getProperty("cvrenderBin")
    private val lab = System.getProperty("labDir")
    private val dir = File(System.getProperty("contractsDir")!!)
    private val assets = File("../app/src/main/assets/pdf")
    private val out = File("build/pdf-out").apply { mkdirs() }

    private class HostBackend(val bin: String) : TypstBackend {
        var rawSuspects = 0
        override fun render(template: String, data: String, level: Int, fonts: List<ByteArray>, foot: Int): Pair<ByteArray, Int> {
            // cvrender has no --foot yet (docs/OPEN-FOOTER-TWO-PASS.md), so the host path declares the gap instead of
            // silently typesetting without the strip; the engine catches this and renders as it always did.
            if (foot != 0) throw app.cv.pdf.FooterStripUnsupported("cvrender has no --foot yet")
            val d = java.nio.file.Files.createTempDirectory("cvr").toFile()
            val fd = File(d, "fonts").apply { mkdirs() }; fonts.forEachIndexed { i, b -> File(fd, "f$i.ttf").writeBytes(b) }
            File(d, "t.typ").writeText(template); File(d, "d.json").writeText(data)
            val p = ProcessBuilder(bin, "--template", File(d, "t.typ").path, "--data", File(d, "d.json").path, "--level", "$level",
                "--fonts", fd.path, "--tplhash", PdfBundle.TEMPLATE_SHA_PREFIX, "--out", File(d, "o.pdf").path).redirectErrorStream(true).start()
            val o = p.inputStream.bufferedReader().readText(); check(p.waitFor() == 0) { "native render failed: $o" }
            val raw = File(d, "o.pdf").readBytes()
            rawSuspects += PdfPatch.indexesOf(raw).size
            val pages = Json.parseToJsonElement(o.trim().lines().last()).jsonObject["pageCount"]!!.jsonPrimitive.int
            d.deleteRecursively()
            return NativePost.finish(raw) to pages
        }
    }

    /** Lane H expected files written before v1.0.43 have no footer; add the neutral one so they still decode. */
    private fun load(f: File): ResolvedCv {
        val o = Json.parseToJsonElement(f.readText()).jsonObject
        val j = if ("footer" in o) o else JsonObject(o + ("footer" to JsonObject(mapOf("page" to JsonPrimitive("Page"), "of" to JsonPrimitive("of"), "digitChars" to JsonPrimitive("0123456789")))))
        return Codec.json.decodeFromJsonElement(ResolvedCv.serializer(), j)
    }
    private fun fonts() = FontPack.verified(File(assets, "fonts.lock.json").readText(), { File(assets, it).readBytes() })
    private fun engine(b: TypstBackend) = TypstPdfEngine(File(assets, "template.typ").readText(), fonts(), b)
    private fun poppler(f: File): String {
        val p = ProcessBuilder("pdftotext", f.path, "-").redirectErrorStream(false).start()
        p.inputStream.readBytes(); val err = p.errorStream.bufferedReader().readText(); p.waitFor(); return err
    }

    @Test fun suspectsPatchedAndPopplerSilent() {
        if (bin == null) return
        val hb = HostBackend(bin); val e = engine(hb)
        val r = e.renderPdf(load(File(dir, "corpus/expected/05-ar-minimal.resolved.json")), PdfOptions())
        val f = File(out, "05-ar-minimal.pdf").apply { writeBytes(r.pdf) }
        val after = PdfPatch.indexesOf(r.pdf).size
        val err = poppler(f)
        println("suspects: native raw output had ${hb.rawSuspects} '/Suspects false', Kotlin wrapper output has $after; poppler stderr=${err.trim().ifEmpty { "(empty)" }}")
        assertTrue(hb.rawSuspects > 0, "native output expected to carry the flaw"); assertEquals(0, after); assertEquals("", err)
    }

    @Test fun brokenBundleRefusesByNameAndWritesNoPdf() {
        val lock = File(assets, "fonts.lock.json").readText(); val tpl = File(assets, "template.typ").readText()
        fun bytes(n: String) = File(assets, n).readBytes()
        val doc = Codec.json.decodeFromString(ResolvedCv.serializer(), File(dir, "corpus/expected/05-ar-minimal.resolved.json").readText())
        val cases = mapOf<String, (String) -> ByteArray>(
            "one font missing" to { n -> if (n == "NotoEmoji-Regular.ttf") throw java.io.FileNotFoundException(n) else bytes(n) },
            "one font corrupted" to { n -> bytes(n).also { if (n == "NotoSans-Bold.ttf") it[1000] = (it[1000].toInt() xor 1).toByte() } },
            "font replaced by another" to { n -> if (n == "NotoSans-Regular.ttf") bytes("NotoEmoji-Regular.ttf") else bytes(n) },
        )
        val never = TypstBackend { _, _, _, _, _ -> error("backend must not be reached") }
        for ((name, rd) in cases) {
            val eng = PdfBundle.create({ if (it == "pdf/template.typ") tpl else lock }, { rd(it.removePrefix("pdf/")) }, never)
            assertTrue(eng is UnavailablePdfEngine, name)
            val ex = assertFailsWith<PdfUnavailableException>(name) { eng.renderPdf(doc, PdfOptions()) }
            println("refusal [$name]: ${ex.message}")
            assertTrue(ex.message!!.contains("NotoEmoji") || ex.message!!.contains("NotoSans"), name)
        }
        val eng = PdfBundle.create({ if (it == "pdf/template.typ") tpl + "\n" else lock }, { bytes(it.removePrefix("pdf/")) }, never)
        assertEquals("template hash mismatch", (eng as UnavailablePdfEngine).reason)
    }

    @Test fun uncoveredCharactersComeBackByName() {
        if (bin == null) return
        val e = engine(HostBackend(bin))
        val base = Codec.json.encodeToString(ResolvedCv.serializer(), load(File(dir, "corpus/expected/05-ar-minimal.resolved.json")))
        val cps = listOf(0x6F22, 0x5B57, 0x65E5, 0x0F40, 0x1F701, 0x2234)
        val seen = ArrayList<String>()
        for (cp in cps) {
            val ch = String(Character.toChars(cp))
            val el = Json.parseToJsonElement(base).jsonObject
            val hdr = el["header"]!!.jsonObject; val name0 = hdr["name"]!!.jsonArray
            val first = name0[0].jsonObject
            val patched = JsonObject(el + ("header" to JsonObject(hdr + ("name" to JsonArray(listOf(JsonObject(first + ("text" to JsonPrimitive(first["text"]!!.jsonPrimitive.content + " " + ch)))) + name0.drop(1))))))
            val r = Codec.json.decodeFromJsonElement(ResolvedCv.serializer(), patched)
            assertEquals(listOf(ch), e.uncovered(r), "U+%04X".format(cp))
            val res = e.renderPdf(r, PdfOptions())   // export is never blocked
            assertEquals(listOf(ch), res.uncoveredChars); assertTrue(res.pdf.isNotEmpty())
            seen.add("U+%04X".format(cp))
        }
        println("uncovered by name, export still produced a PDF: $seen")
    }

    @Test fun fifteenFitRuleVectors() {
        val unit = listOf(
            Triple(listOf(3, 3, 3, 3), 2, 0 to false), Triple(listOf(4, 4, 4, 3), 2, 3 to false), Triple(listOf(4, 3, 3, 2), 2, 3 to true),
            Triple(listOf(4, 3, 2, 2), 2, 2 to true), Triple(listOf(3, 2, 2, 2), 1, 1 to false), Triple(listOf(1, 1, 1, 1), 1, 0 to true),
            Triple(listOf(5, 4, 3, 3), 2, 2 to false), Triple(listOf(4, 4, 4, 4), 2, 0 to false),
        )
        for ((p, t, exp) in unit) { val r = chooseFit(p, t); assertEquals(exp, r.level to r.reached, "chooseFit $p target $t") }
        println("fit vectors: 8/8 chooseFit unit vectors")
        if (bin == null || lab == null) return
        val e = engine(HostBackend(bin))
        val cases = listOf(File(dir, "corpus/expected/06-ar-multi-page.resolved.json"), File(lab, "expected/H06-en-three-pages.resolved.json"), File(lab, "expected/H06-ar-three-pages.resolved.json")).map { load(it) }
        // [case, target, pageCount, level (-1 = any above 0), reached]
        // measured on template v2.1b (ea19fe3cbef5), contracts v1.0.48 spec line 32: 06 clean-1 is 4,4,4,4;
        // H06-en clean-1 is 4,3,3,3; H06-ar compact-1 is 4,4,4,4. Tie-break: the lowest level among equal fewest pages ships.
        val meas = listOf(listOf(0, 2, 4, 0, 0), listOf(0, 3, 4, 0, 0), listOf(1, 2, 3, 1, 0), listOf(1, 3, 3, 1, 1), listOf(2, 2, 4, 0, 0), listOf(2, 3, 4, 0, 0))
        for ((i, m) in meas.withIndex()) {
            val r = e.renderPdf(cases[m[0]], PdfOptions("auto", m[1]))
            assertEquals(m[2], r.pageCount, "measured $i pages"); assertEquals(m[4] == 1, r.fitReached, "measured $i reached")
            if (m[3] >= 0) assertEquals(m[3], r.fitLevel, "measured $i level") else assertTrue(r.fitLevel > 0, "measured $i level>0")
            println("fit measured $i: case ${m[0]} target ${m[1]} -> ${r.pageCount} pages level ${r.fitLevel} reached ${r.fitReached} natural ${r.naturalPages}")
            if (i == 5) File(out, "H06-ar-fit-level3.pdf").writeBytes(r.pdf)
        }
        // probeFit equivalent: pages by level for H06-ar must be 4,4,4,4 (v1.0.48)
        val hb = HostBackend(bin); val e2 = TypstPdfEngine(File(assets, "template.typ").readText(), fonts(), hb)
        val data = Codec.json.encodeToString(ResolvedCv.serializer(), cases[2])
        val levels = (0..3).map { hb.render(File(assets, "template.typ").readText(), data, it, fonts(), 0).second }
        assertEquals(listOf(4, 4, 4, 4), levels); assertEquals(0, chooseFit(levels, 3).level) // v1.0.48: nothing below natural, so natural at level 0
        println("fit vectors: 8 unit + 6 measured + 1 probe (levels $levels) = 15")
    }
}
