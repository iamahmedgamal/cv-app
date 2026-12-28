package cv.app

import android.app.Application
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import android.util.Base64
import app.cv.pdf.FontPack
import cv.core.PhotoMigration
import cv.core.Backup
import cv.core.CoverLetter
import cv.core.CoverLetters
import cv.core.CvDocument
import cv.core.CvView
import cv.core.CvVersion
import cv.core.Edit
import cv.core.HistoryCodec
import cv.core.RemoteStore
import cv.core.SyncEngine
import cv.core.SyncOwnership
import cv.core.SyncState
import cv.core.NamedSnapshot
import cv.core.TrashedCv
import cv.core.UndoStack
import cv.core.Looks
import cv.core.RenderSnapshot
import cv.core.Resolver
import cv.core.LayoutVersion
import cv.core.VersionedResolver
import cv.core.ResolvedCv
import cv.core.SchemaInfo
import java.io.File
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch
import kotlinx.coroutines.cancel
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import cv.core.AccountController
import cv.core.AccountState
import cv.core.PdfOptions
import kotlinx.coroutines.withContext
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.doubleOrNull
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive

enum class SaveState { IDLE, SAVING, SAVED, FAILED }
internal enum class CloudSyncState { IDLE, PENDING, SYNCING, SYNCED, RETRY, CONFLICT }

class AppViewModel(app: Application) : AndroidViewModel(app) {
    val strings = UiStrings(app)
    private val tokensJson = app.assets.open("contract/tokens.json").bufferedReader().use { it.readText() }
    val tokens: Tokens = Tokens.parse(tokensJson)
    val settings = Settings.of(app)
    /** Which local collection is being read, and the order a session change happens in. Guest until a session says otherwise. */
    private val collections = SessionCollections(LocalCollectionRouter(app.filesDir),writerToken=Any())
    private val deletionRecovery = DeletionRecovery(app.filesDir)
    private val _recoveryRequired = MutableStateFlow(collections.recoveryRequired)
    val recoveryRequired: StateFlow<Boolean> = _recoveryRequired.asStateFlow()
    @Volatile private var verifiedSessionUid: String? = null
    private val root: File get() = collections.root
    val store: FileCvStore get() = collections.cvs
    private val coverStore: CoverLetterStore get() = collections.covers
    val photos: PhotoStore get() = collections.photos

    private fun knownNativeLayouts(d:CvDocument)=if(BuildConfig.CV_VERSIONED_EXPORT)
        VersionedResolver.normalizeWorkspace(d,BuildConfig.CV_OFFLINE_LAB||collections.uid==null) else d
    /** New view explicitly constructed by this native app; never guesses origin of other account CVs. */
    internal fun pinNewNativeLayout(d:CvDocument,cvId:String)=if(BuildConfig.CV_VERSIONED_EXPORT)
        VersionedResolver.pinNewNativeView(d,cvId)else d
    private fun emptyCollection() = Edit.emptyDocument(settings.uiLang, strings.get(settings.uiLang, "ui.home.firstCvName")).let {
        if(BuildConfig.CV_VERSIONED_EXPORT)VersionedResolver.pinNativeLocal(it)else it
    }
    private val _doc = MutableStateFlow(knownNativeLayouts(if (collections.recoveryRequired) emptyCollection() else store.load() ?: emptyCollection()))
    val doc: StateFlow<CvDocument> = _doc.asStateFlow()
    private val _save = MutableStateFlow(SaveState.IDLE)
    val saveState: StateFlow<SaveState> = _save.asStateFlow()
    private val _covers = MutableStateFlow(if(collections.recoveryRequired) emptyList() else coverStore.load())
    val covers: StateFlow<List<CoverLetter>> = _covers.asStateFlow()
    private val _uiLang = MutableStateFlow(settings.uiLang)
    val uiLang: StateFlow<String> = _uiLang.asStateFlow()
    private val _theme = MutableStateFlow(settings.theme)
    val theme: StateFlow<String> = _theme.asStateFlow()
    /** CVs for which the user turned on "fit to one page". In memory only; the export uses it. */
    private val _fitOn = MutableStateFlow<Set<String>>(emptySet())
    val fitOn: StateFlow<Set<String>> = _fitOn.asStateFlow()
    fun setFit(cvId: String, on: Boolean) { _fitOn.value = if (on) _fitOn.value + cvId else _fitOn.value - cvId }

    /** Last measured page count per CV (set by the preview's fit measurement), used by the Check mode PAGE_COUNT rule. */
    private val _pages = MutableStateFlow<Map<String, Int>>(emptyMap())
    val pages: StateFlow<Map<String, Int>> = _pages.asStateFlow()
    fun setPages(cvId: String, n: Int) { if (_pages.value[cvId] != n) _pages.value = _pages.value + (cvId to n) }

    /** One engine measurement, counters only: the PDF bytes are released as soon as they are read. */
    sealed interface MeasureState {
        object Busy : MeasureState
        class Done(val pageCount: Int, val fitLevel: Int, val fitReached: Boolean, val uncovered: List<String>, val photoDropped: Boolean = false, val photoDroppedReason: String? = null) : MeasureState
        class Unavailable(val why: String) : MeasureState
        object Failed : MeasureState
    }

    private val _measure = MutableStateFlow<Map<String, MeasureState>>(emptyMap())
    val measure: StateFlow<Map<String, MeasureState>> = _measure.asStateFlow()
    private val measureKey = HashMap<String, String>()
    private val measureLock = Mutex()
    private val preparedPdf = PreparedPdfSlot()
    internal fun pdfExportStamp(cvId: String) = PdfExportStamp(cvId, sessionEpoch, draftRevision, cvId in _fitOn.value)
    internal fun stagePdf(stamp: PdfExportStamp, rendered: cv.core.PdfResult) = preparedPdf.stage(stamp, pdfExportStamp(stamp.cvId), rendered)
    internal fun hasPreparedPdf(cvId: String) = preparedPdf.hasPending(pdfExportStamp(cvId))
    internal fun takePreparedPdf(cvId: String) = preparedPdf.take(pdfExportStamp(cvId))
    internal fun cancelPreparedPdf() = preparedPdf.clear()


