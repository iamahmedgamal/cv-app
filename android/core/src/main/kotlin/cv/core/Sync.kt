package cv.core

import kotlinx.serialization.Serializable

/**
 * The merge model behind cross-device sync.
 *
 * Deliberately provider-agnostic: no Firebase, no account, no network, no clock of its own. It answers one question -
 * given the state on this device and the state in the remote store, what is the merged state, and what has to be
 * written on each side.
 *
 * The time a CV last changed lives on the CV itself ([CvView.updatedAtMillis]) rather than in a map beside it, because
 * a timestamp kept in a second place is a timestamp that disagrees with the document the first time anything is
 * imported, restored or written by an older build. A CV with no timestamp (written before this existed) reads as 0 and
 * loses to any dated copy.
 */
data class SyncState(
    val document: CvDocument,
    val versions: List<CvVersion> = emptyList(),
    /** When the profile last changed. The profile is one object, so it syncs whole rather than field by field. */
    val profileChangedAt: Long = 0L,
    /** cvId -> when it was deleted here. A tombstone, so a deletion is never mistaken for an absence. */
    val deletedAt: Map<String, Long> = emptyMap(),
    /**
     * cvId -> the change time this device last agreed with the remote on. It is what makes a merge survive clock skew:
     * a device whose clock is behind still knows its copy changed since the last sync, and the remote copy did not, so
     * its edit is pushed even though its timestamp is lower. Empty means "never synced here", and then the timestamp
     * decides, exactly as before.
     */
    val base: Map<String, Long> = emptyMap(),
    val explicitDeleteIds: Set<String> = emptySet(),
    val agreedCvDigests: Map<String,String> = emptyMap(),
    val agreedProfileDigest: String? = null,
) {
    fun cv(id: String): CvView? = document.cvs.firstOrNull { it.id == id }
    fun changedAt(id: String): Long = cv(id)?.updatedAtMillis ?: 0L
}

/** What has to move, per side. A plan with no actions is the normal case for a sync tick that has nothing to do. */
sealed interface SyncAction {
    data object PushProfile : SyncAction
    data object PullProfile : SyncAction
    data class PushCv(val cvId: String) : SyncAction
    data class PullCv(val cvId: String) : SyncAction
    data class DeleteRemote(val cvId: String) : SyncAction
    data class DeleteLocal(val cvId: String) : SyncAction
    data class PushVersion(val cvId: String, val versionId: Long) : SyncAction
    data class PullVersion(val cvId: String, val versionId: Long) : SyncAction
}

data class SyncPlan(val merged: SyncState, val actions: List<SyncAction>) {
    val pushes: Int
        get() = actions.count {
            it is SyncAction.PushProfile || it is SyncAction.PushCv || it is SyncAction.PushVersion || it is SyncAction.DeleteRemote
        }
    val pulls: Int
        get() = actions.count {
            it is SyncAction.PullProfile || it is SyncAction.PullCv || it is SyncAction.PullVersion || it is SyncAction.DeleteLocal
        }
}

object Sync {

    /**
     * Stamp one CV as changed at [nowMillis]. The store calls this on every save, so the change time is written in the
     * same operation as the change itself and can never drift from the document that carries it.
     */
    fun stamp(document: CvDocument, cvId: String, nowMillis: Long): CvDocument =
        document.copy(cvs = document.cvs.map { if (it.id == cvId) it.copy(updatedAtMillis = nowMillis) else it })

