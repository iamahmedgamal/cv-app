package app.cv.pdf

import android.content.Context
import com.cvapp.pdf.TypstNative
import com.cvapp.pdf.TypstRenderException
import cv.core.PdfEngine

/** Android backend: the native library through JNI (renderLevel). */
object JniBackend : TypstBackend {
    /** Cleared when the library turns out not to export the footer-aware entry point: it is newer than the .so. */
    @Volatile private var footArg = true

    override fun render(template: String, data: String, level: Int, fonts: List<ByteArray>, foot: Int): Pair<ByteArray, Int> {
        val r = try {
            when {
                footArg -> TypstNative.renderLevelFoot(template, data, level, fonts.toTypedArray(), PdfBundle.TEMPLATE_SHA_PREFIX, foot)
                foot == 0 -> TypstNative.renderLevel(template, data, level, fonts.toTypedArray(), PdfBundle.TEMPLATE_SHA_PREFIX)
                else -> throw FooterStripUnsupported("this build of libcvtypst has no footer argument")
            }
        } catch (e: UnsatisfiedLinkError) {
            if (cv.app.BuildConfig.CV_OFFLINE_LAB) throw IllegalStateException("Offline lab renderer is missing the required footer-aware JNI entry point", e)
            // The .so predates renderLevelFoot. Render exactly as before instead of failing every export; the engine
            // catches FooterStripUnsupported and stops asking for a reserved strip. docs/OPEN-FOOTER-TWO-PASS.md.
            footArg = false
            if (foot != 0) throw FooterStripUnsupported("libcvtypst does not export renderLevelFoot")
            TypstNative.renderLevel(template, data, level, fonts.toTypedArray(), PdfBundle.TEMPLATE_SHA_PREFIX)
        } catch (e: TypstRenderException) { throw IllegalStateException("engine refused the render: " + e.message, e) }
        return NativePost.finish(r.pdf) to r.pageCount
    }
}

object PdfBootstrap {
    fun create(ctx: Context): PdfEngine = try {
        val am = ctx.assets
        Class.forName("com.cvapp.pdf.TypstNative") // loads libcvtypst in its init
        PdfBundle.create({ p -> am.open(p).use { it.readBytes().toString(Charsets.UTF_8) } }, { p -> am.open(p).use { it.readBytes() } }, JniBackend)
    } catch (e: Throwable) { UnavailablePdfEngine(e.message ?: e.javaClass.simpleName) }
}