    /**
     * Measure [cvId] once per (document, fit switch) and share the answer: the preview's FitPanel and the hidden-pane
     * PageMeasure both call this, so one document change is one engine compile, not two. Only the counters survive the
     * call - the PDF bytes are dropped immediately, which is what keeps a two-page render from doubling its footprint.
     * A native failure is caught as Throwable, not Exception: an OutOfMemoryError is an Error, and the old code let it
     * through and took the whole app down with no message. A failure now becomes a state the screens can show.
     */
    suspend fun measure(cvId: String) {
        val epoch = sessionEpoch
        val on = cvId in _fitOn.value
        val key = try { "$on|" + resolved(cvId).hashCode() } catch (t: Throwable) { setMeasure(cvId, MeasureState.Failed); return }
        if (measureKey[cvId] == key && _measure.value[cvId] is MeasureState.Done) return
        measureLock.withLock {
            if (measureKey[cvId] == key && _measure.value[cvId] is MeasureState.Done) return
            setMeasure(cvId, MeasureState.Busy)
            val state: MeasureState = try {
                val r = withContext(Dispatchers.Default) {
                    Engines.pdf.renderPdf(resolved(cvId), PdfOptions(if (on) "auto" else "none", 1))
                }
                MeasureState.Done(r.pageCount, r.fitLevel, r.fitReached, r.uncoveredChars, r.photoDropped, r.photoDroppedReason)
            } catch (e: app.cv.pdf.PdfUnavailableException) {
                MeasureState.Unavailable(e.message ?: "")
            } catch (c: kotlinx.coroutines.CancellationException) {
                throw c
            } catch (t: Throwable) {
                MeasureState.Failed
            }
            if (epoch != sessionEpoch) return@withLock
            measureKey[cvId] = key
            setMeasure(cvId, state)
            if (state is MeasureState.Done) {
                setPages(cvId, state.pageCount)
                // the snapshot records the level it was computed at, so a change of level rewrites it: an export must never
                // recompute a fit level for a document that already has one stored
                val cv = _doc.value.cvs.firstOrNull { it.id == cvId }
                if (cv != null && RenderSnapshot.levelOf(cv.render) != state.fitLevel) {
                    val block = snapshotFor(cv, state.fitLevel)
                    if (block != null) {
                        writeWithoutUndo(_doc.value.copy(cvs = _doc.value.cvs.map { if (it.id == cvId) it.copy(render = block) else it }), cvId)
                        // Writing the block changed the document, so the key this measurement was made under is already
                        // stale: without this line the second call site (the hidden page counter asking about the same
                        // edit) sees a different key and compiles the document a second time. MeasureTest measured it.
                        measureKey[cvId] = try { "$on|" + resolved(cvId).hashCode() } catch (t: Throwable) { key }
                    }
                }
            }
        }
    }

    private fun setMeasure(cvId: String, s: MeasureState) { _measure.value = _measure.value + (cvId to s) }

    private val _versionsTick = MutableStateFlow(0)
    val versionsTick: StateFlow<Int> = _versionsTick.asStateFlow()

    private var saveJob: Job? = null
    private val persistenceLock = CollectionWriteGate.lock
    @Volatile private var sessionEpoch = 0L
    @Volatile private var draftRevision = 0L
    private var persistedRevision = 0L
    @Volatile private var snapRevision = 0L
    @Volatile private var coverRevision = 0L
    private val lastSnapshot = HashMap<String, Long>()
    private val dirtyCvs = LinkedHashSet<String>()

    // ---- undo/redo (200 steps), typing within 1.2 s stays one step
    private val undo = UndoStack(_doc.value)
    private var lastEditAt = 0L
    private val _undoTick = MutableStateFlow(0)
    val canUndo: StateFlow<Boolean> get() = _canUndo.asStateFlow()
    private val _canUndo = MutableStateFlow(false)
    private val _canRedo = MutableStateFlow(false)
    val canRedo: StateFlow<Boolean> = _canRedo.asStateFlow()
    private fun undoFlags() { _canUndo.value = undo.canUndo; _canRedo.value = undo.canRedo }
    fun undoEdit() { if (!undo.canUndo) return; applyHistory(undo.undo()) }
    fun redoEdit() { if (!undo.canRedo) return; applyHistory(undo.redo()) }
    private fun applyHistory(d: CvDocument) = synchronized(persistenceLock) {
        if(!currentWriter()) return
        val safe=knownNativeLayouts(d)
        _doc.value = safe; lastEditAt = 0L; undoFlags(); writeDraft(safe)
        d.cvs.forEach { dirtyCvs.add(it.id) }
        scheduleSave()
    }

    // ---- crash recovery: the latest state is also written at once to draft.json; the debounced save removes it
    private fun writeDraft(d: CvDocument) {
        val target = root
        val epoch = sessionEpoch
        val revision = ++draftRevision
        viewModelScope.launch(Dispatchers.IO) {
            synchronized(persistenceLock) {
                if (epoch == sessionEpoch && revision == draftRevision && revision > persistedRevision && currentWriter()) runCatching { cv.core.Draft.write(target, d) }
            }
        }
    }

    // ---- trash (30 days) and named snapshots, app-only files
    private val trashFile: File get() = File(root, "trash.json")
    private val snapFile: File get() = File(root, "snapshots.json")
    private val _trash = MutableStateFlow(try { if (!collections.recoveryRequired && trashFile.exists()) HistoryCodec.purge(HistoryCodec.decodeTrash(trashFile.readText()), System.currentTimeMillis()) else emptyList() } catch (_: Exception) { emptyList() })
    val trash: StateFlow<List<TrashedCv>> = _trash.asStateFlow()
    private val _snaps = MutableStateFlow(try { if (!collections.recoveryRequired && snapFile.exists()) HistoryCodec.decodeSnapshots(snapFile.readText()) else emptyList() } catch (_: Exception) { emptyList() })
    val snapshots: StateFlow<List<NamedSnapshot>> = _snaps.asStateFlow()
    private fun persistSnaps() {
        val l = _snaps.value; val target = snapFile; val epoch = sessionEpoch; val rev = ++snapRevision
        viewModelScope.launch(Dispatchers.IO) { synchronized(persistenceLock) {
            if (epoch == sessionEpoch && rev == snapRevision && currentWriter()) runCatching { atomicWrite(target, HistoryCodec.encodeSnapshots(l)) }
        } }
    }

    // No asynchronous trash removal or cloud-delete intent may precede a durable recoverable copy.
    fun deleteCv(cvId: String) { changeTrash(cvId,false) }
    fun restoreFromTrash(cvId: String) { changeTrash(cvId,true) }
    private fun changeTrash(cvId:String,restore:Boolean):Unit=synchronized(persistenceLock) {
        if(!currentWriter())return
        if(!restore&&(_doc.value.cvs.size<=1||_doc.value.cvs.none { it.id==cvId }))return
        if(restore&&HistoryCodec.purge(_trash.value,System.currentTimeMillis()).none { it.id==cvId })return
        try{
            // Recovery rolls back to this exact latest draft even if its ordinary autosave has not run.
            if(needsSessionFlush(draftRevision,persistedRevision))cv.core.Draft.write(root,_doc.value)
            // The collection generation will change; flush other pending local edits before invalidating callbacks.
            if(coverRevision>0)coverStore.save(_covers.value)
            if(snapRevision>0)atomicWrite(snapFile,HistoryCodec.encodeSnapshots(_snaps.value))
            store.trashTransaction(_doc.value,cvId,restore)
        }catch(_:Exception){
            if(File(root,RestoreJournalV2.PENDING).exists())blockStorage() else _save.value=SaveState.FAILED
            return
        }
        // Commit succeeded. Reopen under the same lease; stale editor, sync and draft completions cannot apply.
        saveJob?.cancel(); cancelAutoSyncLocked(); sessionEpoch++
        if(!collections.reopen()){blockStorage();return}
        loadCurrentCollection()
        if(!_recoveryRequired.value) { _save.value=SaveState.SAVED; syncInBackground(verifiedSessionUid) }
    }
    fun takeSnapshot(cvId: String, name: String) {
        val cv = _doc.value.cvs.firstOrNull { it.id == cvId } ?: return
        val now = System.currentTimeMillis()
        _snaps.value = (_snaps.value + NamedSnapshot(now, cvId, name.trim(), now, cv)); persistSnaps()
    }
    fun restoreSnapshot(id: Long) {
        val s = _snaps.value.firstOrNull { it.id == id } ?: return
        edit(s.cvId) { d -> if (d.cvs.any { it.id == s.cvId }) d.copy(cvs = d.cvs.map { if (it.id == s.cvId) s.cv else it }) else d.copy(cvs = d.cvs + s.cv) }
    }
    fun deleteSnapshot(id: Long) { _snaps.value = _snaps.value.filter { it.id != id }; persistSnaps() }

