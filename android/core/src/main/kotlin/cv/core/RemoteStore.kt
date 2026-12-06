package cv.core

/**
 * The remote side of sync, as sync needs it: read the other side, and apply one write. Nothing here knows what the
 * remote is - the Firebase client implements this interface, and the tests implement it with a fake - so a change of
 * provider, project or account touches one class rather than the merge.
 *
 * Deliberately synchronous: the merge is a pure function of two states, and a client that needs to be asynchronous
 * (every real one does) keeps its own cache and hands this interface the state it last read.
 */
interface RemoteStore {
    /** Everything the other side holds right now. An account with nothing in it returns an empty state, not null. */
    fun load(): SyncState

    fun pushProfile(profile: Profile)
    fun pushCv(cv: CvView)
    fun deleteCv(cvId: String)
    fun pushVersion(version: CvVersion)
}

/**
 * One sync tick: read the remote, merge, write only what the plan says to write, and return the merged state for the
 * caller to store locally. Pulls are not applied here - the caller owns the local store - but the state this returns
 * already contains them, so a caller that saves it has applied them.
 */
object SyncEngine {

    fun tick(local: SyncState, remote: RemoteStore): SyncState {
        val plan = Sync.merge(local, remote.load())
        for (action in plan.actions) {
            when (action) {
                is SyncAction.PushProfile -> remote.pushProfile(plan.merged.document.profile)
                is SyncAction.PushCv -> plan.merged.cv(action.cvId)?.let { remote.pushCv(it) }
                is SyncAction.DeleteRemote -> remote.deleteCv(action.cvId)
                is SyncAction.PushVersion -> plan.merged.versions
                    .firstOrNull { it.cvId == action.cvId && it.id == action.versionId }
                    ?.let { remote.pushVersion(it) }
                // A pull or a local deletion is this side's work: the caller applies it by saving the merged state.
                is SyncAction.PullProfile, is SyncAction.PullCv, is SyncAction.DeleteLocal, is SyncAction.PullVersion -> {}
            }
        }
        return plan.merged
    }
}
