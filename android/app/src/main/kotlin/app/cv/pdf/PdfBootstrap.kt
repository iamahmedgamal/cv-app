package app.cv.pdf

import android.content.Context
import com.cvapp.pdf.TypstNative
import com.cvapp.pdf.TypstRenderException
import cv.core.PdfEngine

/** Android backend: the native library through JNI (renderLevel). */
object JniBackend : TypstBackend, PhotoTypstBackend {
    /** Cleared when the library turns out not to export the footer-aware entry point: it is newer than the .so. */
    @Volatile private var footArg = true

    private fun hash(template: String): String {
        val full=FontPack.sha256(template.toByteArray(Charsets.UTF_8))
        check(full in cv.core.LayoutVersion.hashes.values) { "Unknown layout template" };return full.take(12)
    }

    override fun renderPhoto(template: String, data: String, level: Int, fonts: List<ByteArray>, foot: Int, photo: PhotoCandidate): Pair<ByteArray, Int> {
        val r = try {
            TypstNative.renderLevelPhoto(template, data, level, fonts.toTypedArray(), hash(template), foot, photo.bytes, photo.sizeMm, photo.shape)
        } catch (e: UnsatisfiedLinkError) { throw PdfUnavailableException("Photo-enabled renderer unavailable") }
        catch (e: TypstRenderException) { throw PdfUnavailableException("Photo renderer refused the image") }
        return NativePost.finish(r.pdf, hash(template)) to r.pageCount
    }

    override fun render(template: String, data: String, level: Int, fonts: List<ByteArray>, foot: Int): Pair<ByteArray, Int> {
        val r = try {
            when {
                footArg -> TypstNative.renderLevelFoot(template, data, level, fonts.toTypedArray(), hash(template), foot)
                foot == 0 -> TypstNative.renderLevel(template, data, level, fonts.toTypedArray(), hash(template))
                else -> throw FooterStripUnsupported("this build of libcvtypst has no footer argument")
            }
        } catch (e: UnsatisfiedLinkError) {
            if (cv.app.BuildConfig.CV_VERSIONED_EXPORT) throw IllegalStateException("Versioned renderer is missing the required footer-aware JNI entry point", e)
            // The .so predates renderLevelFoot. Render exactly as before instead of failing every export; the engine
            // catches FooterStripUnsupported and stops asking for a reserved strip. docs/OPEN-FOOTER-TWO-PASS.md.
            footArg = false
            if (foot != 0) throw FooterStripUnsupported("libcvtypst does not export renderLevelFoot")
            TypstNative.renderLevel(template, data, level, fonts.toTypedArray(), hash(template))
        } catch (e: TypstRenderException) { throw IllegalStateException("engine refused the render: " + e.message, e) }
        return NativePost.finish(r.pdf, hash(template)) to r.pageCount
    }
}

object PdfBootstrap {
    fun create(ctx: Context): PdfEngine = try {
        val am = ctx.assets
        Class.forName("com.cvapp.pdf.TypstNative") // loads libcvtypst in its init
        val text: (String) -> String = { p -> am.open(p).use { it.readBytes().toString(Charsets.UTF_8) } }
        val bytes: (String) -> ByteArray = { p -> am.open(p).use { it.readBytes() } }
        if (cv.app.BuildConfig.CV_VERSIONED_EXPORT) PdfBundle.createVersioned(text, bytes, JniBackend, JniBackend)
        else PdfBundle.create(text, bytes, JniBackend)
    } catch (e: Throwable) { UnavailablePdfEngine(e.message ?: e.javaClass.simpleName) }
}
