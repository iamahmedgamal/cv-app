package cv.app

import java.io.File

/**
 * Which local collection the app is reading, and the order a session change happens in.
 *
 * The order is the point. A switch must flush into the collection being left and only then move; a flush that runs
 * after the move writes the last guest edit into the account's collection, which is the one thing that must never
 * happen. The router decides the paths, this decides the sequence.
 */
class SessionCollections(private val router: LocalCollectionRouter, private val writerToken:Any?=null) {
    var uid: String? = null
        private set
    var root: File = router.current(null)
        private set
    private var ownsLease=CollectionWriteGate.acquire(root,writerToken)
    var recoveryRequired: Boolean = !ownsLease || !recover(root)
        private set
    var cvs: FileCvStore = FileCvStore(root, blocked = recoveryRequired)
        private set
    var covers: CoverLetterStore = CoverLetterStore(root)
        private set
    var photos: PhotoStore = PhotoStore(File(root, "photos"))
        private set

    /** True when the collection changed. [flush] runs against the store being left, before anything is rebuilt. */
    fun switchTo(verifiedUid: String?, flush: (FileCvStore) -> Unit): Boolean = synchronized(CollectionWriteGate.lock) {
        if (verifiedUid == uid) return@synchronized false
        if (!recoveryRequired) flush(cvs) // never touch an unresolved journal.
        if(ownsLease)CollectionWriteGate.release(root,writerToken)
        uid = verifiedUid
        root = router.current(verifiedUid)
        ownsLease=false
        reopen()
        true
    }

    /** Recovery must finish before constructing the store (its constructor reads versions). */
    fun reopen(): Boolean = synchronized(CollectionWriteGate.lock) {
        ownsLease=CollectionWriteGate.acquire(root,writerToken)
        recoveryRequired = !ownsLease || !recover(root)
        cvs = FileCvStore(root, blocked = recoveryRequired)
        covers = CoverLetterStore(root)
        photos = PhotoStore(File(root, "photos"))
        !recoveryRequired
    }

    private fun recover(dir: File): Boolean = synchronized(CollectionWriteGate.lock) { try {
        if(RestoreJournalV2.recover(dir))CollectionWriteGate.invalidate(dir)
        true
    } catch (_: Exception) { false } }
    fun requireRecovery() {
        recoveryRequired = true
        cvs = FileCvStore(root, blocked = true)
    }
    fun close() = synchronized(CollectionWriteGate.lock) { if(ownsLease)CollectionWriteGate.release(root,writerToken);ownsLease=false }
}

/** Only unsaved local revisions need a synchronous flush when leaving a collection. */
internal fun needsSessionFlush(draftRevision: Long, persistedRevision: Long): Boolean = draftRevision > persistedRevision
