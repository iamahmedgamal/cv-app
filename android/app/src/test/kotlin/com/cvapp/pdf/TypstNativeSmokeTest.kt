package com.cvapp.pdf

import app.cv.pdf.FontPack
import app.cv.pdf.NativePost
import app.cv.pdf.PdfBundle
import cv.core.Codec
import cv.core.Catalogs
import cv.core.ResolvedCv
import cv.core.Resolver
import java.io.File
import kotlin.test.*

/**
 * JNI smoke test on the HOST: libcvtypst loaded from the x86_64 build (java.library.path = -PnativeSoDir), the same
 * JniBackend call the device makes. This proves the JNI interface (load, signature, call, real PDF back) on x86_64.
 * It proves NOTHING about the arm64 .so that ships in the APK - that still needs a phone.
 */
class TypstNativeSmokeTest {
    private val contracts = File(System.getProperty("contractsDir") ?: "../../../contracts")
    private val assets = File("src/main/assets")

    private fun resolved(caseFile: String): ResolvedCv {
        val locales = Codec.parseLocales(File(contracts, "locales.json").readText())
        val catalogs = Catalogs(
            File(contracts, "i18n").listFiles { f -> f.extension == "json" && !f.name.startsWith("ui") }!!.associate { it.nameWithoutExtension to Codec.parseCatalog(it.readText()) },
        )
        val doc = Codec.parseDocument(File(contracts, "corpus/cases/$caseFile").readText())
        return Resolver.resolve(doc, doc.cvs[0].id, locales, catalogs)
    }

    @Test fun jniLoadsAndRendersARealPdf() {
        val r = resolved("02-en-experienced.json")
        val data = Codec.json.encodeToString(ResolvedCv.serializer(), r)
        val template = File(assets, "pdf/template.typ").readText()
        val fonts = FontPack.verified(File(assets, "pdf/fonts.lock.json").readText(), { n -> File(assets, "pdf/$n").readBytes() })
        // the exact device call (JniBackend): renderLevel, then the same post-processing
        val out = TypstNative.renderLevel(template, data, 0, fonts.toTypedArray(), PdfBundle.TEMPLATE_SHA_PREFIX)
        assertTrue(out.pageCount >= 1, "pageCount ${out.pageCount}")
        val pdf = NativePost.finish(out.pdf) // sanity + template-hash keyword checks, same as the device
        assertEquals("%PDF", String(pdf, 0, 4, Charsets.ISO_8859_1))
        println("OK JNI x86_64 render: ${pdf.size} bytes, ${out.pageCount} page(s), tpl-" + PdfBundle.TEMPLATE_SHA_PREFIX)
    }

    @Test fun jniRendersArabicRtl() {
        val r = resolved("01-ar-experienced.json")
        assertEquals("rtl", r.dir)
        val data = Codec.json.encodeToString(ResolvedCv.serializer(), r)
        val template = File(assets, "pdf/template.typ").readText()
        val fonts = FontPack.verified(File(assets, "pdf/fonts.lock.json").readText(), { n -> File(assets, "pdf/$n").readBytes() })
        val out = TypstNative.renderLevel(template, data, 0, fonts.toTypedArray(), PdfBundle.TEMPLATE_SHA_PREFIX)
        assertTrue(out.pageCount >= 1, "pageCount ${out.pageCount}")
        val pdf = NativePost.finish(out.pdf)
        assertEquals("%PDF", String(pdf, 0, 4, Charsets.ISO_8859_1))
        println("OK JNI x86_64 ar render: ${pdf.size} bytes, ${out.pageCount} page(s)")
    }
}
