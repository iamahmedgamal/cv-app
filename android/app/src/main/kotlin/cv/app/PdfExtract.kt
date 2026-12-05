package cv.app

import android.content.Context
import app.cvbuilder.importer.ImportError
import app.cvbuilder.importer.PdfItem
import com.tom_roush.pdfbox.android.PDFBoxResourceLoader
import com.tom_roush.pdfbox.pdmodel.PDDocument
import com.tom_roush.pdfbox.pdmodel.encryption.InvalidPasswordException
import com.tom_roush.pdfbox.pdmodel.graphics.PDXObject
import com.tom_roush.pdfbox.pdmodel.graphics.image.PDImageXObject
import com.tom_roush.pdfbox.text.PDFTextStripper
import com.tom_roush.pdfbox.text.TextPosition
import cv.core.PdfPageData
import java.io.ByteArrayInputStream

/**
 * PDF bytes -> page items for lane D's layout, using PdfBox-Android (a port of lane D's PdfBoxProbe).
 * UNPROVEN on a phone: never run on a device here. Reads at most 20 pages, never renders bitmaps.
 */
object PdfExtract {
    /**
     * The swappable lane D hook: PdfBox-Android extraction, then lane D's gates and layout (ImportPipeline.extractIn).
     * Replacing this lambda is the whole PDF path change; the facade and the screen stay as they are.
     */
    fun extractor(ctx: Context): app.cvbuilder.importer.PdfExtractor =
        app.cvbuilder.importer.PdfExtractor { bytes -> cv.core.ImportPipeline.extractIn(pages(ctx, bytes)) }

    fun pages(ctx: Context, bytes: ByteArray): List<PdfPageData> {
        PDFBoxResourceLoader.init(ctx.applicationContext)
        val doc = try { PDDocument.load(ByteArrayInputStream(bytes)) }
        catch (e: InvalidPasswordException) { throw ImportError("pdf_encrypted", "encrypted") }
        catch (e: Exception) { throw ImportError("pdf_corrupt", "corrupt") }
        try {
            val out = ArrayList<PdfPageData>()
            for (p in 1..minOf(doc.numberOfPages, 20)) {
                val page = doc.getPage(p - 1)
                val ph = page.mediaBox.height.toDouble()
                val raw = ArrayList<PdfItem>()
                val stripper = object : PDFTextStripper() {
                    override fun processTextPosition(text: TextPosition) {
                        val s = text.unicode ?: return
                        if (s.isEmpty()) return
                        val h = text.heightDir.let { if (it > 0) it.toDouble() else 10.0 }
                        raw.add(PdfItem(s, text.xDirAdj.toDouble(), ph - text.yDirAdj.toDouble(), text.widthDirAdj.toDouble(), h, p))
                    }
                }
                stripper.sortByPosition = false; stripper.startPage = p; stripper.endPage = p
                stripper.getText(doc)
                val rc = raw.sumOf { it.str.count { ch -> ch.code in 0x0600..0x06FF || ch.code in 0xFB50..0xFEFF } }
                val tc = raw.sumOf { it.str.replace(Regex("\\s"), "").length }
                val items = coalesceGlyphs(raw, rc > tc * 0.25)
                val hasImages = items.isEmpty() && pageHasImages(page)
                out.add(PdfPageData(items, page.mediaBox.width.toDouble(), hasImages))
            }
            return out
        } finally { doc.close() }
    }

    private fun pageHasImages(page: com.tom_roush.pdfbox.pdmodel.PDPage): Boolean = try {
        val res = page.resources
        res != null && res.xObjectNames.any { n -> res.getXObject(n) is PDImageXObject }
    } catch (e: Exception) { false }
}