    /**
     * Merge [local] and [remote]. The result is symmetric: merge(a, b).merged == merge(b, a).merged for every pair where
     * the two sides do not carry the same timestamp with different content, in which case the local copy wins and is
     * pushed, so the next tick has nothing left to decide.
     */
    fun merge(
        local: SyncState,
        remote: SyncState,
        maxVersions: Int = VersionLog.MAX_VERSIONS,
        maxConflictVersions: Int = VersionLog.MAX_CONFLICT_VERSIONS,
    ): SyncPlan {
        val actions = mutableListOf<SyncAction>()

        // ---- profile: one object, whole-copy last-writer-wins
        val profileSource = when {
            local.profileChangedAt > remote.profileChangedAt -> { actions += SyncAction.PushProfile; local.document.profile }
            remote.profileChangedAt > local.profileChangedAt -> { actions += SyncAction.PullProfile; remote.document.profile }
            else -> local.document.profile
        }

        // ---- CVs: per-CV last-writer-wins, with deletions carried as tombstones
        val ids = LinkedHashSet<String>()
        ids += local.document.cvs.map { it.id }
        ids += remote.document.cvs.map { it.id }
        ids += local.deletedAt.keys
        ids += remote.deletedAt.keys

        val kept = mutableListOf<CvView>()
        val tombstones = LinkedHashMap<String, Long>()
        /** Copies kept because both sides edited the same CV: the losing side, preserved as a version, never dropped. */
        val conflictVersions = mutableListOf<CvVersion>()

        for (id in ids) {
            val l = local.cv(id)
            val r = remote.cv(id)
            val deletedAt = maxOf(local.deletedAt[id] ?: -1L, remote.deletedAt[id] ?: -1L)
            val newestCopy = maxOf(local.changedAt(id), remote.changedAt(id))

            if (deletedAt >= 0 && deletedAt >= newestCopy) {
                // The deletion is the newest thing that happened to this CV. It stays deleted on both sides.
                tombstones[id] = deletedAt
                if (r != null || (remote.deletedAt[id] ?: -1L) < deletedAt) actions += SyncAction.DeleteRemote(id)
                if (l != null || (local.deletedAt[id] ?: -1L) < deletedAt) actions += SyncAction.DeleteLocal(id)
                continue
            }

            when {
                l != null && r == null -> { kept += l; actions += SyncAction.PushCv(id) }
                l == null && r != null -> { kept += r; actions += SyncAction.PullCv(id) }
                l != null && r != null -> {
                    // What changed since this device last agreed with the remote, rather than which timestamp is
                    // larger: two phones whose clocks disagree by minutes would otherwise let a stale copy win.
                    val baseAt = local.base[id]
                    val localEdited = baseAt == null || local.changedAt(id) != baseAt
                    val remoteEdited = baseAt == null || remote.changedAt(id) != baseAt
                    when {
                        localEdited && !remoteEdited -> { kept += l; actions += SyncAction.PushCv(id) }
                        !localEdited && remoteEdited -> { kept += r; actions += SyncAction.PullCv(id) }
                        !localEdited && !remoteEdited -> kept += l
                        else -> if (baseAt == null && contentOf(l) != contentOf(r)) {
                            // The two sides never agreed on this id and hold different work under it: each device
                            // numbered its own list, so "cv1" here and "cv1" on the account are two CVs, not two
                            // versions of one. Keeping the loser as a version would bury a whole CV inside another
                            // CV's history, so both are kept. Which one gives up the id is decided by content alone,
                            // so both devices decide the same way and settle in one tick instead of duelling.
                            val localKeeps = contentOf(l) <= contentOf(r)
                            val keeper = if (localKeeps) l else r
                            val moved = if (localKeeps) r else l
                            val movedId = movedId(id, contentOf(moved), ids + kept.map { it.id })
                            kept += keeper
                            kept += moved.copy(id = movedId)
                            actions += if (localKeeps) SyncAction.PushCv(id) else SyncAction.PullCv(id)
                            actions += SyncAction.PushCv(movedId)
                        } else {
                            // Both sides changed since the last agreement: a real conflict, not clock skew. The newer
                            // copy becomes the CV; the other is kept as a version, because a CV is work someone did
                            // and silently dropping the losing side is the one outcome that makes sync untrustworthy.
                            val localNewer = local.changedAt(id) >= remote.changedAt(id)
                            val winner = if (localNewer) l else r
                            val loser = if (localNewer) r else l
                            kept += winner
                            if (winner != loser) {
                                actions += if (localNewer) SyncAction.PushCv(id) else SyncAction.PullCv(id)
                                val at = loser.updatedAtMillis ?: 0L
                                // Negative ids cannot collide with an ordinary save's id, which the log counts up from 1.
                                conflictVersions += CvVersion(if (at > 0) -at else -1L, id, at, loser, "conflict")
                            }
                        }
                    }
                }
            }
        }

        // ---- versions: union by (cvId, id), newest ten per CV
        val localVersions = local.versions.associateBy { it.cvId to it.id }
        val remoteVersions = remote.versions.associateBy { it.cvId to it.id }
        val allVersions = LinkedHashMap<Pair<String, Long>, CvVersion>()
        localVersions.forEach { (k, v) -> allVersions[k] = v }
        remoteVersions.forEach { (k, v) -> allVersions.putIfAbsent(k, v) }
        conflictVersions.forEach { v -> allVersions.putIfAbsent(v.cvId to v.id, v) }
        localVersions.forEach { (k, _) -> if (!remoteVersions.containsKey(k)) actions += SyncAction.PushVersion(k.first, k.second) }
        remoteVersions.forEach { (k, _) -> if (!localVersions.containsKey(k)) actions += SyncAction.PullVersion(k.first, k.second) }
        // A conflict version exists only on this side until it is pushed, so the other device can restore it too.
        conflictVersions.forEach { v ->
            if (actions.none { it is SyncAction.PushVersion && it.cvId == v.cvId && it.versionId == v.id }) {
                actions += SyncAction.PushVersion(v.cvId, v.id)
            }
        }

        // Each budget is counted on its own: conflict copies sit on top of the ordinary ten rather than inside it, so
        // keeping a losing edit never pushes out a save the person made, and a CV that keeps conflicting still stops at
        // MAX_CONFLICT_VERSIONS. Oldest dropped first within each budget.
        val mergedVersions = allVersions.values
            .groupBy { it.cvId }
            .flatMap { (_, list) ->
                val newestFirst = list.sortedWith(compareByDescending<CvVersion> { it.savedAtMillis }.thenByDescending { it.id })
                newestFirst.filter { it.reason == null }.take(maxVersions) +
                    newestFirst.filter { it.reason != null }.take(maxConflictVersions)
            }
            .sortedWith(compareBy<CvVersion> { it.cvId }.thenBy { it.savedAtMillis }.thenBy { it.id })

        val keptVersionKeys = mergedVersions.map { it.cvId to it.id }.toSet()
        actions.removeAll { a ->
            when (a) {
                is SyncAction.PushVersion -> (a.cvId to a.versionId) !in keptVersionKeys
                is SyncAction.PullVersion -> (a.cvId to a.versionId) !in keptVersionKeys
                else -> false
            }
        }

        val merged = SyncState(
            document = local.document.copy(profile = profileSource, cvs = kept),
            versions = mergedVersions,
            profileChangedAt = maxOf(local.profileChangedAt, remote.profileChangedAt),
            deletedAt = tombstones,
            // After this merge both sides agree on these copies, so this is what the next tick measures change against.
            base = kept.associate { it.id to (it.updatedAtMillis ?: 0L) },
        )
        return SyncPlan(merged, actions)
    }

