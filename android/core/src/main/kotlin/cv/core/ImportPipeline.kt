package cv.core

import app.cvbuilder.importer.*
import java.io.ByteArrayInputStream
import java.util.zip.ZipInputStream

/** One extracted PDF page: text items in pdf.js style (y up), page width, and whether an empty page paints images. */
class PdfPageData(val items: List<PdfItem>, val width: Double, val hasImages: Boolean = false)

/** What the review screen shows: the parsed profile plus lane D's field confidences and the sections it skipped. */
class Imported(
    val source: String, val locale: String, val profile: Profile,
    val lowConfidence: List<String>, val skipped: List<Pair<String, Int>>, val fieldCount: Int, val unmappedCount: Int,
)

/**
 * File bytes/text -> Imported, through lane D's Kotlin importer facade `CvImporter` (v0.5.1, kotlin/API.md). Errors are
 * ImportError with the lane D code ([messageKeys] maps it to the contract catalog key). Nothing here is sent anywhere.
 */
object ImportPipeline {
    const val LOW = 0.7

    fun messageKeys(code: String): Pair<String, String> {
        val k = CODE_KEYS[code] ?: "import.error.unknown"
        return k to "$k.action"
    }

    fun fromText(text: String): Imported {
        if (text.isBlank()) throw ImportError("empty_text", "no text")
        return wrap(CvImporter.importText(text))
    }

    fun fromDocx(bytes: ByteArray): Imported = wrap(CvImporter.importDocx(bytes))

    fun fromJson(text: String): Imported = wrap(CvImporter.importJsonResume(text))

    /**
     * PDF bytes through lane D's own extraction entry point (importer v1.0.62, PdfBox.kt): extractPdfLines already cleans
     * the text (bidi marks, phone-line repair, stray plus) and decides the wrap hint, so nothing here cleans it again.
     * Scanned/no-text PDFs surface as the same ImportError codes the facade uses.
     */
    fun fromPdfLines(lines: List<Pair<String, Boolean>>, locale: String? = null): Imported {
        if (lines.isEmpty()) throw ImportError("no_text_layer", "no text")
        val r = parseCvLines(lines.map { mapOf("text" to it.first, "wrap" to it.second) }, ParseOptions(source = "pdf", locale = locale))
        return wrap(r)
    }

    /** PDF bytes through the facade. [extractor] is the swappable hook (Android: PdfBox-Android, see PdfExtract.extractor). */
    fun fromPdf(bytes: ByteArray, extractor: PdfExtractor, locale: String? = null): Imported =
        wrap(CvImporter.importPdf(bytes, extractor, locale))

    /** LinkedIn "Get a copy of your data" ZIP: reads the .csv entries by file name. */
    fun fromLinkedInZip(bytes: ByteArray): Imported {
        val files = LinkedHashMap<String, String>()
        try {
            ZipInputStream(ByteArrayInputStream(bytes)).use { z ->
                var e = z.nextEntry
                while (e != null) {
                    if (!e.isDirectory && e.name.endsWith(".csv", true)) files[e.name.substringAfterLast('/')] = z.readBytes().toString(Charsets.UTF_8)
                    e = z.nextEntry
                }
            }
        } catch (e: Exception) { throw ImportError("bad_json", "zip") }
        if (files.isEmpty()) throw ImportError("bad_json", "no csv")
        return wrap(CvImporter.importLinkedInCsv(files))
    }

    /** Same PDF path when the pages are already extracted: the hook is handed the pre-computed lines. */
    fun fromPdfPages(pages: List<PdfPageData>): Imported {
        val x = extractIn(pages)
        return wrap(CvImporter.importPdf(ByteArray(0), PdfExtractor { x }))
    }

    /**
     * Lane D's PDF hook steps 1-4 after PdfBox extraction: the scanned/no-text gates, the layout rebuild (rows, columns,
     * tables, bidi repair) and the wrap hint. Throws the pdf_* ImportError codes the facade expects.
     * UNPROVEN on a phone: lane D measures 9/22 line-level match against pdf.js on lane-a PDFs (Arabic cases differ), so this
     * path is not gated and the hook stays swappable.
     */
    fun extractIn(pages: List<PdfPageData>): PdfExtractIn {
        val chars = pages.sumOf { p -> p.items.sumOf { it.str.replace(Regex("\\s"), "").length } }
        val arabic = pages.sumOf { p -> p.items.sumOf { it.str.count { c -> c.code in 0x0600..0x06FF || c.code in 0xFB50..0xFEFF } } }
        if (chars == 0) {
            if (pages.any { it.hasImages }) throw ImportError("scanned_pdf", "scanned")
            throw ImportError("no_text_layer", "no text")
        }
        val rtlDoc = arabic > chars * 0.25
        class L(val text: String, val x0: Double, val x1: Double, val g: String, val page: Int, val col: Int)
        val all = ArrayList<L>(); var columns = 1
        for (pg in pages) {
            val r = pageLines(pg.items, pg.width, rtlDoc)
            columns = maxOf(columns, r.columns)
            for (l in r.lines) all.add(L(l.text, l.x0, l.x1, "${l.page}:${l.col}", l.page, l.col))
        }
        val maxBy = HashMap<String, Double>(); for (l in all) maxBy[l.g] = maxOf(maxBy[l.g] ?: 0.0, l.x1 - l.x0)
        val (rep, verdict) = repairArabicLines(all.map { it.text })
        val lines = rep.mapIndexed { i, t ->
            LineIn(repairVisualPhoneLine(fixRtlTokens(t)), wrap = (all[i].x1 - all[i].x0) >= maxBy[all[i].g]!! * 0.95, page = all[i].page, col = all[i].col)
        }
        return PdfExtractIn(lines, pages.size, columns, verdict.reversed)
    }

    @Suppress("UNCHECKED_CAST")
    private fun wrap(result: Any?): Imported {
        val r = (result as? Map<String, Any?>) ?: throw ImportError("unknown", "importer returned no result")
        val profile = Codec.json.decodeFromString(Profile.serializer(), Json.canonical(r["profile"]))
        val fields = (r["fields"] as? List<Any?>) ?: emptyList()
        val low = fields.mapNotNull { f -> (f as? Map<String, Any?>)?.let { m -> val c = m["confidence"].asDouble(); if (c != null && c < LOW) m["path"] as? String else null } }.distinct()
        val skipped = ((r["skippedSections"] as? List<Any?>) ?: emptyList()).mapNotNull { s -> (s as? Map<String, Any?>)?.let { (it["section"] as? String)?.let { n -> n to (it["count"].asDouble() ?: 0.0).toInt() } } }
        return Imported(r["source"] as? String ?: "", r["detectedLocale"] as? String ?: "en", profile, low, skipped, fields.size, (r["unmapped"] as? List<Any?>)?.size ?: 0)
    }
}
