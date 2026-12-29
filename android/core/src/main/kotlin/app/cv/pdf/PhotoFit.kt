package app.cv.pdf

import cv.core.PhotoRef
import cv.core.ResolvedCv
import kotlinx.serialization.json.*
import kotlin.io.encoding.Base64
import kotlin.io.encoding.ExperimentalEncodingApi

/** Native photo trials mirror the browser: fit text first and never add a page for a photo. */
data class PhotoCandidate(val bytes: ByteArray, val sizeMm: Double, val shape: String)
@OptIn(ExperimentalEncodingApi::class)
object PhotoFit {
    val sizesMm = mapOf(
        "clean-1" to 22, "sidebar-1" to 26, "band-1" to 24, "timeline-1" to 20, "minimal-1" to 18,
        "executive-1" to 24, "creative-1" to 24, "compact-1" to 18, "classic-1" to 20, "institutional-1" to 20,
        "organised-1" to 20, "bandcolour-1" to 24, "sidebarcolour-1" to 26, "boldheaders-1" to 20,
        "twotone-1" to 22, "magazine-1" to 22, "cards-1" to 20, "tabular-1" to 20, "marker-1" to 20, "framed-1" to 22,
    )
    fun supports(r: ResolvedCv): Boolean {
        val version=r.style["layoutVersion"]?.jsonPrimitive?.content ?: "native-legacy"
        val variant=r.style["variant"]?.jsonPrimitive?.content ?: "a"
        return !(version!="ats-v3"&&(r.templateId=="classic-1"||(version!="native-legacy"&&variant=="b"&&r.templateId in setOf("clean-1","minimal-1","executive-1"))))
    }
    fun candidates(r: ResolvedCv): List<PhotoCandidate> {
        val ref = r.header.photo ?: return emptyList()
        if (!supports(r)) return emptyList()
        if (!PhotoRef.fitsDocument(ref)) throw PdfUnavailableException("Photo exceeds the document limit")
        if(!ref.startsWith("data:image/")||!Regex("^data:image/(jpeg|jpg|png|webp);base64,",RegexOption.IGNORE_CASE).containsMatchIn(ref))throw PdfUnavailableException("Visible photo must be available as supported image bytes")
        val (subtype, encoded) = PhotoRef.parseDataUrl(ref) ?: throw PdfUnavailableException("Visible photo must be available as image bytes")
        if (subtype.lowercase() !in setOf("jpeg", "jpg", "png", "webp")) throw PdfUnavailableException("Unsupported photo format")
        if(!Regex("^[A-Za-z0-9+/]+={0,2}$").matches(encoded)||encoded.length%4!=0)throw PdfUnavailableException("Invalid photo data")
        val bytes = try { Base64.decode(encoded) } catch (_: IllegalArgumentException) { throw PdfUnavailableException("Invalid photo data") }
        if (bytes.isEmpty() || bytes.size > 512 * 1024) throw PdfUnavailableException("Invalid photo size")
        val rawSize=r.style["photoSizeMm"]
        val requested=(rawSize as? JsonPrimitive)?.takeUnless{it.isString}?.doubleOrNull
        if(rawSize!=null&&requested==null)throw PdfUnavailableException("Invalid photo dimensions")
        val size = requested ?: (sizesMm[r.templateId] ?: 22).toDouble()
        if (!size.isFinite() || size !in 14.0..40.0) throw PdfUnavailableException("Invalid photo dimensions")
        val rawShape = r.style["photoShape"]?.jsonPrimitive?.content ?: "default"
        if (rawShape !in setOf("default", "square", "round", "circle", "rounded")) throw PdfUnavailableException("Unsupported photo shape")
        // The old template treats the historic 'round' token as square. New explicit layout version corrects it;
        // historical versions retain their existing appearance rather than silently changing saved documents.
        val shape = if (r.style["layoutVersion"]?.jsonPrimitive?.content == "ats-v3" && rawShape == "round") "circle" else rawShape
        return listOf(size, size - 3, size - 6, 14.0).distinct().filter { it >= 14.0 }.map { PhotoCandidate(bytes, it, shape) }
    }
}
