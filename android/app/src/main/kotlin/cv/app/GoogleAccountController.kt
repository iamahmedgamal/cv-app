package cv.app

import android.app.Activity
import android.content.Intent
import com.google.android.gms.auth.api.signin.GoogleSignIn
import com.google.android.gms.auth.api.signin.GoogleSignInOptions
import com.google.firebase.auth.FirebaseAuth
import com.google.firebase.auth.GoogleAuthProvider
import cv.core.Account
import cv.core.AccountController
import cv.core.AccountState

/** Authentication only. Never uploads CVs or switches their local storage. */
class GoogleAccountController(
    private val activity: Activity,
    private val launch: (Intent) -> Unit,
) : AccountController {
    private val auth = FirebaseAuth.getInstance()
    private val google = GoogleSignIn.getClient(activity, GoogleSignInOptions.Builder(GoogleSignInOptions.DEFAULT_SIGN_IN)
        .requestIdToken(activity.getString(R.string.default_web_client_id))
        .requestEmail().build())
    private var current: AccountState = AccountState.Unknown
    private val listeners = linkedSetOf<(AccountState) -> Unit>()
    private val authListener = FirebaseAuth.AuthStateListener { changed ->
        val u = changed.currentUser
        update(if (u == null) AccountState.SignedOut else AccountState.SignedIn(Account(u.uid, u.email, u.displayName)))
    }
    init { auth.addAuthStateListener(authListener) }
    private fun update(state: AccountState) { current = state; listeners.toList().forEach { it(state) } }
    override fun state() = current
    override fun observe(listener: (AccountState) -> Unit): () -> Unit {
        listeners += listener
        listener(current)
        return { listeners -= listener }
    }
    override fun signIn() {
        update(AccountState.Unknown)
        launch(google.signInIntent)
    }
    fun result(data: Intent?) {
        try {
            val account = GoogleSignIn.getSignedInAccountFromIntent(data).result
            val token = account.idToken ?: error("no identity token")
            auth.signInWithCredential(GoogleAuthProvider.getCredential(token, null))
                .addOnFailureListener { update(AccountState.Failed("ui.account.failed")) }
        } catch (_: Exception) {
            update(AccountState.Failed("ui.account.failed"))
        }
    }
    override fun signOut() {
        auth.signOut()
        google.signOut()
        update(AccountState.SignedOut)
    }
    fun close() { auth.removeAuthStateListener(authListener); listeners.clear() }
}
