package cv.app

import cv.core.AccountController
import cv.core.AccountState

/** A test-only controller that cannot obtain tokens or use a remote transport. */
internal object OfflineLabAccountController : AccountController {
    override fun state() = AccountState.SignedOut
    override fun signIn() = Unit
    override fun signOut() = Unit
}
