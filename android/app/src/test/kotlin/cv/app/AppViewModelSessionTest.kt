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

/**
 * The reload boundary as the view model sees it: after a session change, nothing read from the old collection may
 * still be on screen, and nothing written under the old session may land in the new collection.
 */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [33])
class AppViewModelSessionTest {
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
}
