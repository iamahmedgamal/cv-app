package cv.core

/**
 * Where a CV's photo lives. Two shapes exist in the wild: a `data:` URL that travels inside the document, and a
 * `blob:` reference into a store on one device. The data URL is the portable shape, because the document is what syncs;
 * a blob reference prints only on the device that made it. Both clients read the portable shape, and the phone still
 * reads its own old references so photos saved before this change keep printing.
 */
object PhotoRef {
    const val DATA_PREFIX = "data:image/"

    /**
     * The most a photo may take up inside the document. Firestore refuses a document over 1 MiB, so the photo gets half
     * of that and the CV's text keeps the rest. A photo that comes out larger is a bug in the shrink path, not a photo
     * to store: the CV would stop syncing and nobody would see why.
     */
    const val MAX_PHOTO_CHARS = 512 * 1024

    fun fitsDocument(ref: String?): Boolean = ref == null || ref.length <= MAX_PHOTO_CHARS

    fun isPortable(ref: String?): Boolean = ref != null && ref.startsWith(DATA_PREFIX)

    /**
     * The mime subtype and the base64 body of a data URL, or null when the reference is not one we can read (a blob
     * reference, a data URL that is not base64, an empty body, or junk).
     */
    fun parseDataUrl(ref: String?): Pair<String, String>? {
        if (ref == null || !ref.startsWith(DATA_PREFIX)) return null
        val comma = ref.indexOf(',')
        if (comma < 0 || comma < DATA_PREFIX.length) return null
        val meta = ref.substring(DATA_PREFIX.length, comma)
        val body = ref.substring(comma + 1)
        if (body.isEmpty()) return null
        if (!meta.contains("base64", ignoreCase = true)) return null
        val subtype = meta.substringBefore(';').ifEmpty { return null }
        return subtype to body
    }

    /** The shape both clients write. */
    fun dataUrl(subtype: String, base64: String): String = "$DATA_PREFIX$subtype;base64,$base64"
}
