package cv.app

import android.content.Context
import android.content.SharedPreferences
import android.util.Base64
import cv.core.AtomicText
import cv.core.Backup
import cv.core.PhotoRef
import cv.core.Codec
import cv.core.CoverLetter
import cv.core.CoverLetters
import cv.core.CvDocument
import cv.core.CvStore
import cv.core.CvVersion
import cv.core.HistoryCodec
import cv.core.TrashedCv
import cv.core.Sync
import cv.core.SyncState
import cv.core.SyncMeta
import cv.core.SyncMetaCodec
import cv.core.VersionLog
import java.io.File
import kotlinx.serialization.builtins.ListSerializer

/** Atomic text write: temp file then rename, so a crash never leaves a half-written document. */
fun atomicWrite(f: File, text: String) = AtomicText.write(f, text)

/** Files in the app's private storage: document.json (profile + CVs) and versions.json (10 per CV). */
class FileCvStore(private val dir: File, private val blocked: Boolean = false, private val clock: () -> Long = { System.currentTimeMillis() }) : CvStore {
    private val generation=CollectionWriteGate.generation(dir)
    internal fun assertCurrent() = synchronized(CollectionWriteGate.lock) {
        if (blocked || File(dir, RestoreJournalV2.PENDING).exists() || generation != CollectionWriteGate.generation(dir))
            throw java.io.IOException("Restore recovery required or stale collection handle")
    }
    private fun requireAccessible()=assertCurrent()
    private val docFile = File(dir, "document.json")
    private val verFile = File(dir, "versions.json")
    private val metaFile = File(dir, "sync.json")
    private val log = VersionLog()
    /** What the files hold right now, so a save can tell what changed without re-reading them. */
    private var lastDoc: CvDocument? = null

    init { synchronized(CollectionWriteGate.lock) {
        if (!blocked && !File(dir, RestoreJournalV2.PENDING).exists() && verFile.exists()) try {
            val list = Codec.json.decodeFromString(ListSerializer(Backup.VersionEntry.serializer()), verFile.readText())
            log.load(list.map { CvVersion(it.id, it.cvId, it.savedAtMillis, it.cv, it.reason) })
        } catch (_: Exception) { /* corrupt history is dropped, never the document */ }
    } }

    override fun load(): CvDocument? = synchronized(CollectionWriteGate.lock) {
        requireAccessible()
        val d = if (!docFile.exists()) null else try { Codec.parseDocument(docFile.readText()) } catch (_: Exception) {
            // keep the unreadable file for recovery and start fresh rather than crash
            docFile.renameTo(File(dir, "document.corrupt.${clock()}.json")); null
        }
        lastDoc = d
        d
    }

    /** When the profile last changed and which CVs were deleted, and when. Read by sync, written by [save]. */
    fun syncMeta(): SyncMeta = synchronized(CollectionWriteGate.lock) {
        requireAccessible()
        if (!metaFile.exists()) SyncMeta() else try {
        SyncMetaCodec.decode(metaFile.readText())
    } catch (_: Exception) {
        SyncMeta() // a corrupt meta file must not take the documents with it; the merge falls back to no history
        }
    }

    private fun writeMeta(m: SyncMeta) { requireAccessible(); atomicWrite(metaFile, SyncMetaCodec.encode(m)) }

    /** The merge writes back what both sides now agree on, so the next tick can tell an edit from a stale copy. */
    fun replaceSyncMeta(m: SyncMeta) = synchronized(CollectionWriteGate.lock) { writeMeta(m) }

    /** Persist explicit user intent before editing/removing the CV. Mere omission in a restored/older
     * document is not authority to delete cloud data. A still-present CV cancels the intent at sync. */
    fun recordExplicitDelete(cvId:String) = synchronized(CollectionWriteGate.lock) {
        requireAccessible()
        val meta=if(metaFile.exists())SyncMetaCodec.decode(metaFile.readText()) else SyncMeta()
        writeMeta(meta.copy(explicitDeleteIds=meta.explicitDeleteIds+cvId))
    }

    /**
     * Apply a merge result exactly as the merge decided it. [save] stamps every CV whose content changed, which is
     * right for a user edit and wrong here: a copy pulled from another device would come back as a local edit with
     * this device's clock, and the next tick would push it straight back. This writes the merged document with the
     * timestamps it arrived with, plus the versions and the base the merge produced.
     */
    fun applyMerged(merged: SyncState) = synchronized(CollectionWriteGate.lock) {
        requireAccessible()
        atomicWrite(docFile, Codec.encodeDocument(merged.document))
        lastDoc = merged.document
        replaceVersions(merged.versions)
        replaceSyncMeta(SyncMeta(merged.profileChangedAt, merged.deletedAt, merged.base, merged.explicitDeleteIds, merged.agreedCvDigests, merged.agreedProfileDigest))
    }

