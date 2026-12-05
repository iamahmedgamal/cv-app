package com.cvapp.pdf

import app.cv.pdf.FontPack
import app.cv.pdf.NativePost
import app.cv.pdf.PdfBundle
import cv.core.Catalogs
import cv.core.Codec
import cv.core.ResolvedCv
import cv.core.Resolver
import java.io.File
import kotlin.test.Test
import kotlin.test.assertTrue

/**
 * The long-value cases rendered through the same call the device makes: TypstNative.renderLevel with the app's own
 * template.typ and font pack, then NativePost.finish. Not the engine gate. Host only, x86_64 .so: nothing here proves
 * the arm64 .so or a phone.
 */
class LongTokenRenderTest {
    private val contracts = File(System.getProperty("contractsDir") ?: "../../../contracts")
    private val assets = File("src/main/assets")

    private fun render(caseFile: String): ByteArray {
        val locales = Codec.parseLocales(File(contracts, "locales.json").readText())
        val catalogs = Catalogs(
            File(contracts, "i18n").listFiles { f -> f.extension == "json" && !f.name.startsWith("ui") }!!
                .associate { it.nameWithoutExtension to Codec.parseCatalog(it.readText()) },
        )
        val doc = Codec.parseDocument(File(contracts, "corpus/cases/$caseFile").readText())
        val r = Resolver.resolve(doc, doc.cvs[0].id, locales, catalogs)
        val data = Codec.json.encodeToString(ResolvedCv.serializer(), r)
        val template = File(assets, "pdf/template.typ").readText()
        val fonts = FontPack.verified(File(assets, "pdf/fonts.lock.json").readText(), { n -> File(assets, "pdf/$n").readBytes() })
        val out = TypstNative.renderLevel(template, data, 0, fonts.toTypedArray(), PdfBundle.TEMPLATE_SHA_PREFIX)
        val pdf = NativePost.finish(out.pdf)
        val dir = File("build/longtoken").apply { mkdirs() }
        File(dir, caseFile.replace(".json", ".pdf")).writeBytes(pdf)
        println("app render $caseFile: ${pdf.size} bytes, ${out.pageCount} page(s)")
        return pdf
    }

    @Test fun longTokenCaseRenders() {
        val pdf = render("zz-longtoken.json")
        assertTrue(pdf.size > 1000)
        assertTrue(String(pdf, 0, 4, Charsets.ISO_8859_1) == "%PDF")
    }

    @Test fun extremeCaseRenders() {
        val pdf = render("zz-extreme.json")
        assertTrue(pdf.size > 1000)
        assertTrue(String(pdf, 0, 4, Charsets.ISO_8859_1) == "%PDF")
    }
}
