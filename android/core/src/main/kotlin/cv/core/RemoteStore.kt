package cv.core

/** Blocking boundary. Call from a background dispatcher. Implementations must confirm writes or throw. */
interface RemoteStore {
    fun load(): SyncState
    fun pushProfile(profile: Profile, changedAtMillis: Long)
    fun pushCv(cv: CvView)
    /** Persist a tombstone, not just a physical deletion. Offline devices can still hold the older CV. */
    fun deleteCv(cvId: String, deletedAtMillis: Long)
    fun pushVersion(version: CvVersion)
}

object SyncEngine {
    fun tick(local: SyncState, remote: RemoteStore): SyncState {
        val observed = remote.load()
        if(remote is DocumentRemoteStore && remote.supportsAtomicGuard){
            val safe=NativeSyncSafety.plan(local,observed)
            remote.commitGuarded(safe)
            return safe.merged
        }
        val plan = Sync.merge(local, observed)
        for (action in plan.actions) {
            when (action) {
                is SyncAction.PushProfile -> remote.pushProfile(plan.merged.document.profile, plan.merged.profileChangedAt)
                is SyncAction.PushCv -> remote.pushCv(requireNotNull(plan.merged.cv(action.cvId)))
                is SyncAction.DeleteRemote -> remote.deleteCv(action.cvId, requireNotNull(plan.merged.deletedAt[action.cvId]))
                is SyncAction.PushVersion -> remote.pushVersion(requireNotNull(plan.merged.versions
                    .firstOrNull { it.cvId == action.cvId && it.id == action.versionId }))
                is SyncAction.PullProfile, is SyncAction.PullCv, is SyncAction.DeleteLocal, is SyncAction.PullVersion -> {}
            }
        }
        return plan.merged
    }
}