    override fun save(doc: CvDocument, changedCvId: String?):Unit = synchronized(CollectionWriteGate.lock) {
        requireAccessible()
        val now = clock()
        // changedCvId requests a VERSION, not the complete set of changed CVs. Ordinary autosave passes null.
        // Compare content with disk, ignoring timestamps absent from the view model's editing snapshot.
        val previous = lastDoc ?: load()
        val priorById = previous?.cvs?.associateBy { it.id }.orEmpty()
        val stamped = doc.copy(cvs = doc.cvs.map { cv ->
            val prior = priorById[cv.id]
            when {
                prior == null || cv.copy(updatedAtMillis = null) != prior.copy(updatedAtMillis = null) -> {
                    // Strictly newer than the copy it replaces. A save that lands on the same millisecond as the last
                    // one - a clock that does not move, or one that steps back - would otherwise read as "not edited"
                    // to the next merge, and the other device's copy would quietly replace the person's edit.
                    val was = prior?.updatedAtMillis
                    cv.copy(updatedAtMillis = if (was == null || now > was) now else was + 1)
                }
                else -> cv.copy(updatedAtMillis = prior.updatedAtMillis)
            }
        })
        if (previous != null) {
            val ids = stamped.cvs.map { it.id }.toSet()
            val before = syncMeta()
            var meta = before
            val gone = previous.cvs.map { it.id }.toSet() - ids
            if (gone.isNotEmpty()) meta = meta.copy(deletedAt = meta.deletedAt + gone.associateWith { now })
            if (meta.deletedAt.keys.any { it in ids }) meta = meta.copy(deletedAt = meta.deletedAt.filterKeys { it !in ids })
            if(meta.explicitDeleteIds.any { it in ids })meta=meta.copy(explicitDeleteIds=meta.explicitDeleteIds-ids)
            if (previous.profile != stamped.profile) meta = meta.copy(profileChangedAt = now)
            if (meta != before) writeMeta(meta)
        }
        atomicWrite(docFile, Codec.encodeDocument(stamped))
        lastDoc = stamped
        if (changedCvId != null) stamped.cvs.firstOrNull { it.id == changedCvId }?.let {
            if (log.record(it, now) != null) writeVersions()
        }
    }

    private fun writeVersions() {
        requireAccessible()
        val entries = log.all().map { Backup.VersionEntry(it.id, it.cvId, it.savedAtMillis, it.cv, it.reason) }
        atomicWrite(verFile, Codec.stringify(Codec.json.encodeToJsonElement(ListSerializer(Backup.VersionEntry.serializer()), entries), 1))
    }

    override fun versions(cvId: String): List<CvVersion> = synchronized(CollectionWriteGate.lock) { requireAccessible(); log.list(cvId) }
    fun allVersions(): List<CvVersion> = synchronized(CollectionWriteGate.lock) { requireAccessible(); log.all() }
    fun replaceVersions(v: List<CvVersion>) = synchronized(CollectionWriteGate.lock) { requireAccessible(); log.load(v); writeVersions() }

