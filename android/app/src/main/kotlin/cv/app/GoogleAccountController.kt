package cv.app

import android.app.Activity
import android.content.Intent
import com.google.android.gms.auth.api.signin.GoogleSignIn
import com.google.android.gms.auth.api.signin.GoogleSignInOptions
import com.google.firebase.auth.FirebaseAuth
import com.google.firebase.auth.FirebaseAuthRecentLoginRequiredException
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
    /** Set while a deletion is waiting for the fresh sign-in Firebase demands. */
    private data class PendingDeletion(val identity: DeletionIdentity, val onDone: (String?) -> Unit)
    private var afterReauth: PendingDeletion? = null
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
        try { launch(google.signInIntent) } catch (_: Exception) { update(AccountState.Failed("ui.account.failed")) }
    }
    fun result(data: Intent?) {
        val reauth = afterReauth
        try {
            val account = GoogleSignIn.getSignedInAccountFromIntent(data).result
            val token = account.idToken ?: error("no identity token")
            val credential = GoogleAuthProvider.getCredential(token, null)
            if (reauth != null) { afterReauth = null; reauthenticateThenDelete(credential, reauth); return }
            auth.signInWithCredential(credential)
                .addOnFailureListener { update(AccountState.Failed("ui.account.failed")) }
        } catch (_: Exception) {
            if (reauth != null) { afterReauth = null; reauth.onDone("ui.account.deleteFailed"); return }
            update(AccountState.Failed("ui.account.failed"))
        }
    }

    /**
     * Delete the auth account itself, after the data is gone. Firebase requires a fresh sign-in for this; when it asks,
     * the Google flow is launched once and the deletion finishes in [result]. The callback gets an error key or null.
     */
    fun deleteAccount(expectedUid: String, onDone: (String?) -> Unit) {
        val identity = DeletionIdentity(expectedUid) { auth.currentUser?.uid }
        val user = identity.match(auth.currentUser) { it.uid } ?: return onDone("ui.account.deleteFailed")
        user.delete().addOnCompleteListener { task ->
            when {
                task.isSuccessful -> { if (identity.mayFinalize()) signOut(); onDone(null) }
                task.exception is FirebaseAuthRecentLoginRequiredException -> {
                    if (!identity.isCurrent()) { onDone("ui.account.deleteFailed"); return@addOnCompleteListener }
                    afterReauth = PendingDeletion(identity, onDone)
                    launch(google.signInIntent)
                }
                else -> onDone("ui.account.deleteFailed")
            }
        }
    }

    private fun reauthenticateThenDelete(credential: com.google.firebase.auth.AuthCredential, pending: PendingDeletion) {
        val identity = pending.identity
        val onDone = pending.onDone
        val user = identity.match(auth.currentUser) { it.uid } ?: return onDone("ui.account.deleteFailed")
        user.reauthenticate(credential).addOnCompleteListener { reauth ->
            if (!reauth.isSuccessful || !identity.isCurrent()) {
                return@addOnCompleteListener onDone("ui.account.deleteFailed")
            }
            // Delete the original, captured Firebase user only while that identity is still current.
            user.delete().addOnCompleteListener { del ->
                if (del.isSuccessful) {
                    if (identity.mayFinalize()) signOut()
                    onDone(null)
                } else onDone("ui.account.deleteFailed")
            }
        }
    }
    override fun signOut() {
        auth.signOut()
        google.signOut()
        update(AccountState.SignedOut)
    }
    fun close() { auth.removeAuthStateListener(authListener); listeners.clear() }
}