    init {
        // recover an unsaved draft left by a crash or kill within the autosave debounce
        if (!collections.recoveryRequired) {
            try { recoverDraft(); migratePhoto() } catch (_: Exception) { blockStorage() }
        }
        // A first launch shows a placeholder CV but does not write it: the store stays empty until the person edits
        // something. A saved placeholder is a CV this device claims to own, and every install creates its first CV
        // with the same id ("cv1"), so on a first sync the placeholder would meet the account's own first CV under
        // that id, neither side would look changed, and the account's CV would never appear. An empty store is an
        // empty document - the same rule the sync helper already follows.
    }

    /**
     * A photo saved before the document carried its own bytes is rewritten once, in place, as a data: URL. A reference
     * that cannot be read is left exactly as it is, so the photo keeps printing on this device and nothing is deleted:
     * every failure here lands on the state we were already in.
     */
    private fun recoverDraft() {
        val draft = File(root, cv.core.Draft.FILE)
        if (!draft.exists()) return
        if (!draft.isFile) throw java.io.IOException("Draft recovery required")
        val value = cv.core.Codec.parseDocument(draft.readText(Charsets.UTF_8))
        val persisted = store.load()
        if (value != persisted) store.save(value, null)
        if (!draft.delete()) throw java.io.IOException("Could not retire recovered draft")
        _doc.value = knownNativeLayouts(store.load() ?: value)
    }

    private fun currentWriter():Boolean {
        if(_recoveryRequired.value)return false
        return try { store.assertCurrent(); true } catch(_:java.io.IOException){blockStorage();false}
    }
    override fun onCleared() {
        synchronized(persistenceLock) {
            // Release collection only after an unsaved local edit is safely handed to the next process/session.
            if(currentWriter() && needsSessionFlush(draftRevision,persistedRevision)) {
                runCatching { cv.core.Draft.write(root,_doc.value) }
            }
            cancelAutoSyncLocked()
            collections.close()
        }
        super.onCleared()
    }

    private fun blockStorage() {
        collections.requireRecovery()
        _recoveryRequired.value = true
        _save.value = SaveState.FAILED
    }

    private fun migratePhoto() {
        val ref = _doc.value.profile.personal.photo ?: return
        if (!PhotoMigration.needsConverting(ref)) return
        val next = PhotoMigration.portable(ref, { r -> photos.bytes(r) }, { Base64.encodeToString(it, Base64.NO_WRAP) }) ?: return
        val updated = Edit.setPersonalString(_doc.value, "photo", next)
        _doc.value = updated
        store.save(updated, null)
    }

    fun t(key: String, vararg args: Any) = strings.get(_uiLang.value, key, *args)
    fun dirOf(code: String) = strings.locales.firstOrNull { it.code == code }?.dir ?: "ltr"

    /** Apply an edit: state updates at once, disk write is debounced (autosave), a version snapshot is taken at most every 2 minutes per CV. */
    /**
     * A verified session changed. The flush into the collection being left is the seam's job; reloading everything
     * this view model read from the old collection is this method's job, or the previous collection's document stays
     * on screen under the new session.
     */
    /**
     * Follow an account controller. A verified uid moves the collection; anything else returns to guest. Signing out
     * is a session change like any other, and the account's document must leave the screen rather than stay under a
     * guest header.
     */
    fun observeSessions(controller: AccountController): () -> Unit =
        controller.observe { state ->
            // Unknown is not a session either: it means the app is still asking, and guest is what it reads until an
            // account is verified. Only a SignedIn state may open an account's collection.
            onSession((state as? AccountState.SignedIn)?.account?.id)
        }

    fun onSession(verifiedUid: String?) {
        synchronized(persistenceLock) {
            verifiedSessionUid = verifiedUid
            val routeUid = verifiedUid?.takeUnless { deletionRecovery.pending(it) }
            if (routeUid == collections.uid) return
            saveJob?.cancel()
            cancelAutoSyncLocked()
            sessionEpoch++
            try {
                collections.switchTo(routeUid) { left ->
                    if (needsSessionFlush(draftRevision, persistedRevision)) {
                        // The last uncommitted edit is durable before touching the stored document.
                        cv.core.Draft.write(root,_doc.value)
                        left.save(_doc.value, null)
                        cv.core.Draft.clear(root)
                    }
                    if (coverRevision > 0) coverStore.save(_covers.value)
                    if (snapRevision > 0) atomicWrite(snapFile, HistoryCodec.encodeSnapshots(_snaps.value))
                }
            } catch (_: Exception) {
                // A failed outgoing flush leaves the old collection and memory intact, but never displays it under a new UID.
                _recoveryRequired.value=true; _save.value=SaveState.FAILED
                return
            }
            loadCurrentCollection()
        }
    }

    private fun loadCurrentCollection() {
        draftRevision = 0; persistedRevision = 0; snapRevision = 0; coverRevision = 0
        _recoveryRequired.value=collections.recoveryRequired
        if(collections.recoveryRequired) {
            _doc.value=knownNativeLayouts(emptyCollection());_covers.value=emptyList();_trash.value=emptyList();_snaps.value=emptyList()
        } else try {
            _doc.value = knownNativeLayouts(store.load() ?: emptyCollection())
            recoverDraft()
            _covers.value = coverStore.load()
            _trash.value = runCatching { if (trashFile.exists()) HistoryCodec.purge(HistoryCodec.decodeTrash(trashFile.readText()), System.currentTimeMillis()) else emptyList() }.getOrDefault(emptyList())
            _snaps.value = runCatching { if (snapFile.exists()) HistoryCodec.decodeSnapshots(snapFile.readText()) else emptyList() }.getOrDefault(emptyList())
        } catch (_: Exception) { blockStorage() }
        undo.reset(_doc.value); undoFlags(); lastEditAt = 0
        dirtyCvs.clear(); lastSnapshot.clear(); _fitOn.value = emptySet(); _pages.value = emptyMap(); _measure.value = emptyMap(); measureKey.clear()
        _versionsTick.value++; _save.value = if(_recoveryRequired.value) SaveState.FAILED else SaveState.IDLE
    }

