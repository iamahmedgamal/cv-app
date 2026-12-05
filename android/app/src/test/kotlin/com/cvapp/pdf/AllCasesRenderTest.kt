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
 * Every corpus case through the device call (TypstNative.renderLevel with the app's template and fonts), levels 0..3.
 * Closes the question "does the shipped render path handle the whole corpus", not just the gate. Host x86_64 only.
 */
class AllCasesRenderTest {
    private val contracts = File(System.getProperty("contractsDir") ?: "../../../contracts")
    private val assets = File("src/main/assets")

    @Test fun everyCorpusCaseRendersAtEveryFitLevel() {
        val locales = Codec.parseLocales(File(contracts, "locales.json").readText())
        val catalogs = Catalogs(
            File(contracts, "i18n").listFiles { f -> f.extension == "json" && !f.name.startsWith("ui") }!!
                .associate { it.nameWithoutExtension to Codec.parseCatalog(it.readText()) },
        )
        val template = File(assets, "pdf/template.typ").readText()
        val fonts = FontPack.verified(File(assets, "pdf/fonts.lock.json").readText(), { n -> File(assets, "pdf/$n").readBytes() })
        val cases = File(contracts, "corpus/cases").listFiles { f -> f.extension == "json" }!!.sortedBy { it.name }
        var renders = 0; var failed = 0
        for (c in cases) {
            val doc = Codec.parseDocument(c.readText())
            val r = Resolver.resolve(doc, doc.cvs[0].id, locales, catalogs)
            val data = Codec.json.encodeToString(ResolvedCv.serializer(), r)
            val pages = StringBuilder()
            for (lvl in 0..3) {
                try {
                    val out = TypstNative.renderLevel(template, data, lvl, fonts.toTypedArray(), PdfBundle.TEMPLATE_SHA_PREFIX)
                    val pdf = NativePost.finish(out.pdf)
                    assertTrue(String(pdf, 0, 4, Charsets.ISO_8859_1) == "%PDF", "${c.name} lvl $lvl not a PDF")
                    assertTrue(String(pdf, Charsets.ISO_8859_1).contains("tpl-" + PdfBundle.TEMPLATE_SHA_PREFIX), "${c.name} lvl $lvl missing template keyword")
                    pages.append(out.pageCount).append(' ')
                    renders++
                } catch (e: Throwable) {
                    failed++
                    println("FAIL ${c.name} lvl $lvl: ${e.message}")
                }
            }
            println("case ${c.name}: pages per level $pages")
        }
        println("corpus render sweep: ${cases.size} cases x 4 levels = $renders renders, $failed failed")
        assertTrue(failed == 0, "$failed renders failed")
        assertTrue(renders == cases.size * 4)
    }
}
