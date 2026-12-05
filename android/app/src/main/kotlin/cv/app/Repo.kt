package cv.app

import android.content.Context
import android.content.SharedPreferences
import cv.core.Backup
import cv.core.Codec
import cv.core.CoverLetter
import cv.core.CoverLetters
import cv.core.CvDocument
import cv.core.CvStore
import cv.core.CvVersion
import cv.core.VersionLog
import java.io.File
import kotlinx.serialization.builtins.ListSerializer

/** Atomic text write: temp file then rename, so a crash never leaves a half-written document. */
fun atomicWrite(f: File, text: String) {
    f.parentFile?.mkdirs()
    val tmp = File(f.parentFile, f.name + ".tmp")
    tmp.writeText(text, Charsets.UTF_8)
    if (!tmp.renameTo(f)) { f.delete(); tmp.renameTo(f) }
}

/** Files in the app's private storage: document.json (profile + CVs) and versions.json (10 per CV). */
class FileCvStore(private val dir: File, private val clock: () -> Long = { System.currentTimeMillis() }) : CvStore {
    private val docFile = File(dir, "document.json")
    private val verFile = File(dir, "versions.json")
    private val log = VersionLog()

    init {
        if (verFile.exists()) try {
            val list = Codec.json.decodeFromString(ListSerializer(Backup.VersionEntry.serializer()), verFile.readText())
            log.load(list.map { CvVersion(it.id, it.cvId, it.savedAtMillis, it.cv) })
        } catch (_: Exception) { /* corrupt history is dropped, never the document */ }
    }

    override fun load(): CvDocument? = if (!docFile.exists()) null else try { Codec.parseDocument(docFile.readText()) } catch (_: Exception) {
        // keep the unreadable file for recovery and start fresh rather than crash
        docFile.renameTo(File(dir, "document.corrupt.${clock()}.json")); null
    }

    override fun save(doc: CvDocument, changedCvId: String?) {
        atomicWrite(docFile, Codec.encodeDocument(doc))
        if (changedCvId != null) doc.cvs.firstOrNull { it.id == changedCvId }?.let {
            if (log.record(it, clock()) != null) writeVersions()
        }
    }

    private fun writeVersions() {
        val entries = log.all().map { Backup.VersionEntry(it.id, it.cvId, it.savedAtMillis, it.cv) }
        atomicWrite(verFile, Codec.stringify(Codec.json.encodeToJsonElement(ListSerializer(Backup.VersionEntry.serializer()), entries), 1))
    }

    override fun versions(cvId: String) = log.list(cvId)
    fun allVersions() = log.all()
    fun replaceVersions(v: List<CvVersion>) { log.load(v); writeVersions() }

    override fun restore(cvId: String, versionId: Long): CvDocument? {
        val d = load() ?: return null
        val v = log.get(cvId, versionId) ?: return null
        val restored = d.copy(cvs = d.cvs.map { if (it.id == cvId) v.cv else it })
        save(restored, cvId)
        return restored
    }
}

class CoverLetterStore(dir: File) {
    private val f = File(dir, "coverletters.json")
    fun load(): List<CoverLetter> = if (!f.exists()) emptyList() else try { CoverLetters.decode(f.readText()) } catch (_: Exception) { emptyList() }
    fun save(list: List<CoverLetter>) = atomicWrite(f, CoverLetters.encode(list))
}

/** Photos are copied into private storage and referenced from the profile as an opaque `blob:<name>` id. */
class PhotoStore(private val dir: File) {
    fun file(ref: String): File? = if (ref.startsWith("blob:")) File(dir, ref.removePrefix("blob:") + ".jpg").takeIf { it.exists() } else null
    fun put(bytes: ByteArray): String {
        dir.mkdirs()
        val name = "p" + System.currentTimeMillis()
        File(dir, "$name.jpg").writeBytes(bytes)
        return "blob:$name"
    }
}

class Settings(private val p: SharedPreferences) {
    var uiLang: String
        get() = p.getString("uiLang", null) ?: if (java.util.Locale.getDefault().language == "en") "en" else "ar"
        set(v) = p.edit().putString("uiLang", v).apply()
    /** "system" | "light" | "dark" */
    var theme: String
        get() = p.getString("theme", "system")!!
        set(v) = p.edit().putString("theme", v).apply()
    var onboarded: Boolean
        get() = p.getBoolean("onboarded", false)
        set(v) = p.edit().putBoolean("onboarded", v).apply()
    var websiteAddress: String
        get() = p.getString("site", "https://example.invalid/cv")!!
        set(v) = p.edit().putString("site", v).apply()
    companion object { fun of(ctx: Context) = Settings(ctx.getSharedPreferences("settings", Context.MODE_PRIVATE)) }
}
