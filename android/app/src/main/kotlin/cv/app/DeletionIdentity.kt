package cv.app

/**
 * Bind every asynchronous destroy/reauth stage to the ID explicitly confirmed by the user.
 * A sign-in switch does not authorize deletion or logout of the new account.
 */
internal class DeletionIdentity(private val expectedUid: String, private val currentUid: () -> String?) {
    fun isCurrent(): Boolean = currentUid() == expectedUid
    fun <T> match(account: T?, uid: (T) -> String): T? =
        account?.takeIf { uid(it) == expectedUid && isCurrent() }
    fun mayFinalize(): Boolean = currentUid().let { it == null || it == expectedUid }
}
