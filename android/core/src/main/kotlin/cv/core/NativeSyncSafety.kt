package cv.core

import java.security.MessageDigest

/** No timestamps or client-controlled IDs are proof that a remotely changed copy may be overwritten. */
class NativeSyncConflict(message: String) : IllegalStateException(message)
data class GuardedWrite(val path: String, val expected: Map<String, Any?>?, val desired: Map<String, Any?>)
interface AtomicDocumentTransport : DocumentTransport {
    /** A provider transaction: read marker and every expected path before any writes; all or none. */
    fun compareAndSet(markerPath: String, writes: List<GuardedWrite>)
}
object GuardedCommit {
    private fun same(a: Map<String, Any?>?, b: Map<String, Any?>?): Boolean = a == b
    fun needed(marker: Map<String, Any?>?, writes: List<GuardedWrite>, actual: Map<String, Map<String, Any?>?>): List<GuardedWrite> {
        if (marker?.get("deletedAtMillis") != null) throw NativeSyncConflict("account deleted")
        if (writes.size > 100 || writes.map { it.path }.distinct().size != writes.size) throw NativeSyncConflict("invalid atomic write plan")
        val needed = mutableListOf<GuardedWrite>()
        for (w in writes) {
            if (!actual.containsKey(w.path)) throw NativeSyncConflict("server snapshot required")
            if (same(actual[w.path], w.desired)) continue
            if (!same(actual[w.path], w.expected)) throw NativeSyncConflict("server revision changed")
            needed += w
        }
        return needed
    }
}
object NativeSyncSafety {
    private fun digest(s: String): String = MessageDigest.getInstance("SHA-256").digest(s.toByteArray(Charsets.UTF_8))
        .joinToString("") { "%02x".format(it.toInt() and 255) }
    fun cvDigest(cv: CvView): String = digest(Codec.json.encodeToString(CvView.serializer(), cv.copy(updatedAtMillis=null)))
    fun profileDigest(profile: Profile): String = digest(Codec.json.encodeToString(Profile.serializer(),
        profile.copy(personal=profile.personal.copy(photo=null))))
    /** Safe migration: the old inferred-deletion map is not permission to erase remote content. */
    fun plan(local: SyncState, remote: SyncState): SyncPlan {
        val localById = local.document.cvs.associateBy { it.id }
        val remoteById = remote.document.cvs.associateBy { it.id }
        val safeDeletes = linkedMapOf<String,Long>()
        safeDeletes.putAll(remote.deletedAt)
        val discardUnchanged = HashSet<String>()
        for ((id, _) in remote.deletedAt) {
            val cv = localById[id] ?: continue
            if (local.agreedCvDigests[id] != cvDigest(cv)) throw NativeSyncConflict("remote deletion conflicts with local copy")
            discardUnchanged += id
        }
        for (id in local.explicitDeleteIds) {
            if (id in localById) continue // undo, unfinished local deletion, or restoration
            val remoteCv = remoteById[id] ?: continue // local-only deletion, or already tombstoned
            if (local.agreedCvDigests[id] != cvDigest(remoteCv)) throw NativeSyncConflict("delete intent conflicts with remote copy")
            safeDeletes[id] = maxOf(local.deletedAt[id] ?: 0L, remote.changedAt(id))
        }
        val desiredWinners = mutableMapOf<String,String>()
        for ((id, left) in localById) {
            val right = remoteById[id] ?: continue
            val l = cvDigest(left); val r = cvDigest(right)
            if (l == r) continue
            val agreed = local.agreedCvDigests[id]
            if(agreed==null){
                if(local.base.containsKey(id))throw NativeSyncConflict("legacy CV agreement has no content fingerprint")
                continue // only a truly independent new-ID collision is preserved by legacy merge
            }
            if (l != agreed && r != agreed) throw NativeSyncConflict("both sides changed CV")
            desiredWinners[id] = if (l != agreed) l else r
        }
        // Do not drop competing version history under the same numeric key.
        val remoteVersions=remote.versions.associateBy { it.cvId to it.id }
        for(v in local.versions) {
            val r=remoteVersions[v.cvId to v.id]?:continue
            if(v!=r)throw NativeSyncConflict("version identity collision")
        }
        val clean = local.copy(document=local.document.copy(cvs=local.document.cvs.filter { it.id !in discardUnchanged }),deletedAt=safeDeletes)
        var mergedPlan=Sync.merge(clean,remote)
        for((id,winner) in desiredWinners) {
            if(mergedPlan.merged.cv(id)?.let(::cvDigest)!=winner)throw NativeSyncConflict("clock order differs from agreed revision")
        }
        val l=profileDigest(local.document.profile);val r=profileDigest(remote.document.profile)
        if(l!=r){
            // An empty account or genuinely empty initial device has no competing edited profile.
            val agreed=local.agreedProfileDigest
            val localInitial=local.document.cvs.isEmpty()&&local.profileChangedAt==0L&&agreed==null
            val remoteInitial=remote.document.cvs.isEmpty()&&remote.profileChangedAt==0L&&remote.document.profile==Profile(Personal(emptyMap()))
            val chooseLocal=when{
                localInitial->false
                remoteInitial->true
                agreed==null->throw NativeSyncConflict("profile needs manual conflict review")
                l!=agreed&&r!=agreed->throw NativeSyncConflict("both sides changed profile")
                else->l!=agreed
            }
            val selected=if(chooseLocal)local.document.profile else remote.document.profile
            val preservePhoto=selected.copy(personal=selected.personal.copy(photo=local.document.profile.personal.photo))
            val actions=mergedPlan.actions.filter { it!=SyncAction.PushProfile&&it!=SyncAction.PullProfile } +
                if(chooseLocal)SyncAction.PushProfile else SyncAction.PullProfile
            // Keep the chosen profile's actual stamp rather than falsely restamping on every tick.
            mergedPlan=SyncPlan(mergedPlan.merged.copy(document=mergedPlan.merged.document.copy(profile=preservePhoto),
                profileChangedAt=if(chooseLocal)local.profileChangedAt else remote.profileChangedAt),actions)
        }
        val merged=mergedPlan.merged
        val profile=merged.document.profile
        val state=merged.copy(document=merged.document.copy(profile=profile.copy(personal=profile.personal.copy(photo=local.document.profile.personal.photo))))
        val safeActions=mergedPlan.actions.filterNot { it is SyncAction.PushVersion && state.deletedAt.containsKey(it.cvId) }
        return mergedPlan.copy(actions=safeActions,merged=state.copy(explicitDeleteIds=emptySet(),
            agreedCvDigests=state.document.cvs.associate { it.id to cvDigest(it) },agreedProfileDigest=profileDigest(state.document.profile)))
    }
}
