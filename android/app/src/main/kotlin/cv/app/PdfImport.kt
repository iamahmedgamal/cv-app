package cv.app

import android.content.Context
import app.cvbuilder.importer.ImportError
import app.cvbuilder.importer.extractPdfLines
import cv.core.Imported
import cv.core.ImportPipeline

/**
 * PDF bytes -> Imported through lane D's own entry point (importer v1.0.62): extractPdfLines does the extraction and the
 * cleaning (bidi marks, phone-line repair, stray plus), so nothing here cleans the text again. Android holds a Uri or an
 * InputStream, so the bytes overload is the one used.
 */
fun importPdfBytes(ctx: Context, bytes: ByteArray, locale: String? = null): Imported {
    // PdfBox-Android needs its resource loader (glyph lists) before any PDFTextStripper class initialises.
    com.tom_roush.pdfbox.android.PDFBoxResourceLoader.init(ctx.applicationContext)
    val lines = try { extractPdfLines(bytes) } catch (e: ImportError) { throw e } catch (e: Exception) { throw ImportError("pdf_corrupt", e.message ?: "corrupt") }
    return ImportPipeline.fromPdfLines(lines.map { it.text to it.wrap }, locale)
}
