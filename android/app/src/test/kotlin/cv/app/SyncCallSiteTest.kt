package cv.app

import cv.core.DocumentRemoteStore
import cv.core.DocumentTransport
import cv.core.Edit
import kotlinx.coroutines.runBlocking
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.annotation.Config
import kotlin.test.assertFalse
import kotlin.test.assertTrue

/**
 * The call site, not just the seam: with a transport wired in, a tick uploads only after the person has said yes to
 * their account, and it moves CVs in both directions once they have. Before this, sign-in authenticated and nothing
 * ever left the device.
 */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [33])
class SyncCallSiteTest {

    private class MapTransport : DocumentTransport {
        val docs = LinkedHashMap<String, Map<String, Any?>>()
        override fun get(path: String): Map<String, Any?>? = docs[path]
        override fun list(path: String): Map<String, Map<String, Any?>> =
            docs.filterKeys { it.startsWith("$path/") && '/' !in it.removePrefix("$path/") }
                .mapKeys { it.key.removePrefix("$path/") }
        override fun put(path: String, fields: Map<String, Any?>) { docs[path] = fields }
    }

    @Test fun nothingUploadsBeforeThePersonSaysYes() = runBlocking {
        val app = RuntimeEnvironment.getApplication()
        val transport = MapTransport()
        val vm = AppViewModel(app)
        vm.remoteFor = { uid -> DocumentRemoteStore(uid, transport) }

        assertFalse(vm.maySync("uid-one"), "a fresh device must not be uploadable")
        assertFalse(vm.syncNow("uid-one"), "the tick must refuse without a claimed owner")
        assertTrue(transport.docs.isEmpty(), "nothing may leave the device: ${transport.docs.keys}")
    }

    @Test fun afterTheYesTheDeviceUploadsAndTheAccountsCvsArrive() = runBlocking {
        val app = RuntimeEnvironment.getApplication()
        val transport = MapTransport()
        val remote = DocumentRemoteStore("uid-one", transport)
        val fromWeb = Edit.emptyDocument("ar", "made on the web")
        remote.pushCv(fromWeb.cvs.single())

        val vm = AppViewModel(app)
        vm.remoteFor = { uid -> DocumentRemoteStore(uid, transport) }
        val localId = vm.doc.value.cvs.first().id
        vm.edit(localId) { Edit.renameCv(it, localId, "typed on the phone") }

        vm.enableSync("uid-one")
        assertTrue(vm.maySync("uid-one"), "the yes must be recorded")
        assertTrue(vm.syncNow("uid-one"), "the tick must run for the claimed account")

        assertTrue(transport.docs.keys.any { it == "users/uid-one/cvs/$localId" }, "the phone's CV never reached the account: ${transport.docs.keys}")
        assertTrue(vm.doc.value.cvs.any { it.id == fromWeb.cvs.single().id }, "the account's CV never reached the phone")
    }

    @Test fun aBuildWithNoTransportDoesNothing() = runBlocking {
        val app = RuntimeEnvironment.getApplication()
        val vm = AppViewModel(app)
        assertFalse(vm.syncNow("uid-one"), "no transport means no tick, and no claim is invented")
    }
}
