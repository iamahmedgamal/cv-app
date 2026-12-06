package cv.core

/**
 * Storage interface (no Android imports). The Android app implements it with files; tests use [InMemoryStore].
 * All calls are blocking; the app calls them from a background dispatcher.
 */
interface CvStore {
    /** The whole document (profile + all CVs), or null on first launch. */
    fun load(): CvDocument?
    /** Save on every edit (autosave). Also takes a version snapshot of [changedCvId] when it is not null. */
    fun save(doc: CvDocument, changedCvId: String? = null)
    fun versions(cvId: String): List<CvVersion>
    fun restore(cvId: String, versionId: Long): CvDocument?
}

data class CvVersion(
    val id: Long,
    val cvId: String,
    val savedAtMillis: Long,
    val cv: CvView,
    /**
     * Why this snapshot exists when it is not an ordinary save. "conflict" means a sync found this copy on the other
     * device and kept it here instead of overwriting it, so it is a version the person can restore rather than work
     * that quietly disappeared. Null is an ordinary save.
     */
    val reason: String? = null,
)

/** Keeps at most [MAX_VERSIONS] snapshots per CV, newest first. Identical consecutive snapshots are not duplicated. */
class VersionLog(private val maxVersions: Int = MAX_VERSIONS) {
    private val byCv = LinkedHashMap<String, ArrayList<CvVersion>>()
    private var nextId = 1L

    fun record(cv: CvView, nowMillis: Long): CvVersion? {
        val list = byCv.getOrPut(cv.id) { ArrayList() }
        if (list.firstOrNull()?.cv == cv) return null
        val v = CvVersion(nextId++, cv.id, nowMillis, cv)
        list.add(0, v)
        while (list.size > maxVersions) list.removeAt(list.size - 1)
        return v
    }
    fun list(cvId: String): List<CvVersion> = byCv[cvId]?.toList() ?: emptyList()
    fun get(cvId: String, id: Long): CvVersion? = byCv[cvId]?.firstOrNull { it.id == id }
    fun all(): List<CvVersion> = byCv.values.flatten()
    fun load(versions: List<CvVersion>) {
        byCv.clear()
        for (v in versions.sortedByDescending { it.id }) byCv.getOrPut(v.cvId) { ArrayList() }.add(v)
        nextId = (versions.maxOfOrNull { it.id } ?: 0L) + 1
    }
    companion object { const val MAX_VERSIONS = 10 }
}

class InMemoryStore(private val clock: () -> Long = { System.currentTimeMillis() }) : CvStore {
    private var doc: CvDocument? = null
    private val log = VersionLog()
    override fun load() = doc
    override fun save(doc: CvDocument, changedCvId: String?) {
        this.doc = doc
        if (changedCvId != null) doc.cvs.firstOrNull { it.id == changedCvId }?.let { log.record(it, clock()) }
    }
    override fun versions(cvId: String) = log.list(cvId)
    override fun restore(cvId: String, versionId: Long): CvDocument? {
        val d = doc ?: return null
        val v = log.get(cvId, versionId) ?: return null
        val restored = d.copy(cvs = d.cvs.map { if (it.id == cvId) v.cv else it })
        save(restored, cvId)
        return restored
    }
}