    fun retryStorageRecovery() = synchronized(persistenceLock) {
        val routeUid=verifiedSessionUid?.takeUnless { deletionRecovery.pending(it) }
        if (routeUid!=collections.uid) onSession(verifiedSessionUid)
        else if(collections.recoveryRequired) {
            if(collections.reopen()) { cancelAutoSyncLocked(); sessionEpoch++; loadCurrentCollection(); syncInBackground(verifiedSessionUid) }
        } else if(_recoveryRequired.value) {
            // A session flush did not finish, and the user returned to that same identity.
            _recoveryRequired.value=false
            if(needsSessionFlush(draftRevision,persistedRevision)) scheduleSave()
        }
    }

    fun edit(changedCv: String? = null, f: (CvDocument) -> CvDocument): Unit = synchronized(persistenceLock) {
        if (!currentWriter()) return
        val before = _doc.value
        val next = knownNativeLayouts(f(before))
        val now = System.currentTimeMillis()
        if (now - lastEditAt > 1200) undo.push(next) else undo.replaceCurrent(next)
        lastEditAt = now; undoFlags()
        _doc.value = next
        if (changedCv != null) dirtyCvs.add(changedCv)
        writeDraft(next)
        scheduleSave()
        // A style change is one gesture and one undo step, but it also changes what the document renders with, so the block
        // it invalidates is rewritten here without a second undo step. Without this, a document that already has a block
        // keeps its old margins, accent, size, page or direction, and the moment the template reads the block the control
        // stops moving the page with nothing on screen to explain it.
        if (changedCv != null) restyleBlock(before, next, changedCv)
    }

    /** A reviewed voice item cannot cross account/session boundaries or race a changed CV.
     * Durably journal the complete new document before updating UI; never publish partial fields. */
    internal data class VoiceDraftStamp(val epoch:Long,val revision:Long,val uid:String?,val document:CvDocument)
    internal fun voiceDraftStamp():VoiceDraftStamp? = synchronized(persistenceLock) {
        if(!currentWriter())null else VoiceDraftStamp(sessionEpoch,draftRevision,collections.uid,_doc.value)
    }
    internal suspend fun commitVoiceDraft(stamp:VoiceDraftStamp,kind:String,locale:String,values:Map<String,String>,confirmed:Boolean,cvId:String?,sectionId:String?):Boolean = withContext(Dispatchers.IO) {
        synchronized(persistenceLock) {
            if(!currentWriter()||sessionEpoch!=stamp.epoch||draftRevision!=stamp.revision||collections.uid!=stamp.uid||_doc.value!=stamp.document)return@synchronized false
            val raw=VoiceDraftRules.addReviewed(stamp.document,kind,locale,values,confirmed,cvId,sectionId)?:return@synchronized false
            val next=knownNativeLayouts(raw)
            try { cv.core.Draft.write(root,next) } catch(_:Exception){ _save.value=SaveState.FAILED;return@synchronized false }
            // Previous asynchronous writer revisions are obsolete after this journal commit.
            draftRevision++
            undo.push(next);lastEditAt=0L;undoFlags()
            _doc.value=next
            for(view in next.cvs)if(stamp.document.cvs.firstOrNull{it.id==view.id}!=view)dirtyCvs.add(view.id)
            scheduleSave()
            true
        }
    }

    /** The document values a render block is derived from, apart from the fit level, which the measurement owns. */
    private fun blockInputs(cv: CvView): List<Any?> = listOf(
        cv.templateId, cv.page, cv.locale,
        cv.style?.get("margins"), cv.style?.get("accent"), cv.style?.get("fontSizeScale"), cv.style?.get("layoutVersion"), cv.style?.get("variant"),
    )

    /**
     * Rewrite the block after an edit that changed what it is derived from, at the level it already records, without an
     * undo step (same shape as the fit-level rewrite in [measure]). A document with no block is left alone: the template
     * is its fallback and stays so.
     */
    private fun restyleBlock(before: CvDocument, after: CvDocument, cvId: String) {
        val b = before.cvs.firstOrNull { it.id == cvId } ?: return
        val a = after.cvs.firstOrNull { it.id == cvId } ?: return
        if (a.render == null || blockInputs(b) == blockInputs(a)) return
        val level = RenderSnapshot.levelOf(a.render) ?: 0
        // Deriving the block is resolver work plus JSON, and it ran on the caller's thread, which for a style gesture is the
        // main thread: the frame could not be drawn until it finished. It runs on a background dispatcher here.
        //
        // The guards are the part that matters. The derivation takes long enough for another edit to land while it runs, so
        // two things are checked before the write. The values the block is derived from must be unchanged, or the block is
        // about a document that no longer exists. And the undo entry must still be the one this gesture created: a later
        // edit that started its own step owns the document now, and writing this block into that step would hand the user a
        // document carrying a block derived from a different one the moment they undo. In that case the block is dropped
        // and the gesture's own step keeps the block it had; the next style gesture or fit change derives one for the
        // document as it stands.
        val inputs = blockInputs(a)
        val entry = undo.epoch
        val epoch = sessionEpoch
        viewModelScope.launch {
            val block = withContext(Dispatchers.Default) { snapshotFor(a, level) } ?: return@launch
            val cv = _doc.value.cvs.firstOrNull { it.id == cvId } ?: return@launch
            if (cv.render == null || blockInputs(cv) != inputs) return@launch
            if (block == cv.render) return@launch
            if (undo.epoch != entry || sessionEpoch != epoch) return@launch
            val updated = _doc.value.copy(cvs = _doc.value.cvs.map { if (it.id == cvId) it.copy(render = block) else it })
            // the block belongs to the same gesture, so undo and redo carry the document and its block together: no second
            // step, and a redo can never bring back a document whose block no longer matches its style
            undo.replaceCurrent(updated)
            writeWithoutUndo(updated, cvId)
        }
    }

    /** A write that is not a user edit (the render snapshot follows the measurement), so it must not add an undo step. */
    private fun writeWithoutUndo(next: CvDocument, changedCv: String?) = synchronized(persistenceLock) {
        if(!currentWriter()) return
        _doc.value = next
        if (changedCv != null) dirtyCvs.add(changedCv)
        writeDraft(next)
        scheduleSave()
    }

    private fun scheduleSave() {
        _save.value = SaveState.SAVING
        saveJob?.cancel()
        saveJob = viewModelScope.launch {
            delay(400)
            flushNow()
        }
    }

    private data class SaveTarget(val doc: CvDocument, val store: FileCvStore, val dir: File, val epoch: Long, val revision: Long, val due: List<String>)
    private suspend fun flushNow(queueCloud: Boolean = true) {
        val now = System.currentTimeMillis()
        val pending = synchronized(persistenceLock) {
            SaveTarget(_doc.value, store, root, sessionEpoch, draftRevision, dirtyCvs.filter { now - (lastSnapshot[it] ?: 0L) > 120_000 })
        }
        try {
            val written = withContext(Dispatchers.IO) { synchronized(persistenceLock) {
                if (pending.epoch != sessionEpoch || pending.revision != draftRevision || !currentWriter()) false else {
                    if (pending.revision > 0 || pending.store.load() != null) {
                        pending.store.save(pending.doc, null)
                        pending.due.forEach { pending.store.save(pending.doc, it) }
                        cv.core.Draft.clear(pending.dir)
                    }
                    persistedRevision = pending.revision
                    true
                }
            } }
            synchronized(persistenceLock) {
                if (!written || pending.epoch != sessionEpoch || pending.revision != draftRevision) return
                pending.due.forEach { lastSnapshot[it] = now; dirtyCvs.remove(it) }
                if (pending.due.isNotEmpty()) _versionsTick.value++
                _save.value = SaveState.SAVED
                if (queueCloud) syncInBackground(verifiedSessionUid)
            }
        } catch (e: kotlinx.coroutines.CancellationException) { throw e }
        catch (e: Exception) { if (pending.epoch == sessionEpoch) _save.value = SaveState.FAILED }
    }

