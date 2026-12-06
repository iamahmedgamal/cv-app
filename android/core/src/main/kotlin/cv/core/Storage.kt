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

/**
 * Keeps at most [maxVersions] ordinary snapshots per CV and, separately, [maxConflictVersions] conflict snapshots,
 * newest first. Identical consecutive snapshots are not duplicated.
 */
class VersionLog(
    private val maxVersions: Int = MAX_VERSIONS,
    private val maxConflictVersions: Int = MAX_CONFLICT_VERSIONS,
) {
    private val byCv = LinkedHashMap<String, ArrayList<CvVersion>>()
    private var lastIssued = 0L

    fun record(cv: CvView, nowMillis: Long): CvVersion? {
        val list = byCv.getOrPut(cv.id) { ArrayList() }
        if (list.firstOrNull()?.cv == cv) return null
        val v = CvVersion(issueId(cv.updatedAtMillis ?: nowMillis), cv.id, nowMillis, cv)
        list.add(0, v)
        trim(list)
        return v
    }
    fun list(cvId: String): List<CvVersion> = byCv[cvId]?.toList() ?: emptyList()
    fun get(cvId: String, id: Long): CvVersion? = byCv[cvId]?.firstOrNull { it.id == id }
    fun all(): List<CvVersion> = byCv.values.flatten()
    fun load(versions: List<CvVersion>) {
        byCv.clear()
        // Newest first by when the snapshot was taken, not by id: a conflict copy carries a negative id, so sorting by id
        // would file it below every ordinary save and make the tail look old when it is not.
        for (v in versions.sortedWith(compareByDescending<CvVersion> { it.savedAtMillis }.thenByDescending { it.id })) {
            byCv.getOrPut(v.cvId) { ArrayList() }.add(v)
        }
        byCv.values.forEach { trim(it) }
        lastIssued = versions.maxOfOrNull { it.id } ?: 0L
    }

    /**
     * A version id has to mean the same thing on every device. The merge unions versions by (cvId, id) and the remote
     * keeps one document per id, so two installs that both number their first snapshot 2 keep only one of the two, and
     * a Restore pressed on a card can then give back another device's snapshot under the id that card showed. The id
     * is therefore derived from the save's own stamp - already strictly newer than the copy it replaces - with a
     * tiebreak for two saves landing in the same millisecond. Conflict copies carry a negative id and never collide
     * with these.
     */
    private fun issueId(stampMillis: Long): Long {
        val candidate = stampMillis * 1000
        val id = if (candidate > lastIssued) candidate else lastIssued + 1
        lastIssued = id
        return id
    }

    /**
     * Drops the oldest snapshot of whichever budget is over: ordinary saves keep [maxVersions], conflict copies keep
     * [maxConflictVersions], and neither can push the other out. The list is newest first, so the tail goes first.
     */
    private fun trim(list: MutableList<CvVersion>) {
        var ordinary = list.count { it.reason == null }
        var conflicts = list.size - ordinary
        var i = list.size - 1
        while (i >= 0) {
            val v = list[i]
            val over = if (v.reason == null) ordinary > maxVersions else conflicts > maxConflictVersions
            if (over) {
                list.removeAt(i)
                if (v.reason == null) ordinary-- else conflicts--
            }
            i--
        }
    }

    companion object {
        const val MAX_VERSIONS = 10

        /**
         * Conflict copies get their own budget on top of [MAX_VERSIONS], and it is deliberately separate: keeping the
         * losing side of an edit must never evict an ordinary save the person made, and a CV that conflicts over and
         * over must still not grow without limit. Oldest conflict goes first. Do not fold this back into MAX_VERSIONS.
         */
        const val MAX_CONFLICT_VERSIONS = 3
    }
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