    /** All four backup files change together; caller holds the collection/writer lock.
     * No current store memory mutation until the journal commits. Caller reopens this store after success. */
    internal fun restoreTransaction(doc: CvDocument, versions: List<CvVersion>, fault: RestoreJournalV2.Fault = RestoreJournalV2.NONE) = synchronized(CollectionWriteGate.lock) {
        requireAccessible()
        if (!dir.isDirectory && !dir.mkdirs()) throw java.io.IOException("Cannot open collection")
        val stage = File(dir, ".cv-restore-stage-" + java.util.UUID.randomUUID())
        if (!stage.mkdir()) throw java.io.IOException("Cannot stage restore")
        try {
            for (name in RestoreJournalV2.FILES.filter { it != cv.core.Draft.FILE }) {
                val from = File(dir, name)
                if (from.exists()) {
                    if (!from.isFile) throw java.io.IOException("Invalid collection file")
                    from.copyTo(File(stage, name), overwrite = false)
                }
            }
            // Refuse malformed old sync metadata rather than silently discarding deletion/timestamp history.
            val originalMeta=File(stage,"sync.json")
            if(originalMeta.exists()) try { SyncMetaCodec.decode(originalMeta.readText()) } catch(e:Exception) { throw java.io.IOException("Invalid sync metadata",e) }
            val staging = FileCvStore(stage, clock = clock)
            staging.save(doc, null) // existing stamp/metadata semantics, but only in staging
            staging.replaceVersions(versions)
            val verifier=FileCvStore(stage,clock=clock)
            val persisted = verifier.load() ?: throw java.io.IOException("Stage unreadable")
            if (persisted.cvs.map { it.copy(updatedAtMillis=null) } != doc.cvs.map { it.copy(updatedAtMillis=null) }
                || persisted.profile != doc.profile || verifier.allVersions()!=staging.allVersions()
                || verifier.syncMeta()!=staging.syncMeta())
                throw java.io.IOException("Stage validation failed")
            RestoreJournalV2.commit(dir, stage, fault)
            CollectionWriteGate.invalidate(dir)
        } finally {
            // Exact generated flat directory; each file belongs only to this attempt.
            stage.listFiles()?.forEach { if (it.isFile) it.delete() }
            stage.delete()
        }
    }

    /** Delete/restore is a private collection transaction, including the recoverable trash and explicit
     * sync intent. Operates on latest UI snapshot, which caller first preserves in draft.json if unsaved.
     * Until the single journal commits, neither in-memory document nor in-memory trash may change. */
    internal fun trashTransaction(before:CvDocument, cvId:String, restore:Boolean,
        fault:RestoreJournalV2.Fault=RestoreJournalV2.NONE) = synchronized(CollectionWriteGate.lock) {
        requireAccessible()
        if(!dir.isDirectory&&!dir.mkdirs())throw java.io.IOException("Cannot open collection")
        val stage=File(dir,".cv-restore-stage-"+java.util.UUID.randomUUID())
        if(!stage.mkdir())throw java.io.IOException("Cannot stage history operation")
        try{
            val originalTrash=File(dir,"trash.json")
            // Never interpret unreadable trash/history as an empty list and overwrite it.
            val oldTrash=if(originalTrash.exists())HistoryCodec.decodeTrash(originalTrash.readText()) else emptyList()
            require(oldTrash.map { it.id }.distinct().size==oldTrash.size&&oldTrash.all { it.id==it.cv.id }) { "Invalid trash identities" }
            for(name in RestoreJournalV2.FILES.filter { it!=cv.core.Draft.FILE }){
                val source=File(dir,name)
                if(source.exists()){
                    if(!source.isFile)throw java.io.IOException("Invalid collection file")
                    source.copyTo(File(stage,name),overwrite=false)
                }
            }
            val oldDoc=File(stage,"document.json")
            if(oldDoc.exists())Codec.parseDocument(oldDoc.readText())
            val oldMeta=File(stage,"sync.json")
            if(oldMeta.exists())SyncMetaCodec.decode(oldMeta.readText())
            val oldHistory=File(stage,"versions.json")
            if(oldHistory.exists())Codec.json.decodeFromString(ListSerializer(Backup.VersionEntry.serializer()),oldHistory.readText())
            val staging=FileCvStore(stage,clock=clock)
            // Staging latest UI edits gives rollback/commit the current content, not an older disk copy.
            staging.save(before,null)
            val current=requireNotNull(staging.load())
            val now=clock()
            val activeTrash=HistoryCodec.purge(oldTrash,now)
            val nextTrash:List<TrashedCv>
            val next:CvDocument
            val restoredId:String?
            if(restore){
                val entry=activeTrash.singleOrNull { it.id==cvId }?:throw java.io.IOException("Trash item is missing or expired")
                // Original cloud identity stays tombstoned; only a new CV ID can represent restored work.
                val id="cv-"+java.util.UUID.randomUUID().toString()
                check(current.cvs.none { it.id==id })
                next=current.copy(cvs=current.cvs+entry.cv.copy(id=id))
                nextTrash=activeTrash.filter { it.id!=cvId }
                restoredId=id
            }else{
                val cv=current.cvs.singleOrNull { it.id==cvId }?:throw java.io.IOException("CV missing")
                require(current.cvs.size>1) { "At least one CV must remain" }
                // Refuse to replace a recoverable pre-existing trash item silently.
                require(activeTrash.none { it.id==cvId }) { "Conflicting trash entry" }
                next=current.copy(cvs=current.cvs.filter { it.id!=cvId })
                nextTrash=activeTrash+TrashedCv(cvId,now,cv)
                staging.recordExplicitDelete(cvId)
                restoredId=null
            }
            staging.save(next,restoredId)
            // A first local collection may not yet have a versions.json or sync.json; create validated files.
            staging.replaceVersions(staging.allVersions())
            staging.replaceSyncMeta(staging.syncMeta())
            atomicWrite(File(stage,"trash.json"),HistoryCodec.encodeTrash(nextTrash))
            val verifier=FileCvStore(stage,clock=clock)
            val persisted=verifier.load()?:throw java.io.IOException("Stage unreadable")
            if(persisted.profile!=next.profile||persisted.cvs.map { it.copy(updatedAtMillis=null) }!=next.cvs.map { it.copy(updatedAtMillis=null) }
                || verifier.syncMeta()!=staging.syncMeta()||verifier.allVersions()!=staging.allVersions()
                || HistoryCodec.decodeTrash(File(stage,"trash.json").readText())!=nextTrash)
                throw java.io.IOException("Stage validation failed")
            if(!restore&&!verifier.syncMeta().explicitDeleteIds.contains(cvId))throw java.io.IOException("Delete intent missing")
            RestoreJournalV2.commitWithTrash(dir,stage,fault)
            CollectionWriteGate.invalidate(dir)
        }finally{
            stage.listFiles()?.forEach { if(it.isFile)it.delete() }
            stage.delete()
        }
    }

