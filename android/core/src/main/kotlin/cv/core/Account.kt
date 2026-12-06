package cv.core

/** Who is signed in, as the app needs it: no provider types, no tokens, nothing to leak into a log or a frame. */
data class Account(val id: String, val email: String? = null, val displayName: String? = null)

/**
 * The account state the screens render. [Unknown] exists because the first read is not instantaneous: an app that
 * starts at SignedOut and corrects itself a moment later shows a returning user a sign-in button for their own account,
 * which is the worst half-second this screen can have. Unknown means "still asking", and the UI says so.
 */
sealed interface AccountState {
    data object Unknown : AccountState
    data object SignedOut : AccountState
    data class SignedIn(val account: Account) : AccountState
    /** A sign-in or sync attempt failed. [code] is a catalog-friendly key, never a raw provider message. */
    data class Failed(val code: String) : AccountState
}

/**
 * The provider seam. The Google/Firebase client implements it; tests and the harness use a fake, so the screens can be
 * built and shot without a project or a client id.
 */
interface AccountController {
    fun state(): AccountState
    fun signIn()
    fun signOut()
    /** Subscribe to asynchronous changes. Returns the unsubscribe action. */
    fun observe(listener: (AccountState) -> Unit): () -> Unit { listener(state()); return {} }
}

/**
 * Signing out is not deleting: it ends the session and leaves every CV on the device, because the app was usable
 * without an account before this existed and has to stay usable after. Named as a function so the rule is testable
 * rather than a comment somebody can forget.
 */
object SignOutRule {
    fun keepsLocalData(local: SyncState): SyncState = local
}