    /** Force a version snapshot (called when leaving the editor). */
    fun snapshotNow(cvId: String) {
        val snapshot = _doc.value; val target = store; val epoch = sessionEpoch; val rev = draftRevision
        viewModelScope.launch {
            val written = try { withContext(Dispatchers.IO) { synchronized(persistenceLock) {
                if (epoch != sessionEpoch || rev != draftRevision || !currentWriter()) false else { target.save(snapshot, cvId); true }
            } } } catch (e: kotlinx.coroutines.CancellationException) { throw e }
            catch (e: Exception) { if (epoch == sessionEpoch) _save.value = SaveState.FAILED; false }
            synchronized(persistenceLock) {
                if (written && epoch == sessionEpoch && rev == draftRevision) {
                    lastSnapshot[cvId] = System.currentTimeMillis(); dirtyCvs.remove(cvId); _versionsTick.value++
                    syncInBackground(verifiedSessionUid)
                }
            }
        }
    }

    fun versions(cvId: String): List<CvVersion> = store.versions(cvId)
    fun restoreVersion(cvId: String, id: Long) {
        saveJob?.cancel()
        synchronized(persistenceLock) {
            if(!currentWriter()) return
            val d = store.restore(cvId, id) ?: return
            draftRevision++
            persistedRevision = draftRevision
            cv.core.Draft.clear(root)
            undo.push(d); undoFlags(); lastEditAt = 0L
            _doc.value = d; _versionsTick.value++; _save.value = SaveState.SAVED
            syncInBackground(verifiedSessionUid)
        }
    }

    /**
     * One sync tick against [remote], at the level the app actually runs at: read the store, merge with what the
     * account holds, write the result back and show it. Nothing calls this yet - a real remote needs owner-only rules
     * live on the project before anything leaves the device - so the seam exists here and is proven by tests that drive
     * it with an in-memory transport.
     *
     * [ownership] is the local collection's own record, not the account: login alone never grants an upload, and a
     * guest collection is never relabelled by a session change. When it does not permit the upload this returns false
     * and touches nothing, not the remote and not the screen.
     */
    // Consent follows the verified, isolated account collection, never the old device-global ownership record.
    // Upgraded users give explicit consent again; their legacy metadata and all guest/account files remain untouched.
    private fun currentOwnership(uid: String?): LocalOwnershipStore? =
        uid?.takeIf { !_recoveryRequired.value && it == collections.uid && it == verifiedSessionUid }?.let { LocalOwnershipStore(root) }

    /** The app shell sets this to build the signed-in account's remote store. Null means this build has no transport. */
    var remoteFor: ((String) -> RemoteStore)? = null

    /** True only for the currently verified account's own, explicitly claimed collection. Corruption fails closed. */
    fun maySync(uid: String?): Boolean = synchronized(persistenceLock) {
        runCatching { currentOwnership(uid)?.read()?.permitsUpload(uid) == true }.getOrDefault(false)
    }

    /** Explicit consent repairs unreadable metadata in this account's directory, but never adopts guest/another UID. */
    fun enableSync(uid: String): Boolean {
        val claimed = synchronized(persistenceLock) {
            val owner = currentOwnership(uid) ?: return false
            runCatching { owner.claimVerifiedCollection(uid, explicitConsent = true) }.isSuccess
        }
        if (claimed) syncInBackground(uid)
        return claimed
    }

    /** One tick bound to the consent and epoch captured together; a queued tick cannot fall back to guest. */
    suspend fun syncNow(uid: String?): Boolean = syncNowChecked(uid, null)

    private suspend fun syncNowChecked(uid: String?, requiredEpoch: Long?): Boolean {
        val factory = remoteFor ?: return false
        if (uid == null) return false
        val (epoch, consent) = synchronized(persistenceLock) {
            if (requiredEpoch != null && sessionEpoch != requiredEpoch) return false
            val owner = currentOwnership(uid) ?: return false
            val value = runCatching { owner.read() }.getOrNull() ?: return false
            if (!value.permitsUpload(uid)) return false
            sessionEpoch to value
        }
        return syncLock.withLock { syncOnceLocked(factory(uid), uid, consent, expectedEpoch = epoch) }
    }

    private var syncScope: kotlinx.coroutines.CoroutineScope? = null
    private var autoSyncWorker: Job? = null
    private val autoSyncQueue = AutoSyncQueue()
    private val _cloudSync = MutableStateFlow(CloudSyncState.IDLE)
    internal val cloudSync: StateFlow<CloudSyncState> = _cloudSync.asStateFlow()

    private fun cancelAutoSyncLocked() {
        syncScope?.cancel()
        syncScope = null
        autoSyncWorker = null
        autoSyncQueue.invalidateLease()
        _cloudSync.value = CloudSyncState.IDLE
    }

    private fun isSyncAuthorityCurrent(ticket: AutoSyncQueue.Authority): Boolean =
        ticket.epoch == sessionEpoch && verifiedSessionUid == ticket.uid && collections.uid == ticket.uid &&
            remoteFor != null && maySync(ticket.uid)

    // Foreground refresh and durable saves share one queue. A sync's own flush never queues another sync.
    fun resumeSync() = syncInBackground(verifiedSessionUid)

    fun syncInBackground(uid: String?, userRetry: Boolean = false) {
        synchronized(persistenceLock) {
            if (uid == null || remoteFor == null || !maySync(uid)) return
            if (_cloudSync.value == CloudSyncState.CONFLICT && !userRetry) return
            val ticket = AutoSyncQueue.Authority(uid, sessionEpoch)
            autoSyncQueue.request(ticket, android.os.SystemClock.elapsedRealtime())
            if (_cloudSync.value != CloudSyncState.SYNCING) _cloudSync.value = CloudSyncState.PENDING
            if (autoSyncWorker != null) return
            val scope = syncScope ?: kotlinx.coroutines.CoroutineScope(
                kotlinx.coroutines.SupervisorJob() + kotlinx.coroutines.Dispatchers.IO).also { syncScope = it }
            autoSyncWorker = scope.launch(start = kotlinx.coroutines.CoroutineStart.LAZY) { drainAutoSync(ticket) }
            autoSyncWorker?.start()
        }
    }

