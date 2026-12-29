package com.cvapp.pdf

class RenderOut(val pdf: ByteArray, val pageCount: Int)

class TypstRenderException(message: String) : RuntimeException(message)

object TypstNative {
    init { System.loadLibrary("cvtypst") }

    @JvmStatic
    external fun renderLevel(
        template: String,
        dataJson: String,
        level: Int,
        fonts: Array<ByteArray>,
        tplHash: String?,
    ): RenderOut

    /**
     * The footer-aware entry point: [foot] 1 reserves the footer strip, 0 does not. A document is typeset with 0, counted,
     * and typeset again with 1 only when it came out at two pages or more, because reserving the strip can change the
     * page count (the web engine's rule, engine-pdf/web/engine.mjs `compile`).
     *
     * The library does not export this symbol yet. [app.cv.pdf.JniBackend] catches the UnsatisfiedLinkError, falls back to
     * [renderLevel] and stops asking, so a build with an older .so keeps working exactly as it does today.
     * docs/OPEN-FOOTER-TWO-PASS.md is the native side's half.
     */
    @JvmStatic
    external fun renderLevelFoot(
        template: String,
        dataJson: String,
        level: Int,
        fonts: Array<ByteArray>,
        tplHash: String?,
        foot: Int,
    ): RenderOut

    /** Candidate ABI; available only with the separately verified photo-enabled native engine. */
    @JvmStatic
    external fun renderLevelPhoto(template: String, dataJson: String, level: Int, fonts: Array<ByteArray>, tplHash: String?, foot: Int, photoBytes: ByteArray, photoSizeMm: Double, photoShape: String): RenderOut
}
