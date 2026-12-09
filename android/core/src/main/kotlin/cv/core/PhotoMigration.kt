package cv.core

/**
 * Turning a photo saved before the portable shape existed into the portable shape.
 *
 * The rule that makes this safe to run without a device in hand: it never removes anything. When the bytes cannot be
 * read, or the reference is already portable, or the encoder fails, the answer is null and the caller leaves the
 * reference exactly as it is. The worst outcome is the state we are in today, a photo that prints on the device that
 * holds it; there is no path where a photo is lost.
 */
object PhotoMigration {
    /** Worth converting: something is there, and it is not already a data: URL. */
    fun needsConverting(ref: String?): Boolean = !ref.isNullOrEmpty() && !PhotoRef.isPortable(ref)

    /**
     * The portable form of a device-local reference, or null to leave it alone. [readBytes] reads the device store;
     * [encodeBase64] is passed in because the phone's encoder is not the same one a plain JVM test can use.
     */
    fun portable(ref: String?, readBytes: (String) -> ByteArray?, encodeBase64: (ByteArray) -> String): String? {
        if (!needsConverting(ref)) return null
        val bytes = readBytes(ref!!) ?: return null
        if (bytes.isEmpty()) return null
        val encoded = runCatching { encodeBase64(bytes) }.getOrNull() ?: return null
        if (encoded.isEmpty()) return null
        return PhotoRef.dataUrl("jpeg", encoded)
    }
}
