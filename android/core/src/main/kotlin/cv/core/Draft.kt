package cv.core

import java.io.File

/** Crash recovery: the newest state is written to draft.json at once; autosave deletes it once the same state is saved. */
object Draft {
    const val FILE = "draft.json"
    const val CORRUPT = "draft.corrupt.json"

    fun write(dir: File, doc: CvDocument) {
        AtomicText.write(File(dir, FILE), Codec.encodeDocument(doc))
    }

    /** Called at start. Returns the draft when it differs from [stored] (caller saves it), else null. A corrupt draft is kept as draft.corrupt.json. The draft file is removed either way. */
    fun recover(dir: File, stored: CvDocument?): CvDocument? {
        val f = File(dir, FILE)
        if (!f.exists()) return null
        return try {
            val d = Codec.parseDocument(f.readText(Charsets.UTF_8))
            f.delete()
            if (d != stored) d else null
        } catch (_: Exception) {
            val c = File(dir, CORRUPT); c.delete(); f.renameTo(c); null
        }
    }

    fun clear(dir: File) { File(dir, FILE).delete() }
}