    override fun restore(cvId: String, versionId: Long): CvDocument? = synchronized(CollectionWriteGate.lock) {
        val d = load() ?: return@synchronized null
        val v = log.get(cvId, versionId) ?: return@synchronized null
        val restored = d.copy(cvs = d.cvs.map { if (it.id == cvId) v.cv else it })
        save(restored, cvId)
        restored
    }
}

class CoverLetterStore(dir: File) {
    private val f = File(dir, "coverletters.json")
    fun load(): List<CoverLetter> = if (!f.exists()) emptyList() else try { CoverLetters.decode(f.readText()) } catch (_: Exception) { emptyList() }
    fun save(list: List<CoverLetter>) = atomicWrite(f, CoverLetters.encode(list))
}

/** Photos are copied into private storage and referenced from the profile as an opaque `blob:<name>` id. */
class PhotoStore(private val dir: File) {
    fun file(ref: String): File? {
        if (!ref.startsWith("blob:")) return null
        val name = ref.removePrefix("blob:")
        if (!name.matches(Regex("p[0-9]+(?:-[0-9a-f-]+)?"))) return null
        val f = File(dir, "$name.jpg")
        return f.takeIf { it.isFile && it.canonicalFile.parentFile == dir.canonicalFile }
    }

    /**
     * The photo's bytes, from either shape: a `data:` URL that travels inside the document (the shape the web app writes
     * and the one this app now writes), or a `blob:` reference into this store. A reference that names no file on this
     * device returns null rather than a broken picture.
     */
    fun bytes(ref: String): ByteArray? {
        val data = PhotoRef.parseDataUrl(ref)
        if (data != null) return runCatching { Base64.decode(data.second, Base64.DEFAULT) }.getOrNull()
        return file(ref)?.let { f -> runCatching { f.readBytes() }.getOrNull() }
    }
    fun put(bytes: ByteArray): String {
        dir.mkdirs()
        val name = "p" + System.currentTimeMillis() + "-" + java.util.UUID.randomUUID()
        File(dir, "$name.jpg").writeBytes(bytes)
        return "blob:$name"
    }
}

class Settings(private val p: SharedPreferences) {
    var uiLang: String
        get() = p.getString("uiLang", null) ?: if (java.util.Locale.getDefault().language == "ar") "ar" else "en"
        set(v) = p.edit().putString("uiLang", v).apply()
    /** "system" | "light" | "dark" */
    var theme: String
        get() = p.getString("theme", "system")!!
        set(v) = p.edit().putString("theme", v).apply()
    var onboarded: Boolean
        get() = p.getBoolean("onboarded", false)
        set(v) = p.edit().putBoolean("onboarded", v).apply()
    var websiteAddress: String
        get() = WebsiteLink.effective(p.getString("site", null))
        set(v) = p.edit().putString("site", v).apply()
    companion object { fun of(ctx: Context) = Settings(ctx.getSharedPreferences("settings", Context.MODE_PRIVATE)) }
}
