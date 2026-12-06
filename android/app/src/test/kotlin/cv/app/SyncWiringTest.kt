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
