package cv.core

/**
 * How a chosen photo is made small enough to live inside the document.
 *
 * The decisions live here, in plain Kotlin, so a test can run them on a real image and fail if a number moves. The
 * encoding itself is the platform's job: the phone has Bitmap, the test has ImageIO, and pretending they are the same
 * library would be a lie that only shows up in production.
 *
 * 640 px on the long side is the chosen size. In the 22 mm photo box the templates use, that is 739 dpi, well past the
 * 300 dpi print asks for, and the encoded photo measured 168 KB against a 250 KB ceiling, which leaves the rest of the
 * document free for the CV's text.
 */
object PhotoShrink {
    /** The longest side of the stored photo, in pixels. Never upscales. */
    const val MAX_SIDE = 640

    /** JPEG quality the phone encodes with. */
    const val QUALITY = 88

    /**
     * The ceiling for the encoded photo, as characters of the data: URL. Half of Firestore's 1 MiB document limit is the
     * hard stop; this is the tighter number the chosen size has to stay under, measured on the worst photo we can make.
     */
    const val MAX_ENCODED_CHARS = 250 * 1024

    /**
     * The same ceiling expressed for the JVM's encoder, which is what a test can run. Measured on the worst photo we can
     * make (random pixels), ImageIO produces about 2.6 times what libjpeg on the phone produces for the same image and
     * quality: 333 KB against 126 KB. So the test guards 350 KB, which is where a regression on the phone's side would
     * start to show, instead of a number the test's own encoder can never reach.
     */
    const val MAX_ENCODED_CHARS_JVM = 350 * 1024

    /** The pixel size a photo is stored at: scaled down to fit [MAX_SIDE], never up. */
    fun target(width: Int, height: Int): Pair<Int, Int> {
        val w = width.coerceAtLeast(1)
        val h = height.coerceAtLeast(1)
        val longest = maxOf(w, h)
        if (longest <= MAX_SIDE) return w to h
        val scale = MAX_SIDE.toDouble() / longest
        return (w * scale).toInt().coerceAtLeast(1) to (h * scale).toInt().coerceAtLeast(1)
    }
}
