package cv.app

import org.junit.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNull
import kotlin.test.assertTrue

class DeletionIdentityTest {
    private data class FakeUser(val uid: String)
    private class FakeAuth(var active: FakeUser?) {
        val deletions = mutableListOf<String>()
        val reauths = mutableListOf<String>()
        val logout = mutableListOf<String>()
        fun delete(user: FakeUser) { deletions += user.uid }
        fun reauth(user: FakeUser) { reauths += user.uid }
        fun signOut() { logout += active?.uid ?: "none"; active = null }
    }

    @Test fun switchWhileCloudWipesNeverDeletesTheNewAuthAccount() {
        val auth = FakeAuth(FakeUser("A"))
        val identity = DeletionIdentity("A") { auth.active?.uid }
        auth.active = FakeUser("B")
        identity.match(auth.active) { it.uid }?.let(auth::delete)
        assertEquals(emptyList(), auth.deletions)
        assertFalse(identity.isCurrent())
        assertFalse(identity.mayFinalize())
    }

    @Test fun switchBeforeReauthenticationNeverUsesTheNewAccount() {
        val auth = FakeAuth(FakeUser("A"))
        val identity = DeletionIdentity("A") { auth.active?.uid }
        auth.active = FakeUser("B")
        val target = identity.match(auth.active) { it.uid }
        target?.let(auth::reauth)
        assertNull(target)
        assertEquals(emptyList(), auth.reauths)
    }

    @Test fun switchDuringReauthenticationDoesNotDeleteOrLogOutNewAccount() {
        val auth = FakeAuth(FakeUser("A"))
        val identity = DeletionIdentity("A") { auth.active?.uid }
        val captured = checkNotNull(identity.match(auth.active) { it.uid })
        auth.reauth(captured)
        auth.active = FakeUser("B")
        if (identity.isCurrent()) auth.delete(captured)
        if (identity.mayFinalize()) auth.signOut()
        assertEquals(listOf("A"), auth.reauths)
        assertTrue(auth.deletions.isEmpty())
        assertTrue(auth.logout.isEmpty())
        assertEquals("B", auth.active?.uid)
    }

    @Test fun sameIdentityAndAlreadySignedOutCompletionCanFinalizeSafely() {
        val auth = FakeAuth(FakeUser("A"))
        val identity = DeletionIdentity("A") { auth.active?.uid }
        val captured = checkNotNull(identity.match(auth.active) { it.uid })
        auth.delete(captured)
        auth.active = null
        assertTrue(identity.mayFinalize())
        assertFalse(identity.isCurrent())
        assertNull(identity.match(auth.active) { it.uid })
        assertEquals(listOf("A"), auth.deletions)
    }
}
