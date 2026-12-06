package cv.app

import java.io.File
import java.security.MessageDigest

/** Resolve only from the currently verified Firebase UID, never from a last-used account preference. */
class LocalCollectionRouter(private val filesDir: File) {
    /** Existing guest data stays at its old location. It is never implicitly copied or claimed. */
    fun guest(): File = File(filesDir, "cv")

    fun account(verifiedUid: String): File {
        require(verifiedUid.isNotBlank())
        // UID never becomes a raw path segment, including malformed slashes or non-ASCII identifiers.
        val key = MessageDigest.getInstance("SHA-256").digest(verifiedUid.toByteArray(Charsets.UTF_8))
            .joinToString("") { "%02x".format(it.toInt() and 255) }
        return File(File(filesDir, "cv-accounts"), key)
    }

    /** Missing authentication always opens guest mode, not the previous account's collection. */
    fun current(verifiedUid: String?): File = if (verifiedUid == null) guest() else account(verifiedUid)
}