    private suspend fun drainAutoSync(ticket: AutoSyncQueue.Authority) {
        while (true) {
            val wait = synchronized(persistenceLock) {
                if (!isSyncAuthorityCurrent(ticket)) {
                    if (ticket.epoch == sessionEpoch) autoSyncWorker = null
                    return
                }
                val next = autoSyncQueue.waitMs(ticket, android.os.SystemClock.elapsedRealtime())
                if (next == null) {
                    autoSyncWorker = null
                    return
                }
                next
            }
            if (wait > 0) delay(wait)
            val started = synchronized(persistenceLock) {
                if (!isSyncAuthorityCurrent(ticket)) {
                    if (ticket.epoch == sessionEpoch) autoSyncWorker = null
                    return
                }
                autoSyncQueue.begin(ticket, android.os.SystemClock.elapsedRealtime()).also {
                    if (it) _cloudSync.value = CloudSyncState.SYNCING
                }
            }
            if (!started) continue
            val result = try {
                if (syncNowChecked(ticket.uid, ticket.epoch)) CloudSyncState.SYNCED else CloudSyncState.RETRY
            } catch (c: kotlinx.coroutines.CancellationException) {
                throw c
            } catch (e: Exception) {
                // Firestore Tasks.await can wrap an atomic/CAS conflict in an execution exception.
                val conflict = generateSequence<Throwable>(e) { it.cause }.take(8).any {
                    it is cv.core.NativeSyncConflict || it is cv.core.AccountDeletedException
                }
                if (conflict) CloudSyncState.CONFLICT else CloudSyncState.RETRY
            }
            synchronized(persistenceLock) {
                if (!isSyncAuthorityCurrent(ticket)) {
                    if (ticket.epoch == sessionEpoch) autoSyncWorker = null
                    return
                }
                if (result == CloudSyncState.CONFLICT) autoSyncQueue.discardPending(ticket)
                val queued = autoSyncQueue.waitMs(ticket, android.os.SystemClock.elapsedRealtime()) != null
                _cloudSync.value = if (queued) CloudSyncState.PENDING else result
            }
        }
    }

    /**
     * What deleting the account will destroy, for the confirm screen. Read from this device's copy: it is what the
     * person can see, and it is what the wipe will remove on the server as well.
     */
    fun deletionInventory(): cv.core.DeletionInventory {
        val doc = _doc.value
        val versions = doc.cvs.flatMap { runCatching { store.versions(it.id) }.getOrDefault(emptyList()) }
        return cv.core.AccountDeletion.inventory(
            cv.core.SyncState(doc, versions, profileChangedAt = 0L, deletedAt = emptyMap())
        )
    }

    /**
     * Delete the account's data: the marker first, then every document behind it, then everything of this account on
     * the device. Throws when the network is gone, before anything is destroyed, because a deletion that only half
     * happened is worse than one that did not start. The auth account itself is the controller's job, after this.
     */
    fun deletionPending(uid: String): Boolean = deletionRecovery.pending(uid)
    fun finishAuthDeletion(uid: String, success: Boolean) = deletionRecovery.authFinished(uid, success)

    suspend fun deleteAccount(uid: String): cv.core.WipeResult = syncLock.withLock { deleteAccountLocked(uid) }
    private suspend fun deleteAccountLocked(uid: String): cv.core.WipeResult {
        val (target, epoch) = synchronized(persistenceLock) {
            require(!_recoveryRequired.value && verifiedSessionUid == uid) { "Account session changed or local recovery required" }
            // The destructive cloud + local phase already completed. Retrying is auth-only.
            if (deletionRecovery.pending(uid)) return cv.core.WipeResult(0, 0)
            require(collections.uid == uid) { "Account collection changed" }
            root to sessionEpoch
        }
        val result = withContext(Dispatchers.IO) {
            val factory = remoteFor ?: error("this build has no remote transport")
            val wipe = factory(uid) as? cv.core.AccountWipe ?: error("the transport cannot delete")
            cv.core.AccountDeletion.wipe(wipe, System.currentTimeMillis())
        }
        synchronized(persistenceLock) {
            // The network completed for the captured account, never delete the new session's files.
            if (sessionEpoch == epoch) {
                saveJob?.cancel(); cancelAutoSyncLocked()
                sessionEpoch++
                check(target.deleteRecursively()) { "Could not remove local account data" }
                deletionRecovery.dataWiped(uid)
                collections.switchTo(null) { }
                _doc.value = knownNativeLayouts(store.load() ?: Edit.emptyDocument(settings.uiLang, strings.get(settings.uiLang, "ui.home.firstCvName")))
                _covers.value = coverStore.load()
                _trash.value = runCatching { if (trashFile.exists()) HistoryCodec.decodeTrash(trashFile.readText()) else emptyList() }.getOrDefault(emptyList())
                _snaps.value = runCatching { if (snapFile.exists()) HistoryCodec.decodeSnapshots(snapFile.readText()) else emptyList() }.getOrDefault(emptyList())
                undo.reset(_doc.value); undoFlags(); lastEditAt = 0
                dirtyCvs.clear(); lastSnapshot.clear(); _fitOn.value = emptySet(); _pages.value = emptyMap(); _measure.value = emptyMap(); measureKey.clear()
                draftRevision = 0; persistedRevision = 0; snapRevision = 0; coverRevision = 0
                _save.value = SaveState.SAVED
            } else {
                check(target != root && target.deleteRecursively()) { "Could not remove the deleted account's local data" }
                deletionRecovery.dataWiped(uid)
            }
        }
        return result
    }

    private val syncLock = CollectionWriteGate.syncLock
    suspend fun syncOnce(remote: RemoteStore, authenticatedUid: String?, ownership: SyncOwnership): Boolean =
        syncLock.withLock { syncOnceLocked(remote, authenticatedUid, ownership) }

    private suspend fun syncOnceLocked(remote: RemoteStore, authenticatedUid: String?, ownership: SyncOwnership, expectedEpoch: Long? = null): Boolean {
        if (_recoveryRequired.value || !ownership.permitsUpload(authenticatedUid)) return false
        val epoch = sessionEpoch
        if (expectedEpoch != null && (epoch != expectedEpoch || collections.uid != authenticatedUid)) return false
        val target = store; val revision = draftRevision
        val profile = _doc.value.profile
        if (collections.uid != null && collections.uid != authenticatedUid) return false
        // What the person typed lives in memory until the autosave debounce fires. A merge that read the store first
        // would not see it and would write back a document without it, so the tick flushes before it reads.
        flushNow(queueCloud = false)
        return withContext(Dispatchers.IO) {
            val state = synchronized(persistenceLock) {
                if (epoch != sessionEpoch || revision != draftRevision || persistedRevision!=revision || !currentWriter()) return@withContext false
                val meta = target.syncMeta()
                SyncState(
                // An empty store is an empty document, not a document with one placeholder CV: a placeholder would
                // look like a local edit of whatever CV the account already holds.
                document = target.load() ?: CvDocument(1, profile, emptyList()),
                versions = target.allVersions(),
                profileChangedAt = meta.profileChangedAt,
                deletedAt = meta.deletedAt,
                base = meta.base,
                explicitDeleteIds=meta.explicitDeleteIds,
                agreedCvDigests=meta.agreedCvDigests,
                agreedProfileDigest=meta.agreedProfileDigest,
                )
            }
            val merged = SyncEngine.tick(state, remote)
            synchronized(persistenceLock) {
            if (epoch != sessionEpoch || revision != draftRevision || !currentWriter()) return@withContext false
            target.applyMerged(merged)
            _doc.value = knownNativeLayouts(target.load() ?: _doc.value)
            // The merge replaces the document with something this device did not type. Undoing across that boundary
            // would put a pre-sync copy back on the screen and make the CVs that just arrived from another device look
            // like a local edit of this one - and the next tick would then have to fight the undo. The merged document
            // is the new floor; anything the person typed before it is still in the document, and in its versions.
            undo.reset(_doc.value); undoFlags(); lastEditAt = 0L
            _versionsTick.value++
            _save.value = SaveState.SAVED
            true
            }
        }
    }

