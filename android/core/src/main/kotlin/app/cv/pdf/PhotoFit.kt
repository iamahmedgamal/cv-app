package app.cv.pdf

import cv.core.PhotoRef
import cv.core.ResolvedCv
import kotlinx.serialization.json.*
import kotlin.io.encoding.Base64

/** Native photo trials mirror the browser: fit text first and never add a page for a photo. */
data class PhotoCandidate(val bytes: ByteArray, val sizeMm: Double, val shape: String)
object PhotoFit {
    val sizesMm = mapOf(
        "clean-1" to 22, "sidebar-1" to 26, "band-1" to 24, "timeline-1" to 20, "minimal-1" to 18,
        "executive-1" to 24, "creative-1" to 24, "compact-1" to 18, "classic-1" to 20, "institutional-1" to 20,
        "organised-1" to 20, "bandcolour-1" to 24, "sidebarcolour-1" to 26, "boldheaders-1" to 20,
        "twotone-1" to 22, "magazine-1" to 22, "cards-1" to 20, "tabular-1" to 20, "marker-1" to 20, "framed-1" to 22,
    )
    fun candidates(r: ResolvedCv): List<PhotoCandidate> {
        val ref = r.header.photo ?: return emptyList()
        if (!PhotoRef.fitsDocument(ref)) throw PdfUnavailableException("Photo exceeds the document limit")
        val (subtype, encoded) = PhotoRef.parseDataUrl(ref) ?: throw PdfUnavailableException("Visible photo must be available as image bytes")
        if (subtype.lowercase() !in setOf("jpeg", "jpg", "png", "webp")) throw PdfUnavailableException("Unsupported photo format")
        val bytes = try { Base64.decode(encoded) } catch (_: IllegalArgumentException) { throw PdfUnavailableException("Invalid photo data") }
        if (bytes.isEmpty() || bytes.size > 512 * 1024) throw PdfUnavailableException("Invalid photo size")
        val requested = r.style["photoSizeMm"]?.jsonPrimitive?.doubleOrNull
        val size = requested ?: (sizesMm[r.templateId] ?: 22).toDouble()
        if (!size.isFinite() || size !in 14.0..40.0) throw PdfUnavailableException("Invalid photo dimensions")
        val rawShape = r.style["photoShape"]?.jsonPrimitive?.content ?: "default"
        if (rawShape !in setOf("default", "square", "round", "circle", "rounded")) throw PdfUnavailableException("Unsupported photo shape")
        // The old template treats the historic 'round' token as square. New explicit layout version corrects it;
        // historical versions retain their existing appearance rather than silently changing saved documents.
        val shape = if (r.style["layoutVersion"]?.jsonPrimitive?.content == "ats-v2" && rawShape == "round") "circle" else rawShape
        return listOf(size, size - 3, size - 6, 14.0).distinct().filter { it >= 14.0 }.map { PhotoCandidate(bytes, it, shape) }
    }
}
