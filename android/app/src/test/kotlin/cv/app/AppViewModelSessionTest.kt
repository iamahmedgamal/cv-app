package cv.app

import cv.core.Edit
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertNull
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.annotation.Config
import cv.core.Account
import cv.core.AccountController
import cv.core.AccountState

/**
 * The reload boundary as the view model sees it: after a session change, nothing read from the old collection may
 * still be on screen, and nothing written under the old session may land in the new collection.
 */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [33])
class AppViewModelSessionTest {
    private class FakeController : AccountController {
        private var current: AccountState = AccountState.SignedOut
        private val listeners = mutableListOf<(AccountState) -> Unit>()
        override fun state() = current
        override fun observe(listener: (AccountState) -> Unit): () -> Unit {
            listeners += listener
            listener(current)
            return { listeners -= listener }
        }
        override fun signIn() {}
        override fun signOut() {}
        fun emit(state: AccountState) { current = state; listeners.toList().forEach { it(state) } }
    }

    @Test
    fun theViewModelReloadsAtTheSessionBoundary() {
        val app = RuntimeEnvironment.getApplication()
        val router = LocalCollectionRouter(app.filesDir)
        FileCvStore(router.guest()).save(Edit.emptyDocument("ar", "guest CV"), null)

        val vm = AppViewModel(app)
        assertEquals("guest CV", vm.doc.value.cvs.single().name)

        vm.onSession("uid-one")

        assertNotEquals(
            "the guest document is still on screen after the session changed",
            "guest CV", vm.doc.value.cvs.single().name,
        )
        assertNull("the guest document was written into the account collection", vm.store.load())
        assertEquals("guest CV", FileCvStore(router.guest()).load()!!.cvs.single().name)
    }

    @Test
    fun signingOutReturnsToTheGuestCollectionAndTakesTheAccountDocumentOffTheScreen() {
        val app = RuntimeEnvironment.getApplication()
        val router = LocalCollectionRouter(app.filesDir)
        FileCvStore(router.guest()).save(Edit.emptyDocument("ar", "guest CV"), null)
        FileCvStore(router.account("uid-one")).save(Edit.emptyDocument("en", "account CV"), null)

        val vm = AppViewModel(app)
        val controller = FakeController()
        vm.observeSessions(controller)

        controller.emit(AccountState.SignedIn(Account("uid-one", "a@example.com", "A")))
        assertEquals("account CV", vm.doc.value.cvs.single().name)

        controller.emit(AccountState.SignedOut)
        assertEquals("guest CV", vm.doc.value.cvs.single().name)
    }
    @Test fun historyAndUndoCannotLeakAcrossAccountSwitch() {
        val app = RuntimeEnvironment.getApplication()
        val router = LocalCollectionRouter(app.filesDir)
        FileCvStore(router.guest()).save(Edit.emptyDocument("ar", "guest CV"), null)
        val vm = AppViewModel(app)
        val id = vm.doc.value.cvs.single().id
        vm.takeSnapshot(id, "guest-only")
        vm.edit(id) { Edit.renameCv(it, id, "edited guest") }
        vm.onSession("uid-one")
        assertEquals(emptyList<cv.core.NamedSnapshot>(), vm.snapshots.value)
        assertEquals(emptyList<cv.core.TrashedCv>(), vm.trash.value)
        assertEquals(false, vm.canUndo.value)
        assertEquals(false, vm.canRedo.value)
        assertNull(vm.store.load())
        vm.onSession(null)
        assertEquals("edited guest", vm.doc.value.cvs.single().name)
        assertEquals("guest-only", vm.snapshots.value.single().name)
    }
}