    /** Everything about a CV a person would call its content, with the change stamp left out. */
    private fun contentOf(cv: CvView): String =
        Codec.json.encodeToString(CvView.serializer(), cv.copy(updatedAtMillis = null))

    /**
     * A stable id for a CV that has to move off an id another CV keeps. Derived from the content, so every device
     * computes the same id from the same bytes and they converge instead of duelling on the next tick.
     */
    private fun movedId(id: String, content: String, taken: Collection<String>): String {
        val hash = content.hashCode().toUInt().toString(16)
        var candidate = "$id~$hash"
        var n = 2
        while (candidate in taken) { candidate = "$id~$hash-$n"; n++ }
        return candidate
    }
}

/**
 * What has to be remembered about sync besides the documents themselves: when the profile last changed, and which CVs
 * were deleted and when. Persisted beside the document rather than inside it, so a document written by an older build
 * never has to carry fields it does not understand.
 */
@Serializable
data class SyncMeta(
    val profileChangedAt: Long = 0L,
    val deletedAt: Map<String, Long> = emptyMap(),
    /** cvId -> the change time this device last agreed with the remote on; see [SyncState.base]. */
    val base: Map<String, Long> = emptyMap(),
    val explicitDeleteIds: Set<String> = emptySet(),
    val agreedCvDigests: Map<String,String> = emptyMap(),
    val agreedProfileDigest: String? = null,
)

object SyncMetaCodec {
    fun encode(m: SyncMeta): String = Codec.stringify(Codec.json.encodeToJsonElement(SyncMeta.serializer(), m), 1)
    fun decode(text: String): SyncMeta = Codec.json.decodeFromString(SyncMeta.serializer(), text)
}
