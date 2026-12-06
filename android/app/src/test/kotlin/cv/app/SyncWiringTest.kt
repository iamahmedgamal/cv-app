package cv.app

import cv.core.DocumentRemoteStore
import cv.core.DocumentTransport
import cv.core.Edit
import cv.core.SyncOwnership
import kotlinx.coroutines.runBlocking
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.annotation.Config
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertTrue

/**
 * The sync seam inside the app: one tick that reads the device, merges with the account and puts the result on the
 * screen. There is no upload call site yet - a real remote needs owner-only rules live on the project before anything
 * leaves the device - so this proves the wiring with an in-memory transport, and proves the ownership gate in the same
 * place it will be checked for real.
 */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [33])
class SyncWiringTest {

    private class MapTransport : DocumentTransport {
        val docs = LinkedHashMap<String, Map<String, Any?>>()
        override fun get(path: String): Map<String, Any?>? = docs[path]
        override fun list(path: String): Map<String, Map<String, Any?>> =
            docs.filterKeys { it.startsWith("$path/") && '/' !in it.removePrefix("$path/") }
                .mapKeys { it.key.removePrefix("$path/") }
        override fun put(path: String, fields: Map<String, Any?>) { docs[path] = fields }
    }

    @Test fun aSyncBringsTheAccountsCvOntoThisDevice() {
        val app = RuntimeEnvironment.getApplication()
        val transport = MapTransport()
        val remote = DocumentRemoteStore("uid-one", transport)
        // The account already holds a CV this device has never seen.
        val other = Edit.emptyDocument("ar", "from the other device")
        remote.pushCv(other.cvs.single())

        val vm = AppViewModel(app)
        val before = vm.doc.value.cvs.map { it.id }
        val ok = runBlocking { vm.syncOnce(remote, "uid-one", SyncOwnership(ownerUid = "uid-one")) }

        assertTrue(ok, "the owner's own collection must be allowed to sync")
        val after = vm.doc.value.cvs
        assertTrue(
            other.cvs.single().id in after.map { it.id },
            "the account's CV did not reach the screen: $before -> ${after.map { it.id }}",
        )
        assertEquals("from the other device", after.first { it.id == other.cvs.single().id }.name)
        assertTrue(transport.docs.keys.any { it.startsWith("users/uid-one/cvs/") }, "the tick never reached the account")
    }

    /**
     * An edit that has not been autosaved yet, and then a sync. The merge must see the edit rather than the last write
     * to disk, and once the merge has happened undo must not be able to put the pre-sync document back: that would
     * make the CV which just arrived from the account look like a local edit and vanish from the screen.
     */
    @Test fun anUnsavedEditSurvivesTheTickAndUndoCannotReachBackPastIt() {
        val app = RuntimeEnvironment.getApplication()
        val transport = MapTransport()
        val remote = DocumentRemoteStore("uid-one", transport)
        val other = Edit.emptyDocument("ar", "from the other device")
        remote.pushCv(other.cvs.single())

        val vm = AppViewModel(app)
        val id = vm.doc.value.cvs.first().id
        vm.edit(id) { Edit.renameCv(it, id, "typed here") }
        assertTrue(vm.canUndo.value, "the edit should be undoable before the sync")

        runBlocking { vm.syncOnce(remote, "uid-one", SyncOwnership(ownerUid = "uid-one")) }

        assertEquals(
            "typed here",
            vm.doc.value.cvs.firstOrNull { it.id == id }?.name,
            "the merge dropped an edit that had not been autosaved yet",
        )
        assertTrue(vm.doc.value.cvs.any { it.id == other.cvs.single().id }, "the account's CV did not arrive")

        assertFalse(vm.canUndo.value, "undo must not reach back past the merge")
        vm.undoEdit()
        assertTrue(
            vm.doc.value.cvs.any { it.id == other.cvs.single().id },
            "undo put the pre-sync document back and the account's CV vanished from the screen",
        )
    }

    @Test fun aCollectionWithNoOwnerNeverUploadsAndIsNeverRelabelled() {
        val app = RuntimeEnvironment.getApplication()
        val transport = MapTransport()
        val remote = DocumentRemoteStore("uid-one", transport)
        val vm = AppViewModel(app)
        val before = vm.doc.value

        val ok = runBlocking { vm.syncOnce(remote, "uid-one", SyncOwnership(ownerUid = null)) }

        assertFalse(ok, "a collection with no owner must not upload, even with a signed-in account")
        assertTrue(transport.docs.isEmpty(), "nothing may leave the device: ${transport.docs.keys}")
        assertEquals(before, vm.doc.value, "a refused sync must not touch the screen either")
    }
}
