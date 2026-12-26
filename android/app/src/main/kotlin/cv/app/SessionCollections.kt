package cv.app

import java.io.File

/**
 * Which local collection the app is reading, and the order a session change happens in.
 *
 * The order is the point. A switch must flush into the collection being left and only then move; a flush that runs
 * after the move writes the last guest edit into the account's collection, which is the one thing that must never
 * happen. The router decides the paths, this decides the sequence.
 */
class SessionCollections(private val router: LocalCollectionRouter) {
    var uid: String? = null
        private set
    var root: File = router.current(null)
        private set
    var cvs: FileCvStore = FileCvStore(root)
        private set
    var covers: CoverLetterStore = CoverLetterStore(root)
        private set
    var photos: PhotoStore = PhotoStore(File(root, "photos"))
        private set

    /** True when the collection changed. [flush] runs against the store being left, before anything is rebuilt. */
    fun switchTo(verifiedUid: String?, flush: (FileCvStore) -> Unit): Boolean {
        if (verifiedUid == uid) return false
        flush(cvs) // against the collection being left, before anything is rebuilt
        uid = verifiedUid
        root = router.current(verifiedUid)
        cvs = FileCvStore(root)
        covers = CoverLetterStore(root)
        photos = PhotoStore(File(root, "photos"))
        return true
    }
}

/** Only unsaved local revisions need a synchronous flush when leaving a collection. */
internal fun needsSessionFlush(draftRevision: Long, persistedRevision: Long): Boolean = draftRevision > persistedRevision