    /** Lane F suggestions, loaded lazily per domain from assets/dict. Arabic entries show only while SHOW_UNREVIEWED is true (local builds). */
    val dictionary: cv.core.Dictionary by lazy {
        val am = getApplication<Application>().assets
        cv.core.Dictionary({ d -> try { am.open("dict/$d.json").bufferedReader(Charsets.UTF_8).use { it.readText() } } catch (e: Exception) { null } }, SHOW_UNREVIEWED)
    }
    private val assist: cv.core.assist.Assist by lazy {
        val am = getApplication<Application>().assets
        cv.core.assist.Assist(cv.core.assist.AssistData { n -> am.open("assist/$n").bufferedReader(Charsets.UTF_8).use { it.readText() } })
    }
    private fun docJson(d: CvDocument) = cv.core.Codec.json.encodeToJsonElement(CvDocument.serializer(), d) as kotlinx.serialization.json.JsonObject
    /** Local checks for one CV (lane K engine). [jobText] is used for this call only and is never stored. */
    fun runChecks(cvId: String, jobText: String?): Pair<cv.core.assist.FindingsResult, Map<String, String>> {
        val d = docJson(_doc.value)
        val r = assist.runChecks(d, cvId, _pages.value[cvId], jobText)
        return r to r.findings.mapNotNull { f -> assist.lineText(d, cvId, f.path)?.let { f.id to it } }.toMap()
    }

    private val templateText: String by lazy {
        getApplication<Application>().assets.open("pdf/template.typ").bufferedReader().use { it.readText() }
    }

    private val layoutSources: Map<String,String> by lazy {
        if(BuildConfig.CV_VERSIONED_EXPORT) LayoutVersion.hashes.mapValues{(id,hash)->
            getApplication<Application>().assets.open("$id.typ").bufferedReader().use{it.readText()}.also { source ->
                check(FontPack.sha256(source.toByteArray(Charsets.UTF_8))==hash){"Layout hash mismatch"}
            }
        } else emptyMap()
    }

    private val pageMm: Map<String, Pair<Double, Double>> by lazy {
        val page = kotlinx.serialization.json.Json.parseToJsonElement(tokensJson).jsonObject["page"]?.jsonObject ?: return@lazy emptyMap()
        val out = LinkedHashMap<String, Pair<Double, Double>>()
        for ((k, v) in page) {
            val o = v.jsonObject
            val w = o["w_mm"]?.jsonPrimitive?.doubleOrNull
            val h = o["h_mm"]?.jsonPrimitive?.doubleOrNull
            if (w != null && h != null) out[k] = w to h
        }
        out
    }

    /** The block this CV would render with at [level]; null when the template cannot be read as expected, and then nothing is written. */
    fun snapshotFor(cv: CvView, level: Int): kotlinx.serialization.json.JsonObject? {
        fun styleStr(k: String): String? = (cv.style?.get(k) as? kotlinx.serialization.json.JsonPrimitive)?.contentOrNull
        val route = if(BuildConfig.CV_VERSIONED_EXPORT) VersionedResolver.route(cv) else null
        if(BuildConfig.CV_VERSIONED_EXPORT && route !is LayoutVersion.Route.Selected)return null
        val selected=route as? LayoutVersion.Route.Selected
        val colours=if(selected!=null)LayoutVersion.colours(selected)else tokens.templateColours
        val accent = styleStr("accent") ?: colours[cv.templateId] ?: "#141414"
        val source=if(selected!=null)layoutSources.getValue(selected.version)else templateText
        val scale = styleStr("fontSizeScale")?.toDoubleOrNull() ?: 1.0
        return RenderSnapshot.build(
            templateText = source, lookId = cv.templateId, marginsKey = styleStr("margins") ?: "normal",
            level = level, footer = false, dir = dirOf(cv.locale), fontSizeScale = scale, accent = accent,
            templateHash = selected?.sha256?.take(12) ?: app.cv.pdf.PdfBundle.TEMPLATE_SHA_PREFIX, page = cv.page ?: "A4", pageMm = pageMm, variant=selected?.variant ?: "a",
        )
    }

    /**
     * Apply a look. One undo step, and the document keeps the values it renders with: the snapshot is written here with the
     * fit level this CV is currently measured at, and [measure] rewrites it when that level changes, so the export always
     * renders the stored values and never recomputes them.
     */
    fun applyTemplate(cvId: String, templateId: String) {
        val cv = _doc.value.cvs.firstOrNull { it.id == cvId } ?: return
        val route=if(BuildConfig.CV_VERSIONED_EXPORT)VersionedResolver.route(cv) as? LayoutVersion.Route.Selected else null
        if(BuildConfig.CV_VERSIONED_EXPORT && route==null){
            if(templateId in LayoutVersion.templateIds)edit(cvId){d->d.copy(cvs=d.cvs.map{if(it.id==cvId)it.copy(templateId=templateId,render=null,style=layoutStyle(it,"choice-required","a").let{kotlinx.serialization.json.JsonObject(it.filterKeys{k->k!="variant"})})else it})}
            return
        }
        val style=if(route!=null) layoutStyle(cv,route.version,route.variant) else cv.style
        val next = cv.copy(templateId = templateId, style=style, render=if(route!=null)null else cv.render)
        val block = snapshotFor(next, RenderSnapshot.levelOf(cv.render) ?: 0)
        if(route!=null && block!=null) edit(cvId){d->d.copy(cvs=d.cvs.map{if(it.id==cvId)next.copy(render=block)else it})}
        else if(!BuildConfig.CV_VERSIONED_EXPORT)edit(cvId) { Edit.setTemplate(it, cvId, templateId, block) }
    }

    private fun layoutStyle(cv: CvView, version: String, variant: String) = kotlinx.serialization.json.JsonObject(
        (cv.style ?: kotlinx.serialization.json.JsonObject(emptyMap()))+mapOf("layoutVersion" to kotlinx.serialization.json.JsonPrimitive(version),"variant" to kotlinx.serialization.json.JsonPrimitive(variant))
    )
    fun chooseLayout(cvId:String,version:String,variant:String) {
        if(!BuildConfig.CV_VERSIONED_EXPORT || version !in LayoutVersion.hashes || variant !in setOf("a","b") || (version=="native-legacy"&&variant!="a"))return
        val old=_doc.value.cvs.firstOrNull{it.id==cvId}?:return
        val next=old.copy(style=layoutStyle(old,version,variant),render=null)
        val block=snapshotFor(next,RenderSnapshot.levelOf(old.render)?:0)?:return
        edit(cvId){d->d.copy(cvs=d.cvs.map{if(it.id==cvId)next.copy(render=block)else it})}
    }
    private fun resolveDocument(d:CvDocument,cvId:String):ResolvedCv =
        if(BuildConfig.CV_VERSIONED_EXPORT)VersionedResolver.resolve(d,cvId,strings.locales,strings.catalogs,tokens.templateColours)
        else Resolver.resolve(d,cvId,strings.locales,strings.catalogs,templateColours=tokens.templateColours,templateColoursB=tokens.templateColoursB)
    fun resolved(cvId: String): ResolvedCv = resolveDocument(_doc.value,cvId)

