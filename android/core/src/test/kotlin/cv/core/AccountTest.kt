package cv.core

import kotlin.test.*

class AccountTest {

    private class FakeAccount(var current: AccountState = AccountState.Unknown) : AccountController {
        var signIns = 0
        var signOuts = 0
        override fun state() = current
        override fun signIn() { signIns++; current = AccountState.SignedIn(Account("u1", "a@b.c", "Ahmed")) }
        override fun signOut() { signOuts++; current = AccountState.SignedOut }
    }

    /** Before the first read the app says "still asking", never "signed out": a returning user must not see a sign-in button. */
    @Test fun theFirstReadIsNotSignedOut() {
        val c = FakeAccount()
        assertEquals(AccountState.Unknown, c.state())
        assertNotEquals(AccountState.SignedOut, c.state())
    }

    @Test fun signingInAndOutMovesTheState() {
        val c = FakeAccount(AccountState.SignedOut)
        c.signIn()
        val s = c.state()
        assertTrue(s is AccountState.SignedIn)
        assertEquals("a@b.c", (s as AccountState.SignedIn).account.email)
        c.signOut()
        assertEquals(AccountState.SignedOut, c.state())
    }

    /** A failure carries a catalog code, so the screen names something a translator wrote, not a provider string. */
    @Test fun aFailureCarriesACode() {
        val c = FakeAccount(AccountState.Failed("account.error.offline"))
        val s = c.state()
        assertTrue(s is AccountState.Failed)
        assertEquals("account.error.offline", (s as AccountState.Failed).code)
    }

    /** Signing out leaves the CVs alone: the app has to work without an account, before and after. */
    @Test fun signingOutKeepsLocalData() {
        val cv = Edit.emptyDocument("ar", "kept").cvs[0]
        val local = SyncState(CvDocument(1, Edit.emptyDocument("ar", "kept").profile, listOf(cv)), profileChangedAt = 5)
        assertEquals(local, SignOutRule.keepsLocalData(local))
        assertEquals(listOf(cv), SignOutRule.keepsLocalData(local).document.cvs)
    }
}