    /** Looks the bundled engine template declares, in declaration order. The picker grows when the template does. */
    val looks: List<String> by lazy {
        Looks.declared(getApplication<Application>().assets.open("pdf/template.typ").bufferedReader().use { it.readText() })
            .ifEmpty { SchemaInfo.templates }
    }

    /** The same looks grouped by family (tokens.templates), families in template declaration order. */
    val lookFamilies: List<Pair<String, List<String>>> by lazy {
        Looks.families(getApplication<Application>().assets.open("pdf/template.typ").bufferedReader().use { it.readText() }, tokensJson)
    }

    /** Resolve [cvId] as it would render in [templateId] (look picker thumbnails). The user's own style picks carry
     *  over; with no accent pick the look's own signature colour applies (contract 1.0.55). Nothing is persisted. */
    fun resolvedAs(cvId: String, templateId: String): ResolvedCv {
        val d = _doc.value
        val patched = d.copy(cvs = d.cvs.map { if (it.id == cvId) {
            val route=if(BuildConfig.CV_VERSIONED_EXPORT)VersionedResolver.route(it) as? LayoutVersion.Route.Selected else null
            it.copy(templateId=templateId,style=if(route!=null)layoutStyle(it,route.version,route.variant)else it.style,render=if(BuildConfig.CV_VERSIONED_EXPORT)null else it.render)
        } else it })
        return resolveDocument(patched, cvId)
    }

    /** Resolve [cvId] as it would render if its language were [locale] (the "your text is in the other language"
     *  check). Nothing is persisted and the stored CV keeps its language. */
    fun resolvedInLocale(cvId: String, locale: String): ResolvedCv {
        val d = _doc.value
        val patched = d.copy(cvs = d.cvs.map { if (it.id == cvId) it.copy(locale = locale) else it })
        return resolveDocument(patched, cvId)
    }

    fun setUiLang(code: String) { settings.uiLang = code; _uiLang.value = code }
    fun setTheme(v: String) { settings.theme = v; _theme.value = v }

    // ---- cover letters
    fun addCover(title: String, locale: String): String {
        val (l, id) = CoverLetters.add(_covers.value, title, locale, System.currentTimeMillis())
        _covers.value = l; persistCovers(); return id
    }
    fun updateCover(id: String, f: (CoverLetter) -> CoverLetter) {
        _covers.value = CoverLetters.update(_covers.value, id, System.currentTimeMillis(), f); persistCovers()
    }
    fun deleteCover(id: String) { _covers.value = CoverLetters.delete(_covers.value, id); persistCovers() }
    private fun persistCovers() {
        val l = _covers.value; val target = coverStore; val epoch = sessionEpoch; val rev = ++coverRevision
        viewModelScope.launch(Dispatchers.IO) { synchronized(persistenceLock) {
            if (epoch == sessionEpoch && rev == coverRevision && currentWriter()) runCatching { target.save(l) }
        } }
    }

    // ---- backup
    /** Recovery before sign-in never opens a different UID collection and never restores or writes an account. */
    fun hasGuestRecovery(): Boolean = synchronized(persistenceLock) {
        !_recoveryRequired.value && verifiedSessionUid == null && collections.uid == null && File(root, "document.json").isFile
    }
    fun guestRecoveryBackup(): String? = synchronized(persistenceLock) {
        if (_recoveryRequired.value || verifiedSessionUid != null || collections.uid != null || !File(root, "document.json").isFile) null
        else Backup.export(_doc.value, store.allVersions(), System.currentTimeMillis())
    }

    fun backupText(): String = Backup.export(_doc.value, store.allVersions(), System.currentTimeMillis())

    internal data class BackupRestoreStamp(val epoch:Long,val revision:Long,val tick:Int,val uid:String?,val document:CvDocument)
    internal fun backupRestoreStamp(): BackupRestoreStamp? = synchronized(persistenceLock) {
        if(!currentWriter()) null else BackupRestoreStamp(sessionEpoch,draftRevision,_versionsTick.value,collections.uid,_doc.value)
    }

    /** Null only after durable transaction commit; picker is bound to original collection and revision. */
    internal suspend fun restoreBackup(text: String, stamp:BackupRestoreStamp): String? = syncLock.withLock {
        withContext(Dispatchers.IO) {
            val (loaded,v)=try { Backup.import(text) } catch(e:Backup.BackupException) {
                return@withContext e.message ?: "corrupt"
            }
            if(loaded.cvs.isEmpty()) return@withContext "corrupt"
            synchronized(persistenceLock) {
                if(_recoveryRequired.value) return@synchronized "recovery_required"
                if(stamp!=backupRestoreStamp()) return@synchronized "stale"
                val d=if(BuildConfig.CV_VERSIONED_EXPORT)VersionedResolver.markUnknown(loaded)else loaded
                val versions=if(BuildConfig.CV_VERSIONED_EXPORT)v.map{it.copy(cv=VersionedResolver.markUnknown(it.cv))}else v
                try {
                    if(needsSessionFlush(draftRevision,persistedRevision)) cv.core.Draft.write(root,_doc.value)
                    // App-only files are outside the backup contract; drain queued writes before invalidating callbacks.
                    if(coverRevision>0) coverStore.save(_covers.value)
                    if(snapRevision>0) atomicWrite(snapFile,HistoryCodec.encodeSnapshots(_snaps.value))
                    store.restoreTransaction(d,versions,RestoreFaultForQa.afterInstall(getApplication(),root))
                } catch(e:java.io.IOException) {
                    if(File(root,RestoreJournalV2.PENDING).exists()) blockStorage()
                    else _save.value=SaveState.FAILED
                    return@synchronized if(_recoveryRequired.value) "recovery_required" else "storage_failed"
                } catch(e:Exception) {
                    if(File(root,RestoreJournalV2.PENDING).exists()) blockStorage()
                    else _save.value=SaveState.FAILED
                    return@synchronized if(_recoveryRequired.value) "recovery_required" else "storage_failed"
                }
                // Invalidate every queued old document/draft/history/remote callback only after the commit.
                saveJob?.cancel(); cancelAutoSyncLocked(); sessionEpoch++
                if(!collections.reopen()){blockStorage();return@synchronized "recovery_required"}
                loadCurrentCollection()
                if(_recoveryRequired.value) "recovery_required" else { _save.value=SaveState.SAVED; syncInBackground(verifiedSessionUid); null }
            }
        }
    }

}

/** Local builds only. Release for users stays false until Ahmed has reviewed the Arabic entries. */
const val SHOW_UNREVIEWED = true
