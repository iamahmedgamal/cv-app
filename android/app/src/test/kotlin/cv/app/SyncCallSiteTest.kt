package cv.app

import cv.core.DocumentRemoteStore
import cv.core.DocumentTransport
import cv.core.Edit
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.async
import kotlinx.coroutines.CoroutineStart
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.withTimeout
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.annotation.Config
import java.io.File
import kotlin.test.assertEquals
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
        vm.onSession("uid-one")
        val localId = vm.doc.value.cvs.first().id
        vm.edit(localId) { Edit.renameCv(it, localId, "typed on the phone") }

        assertTrue(vm.enableSync("uid-one"))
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

    @Test fun eachVerifiedAccountGrantsConsentIndependentlyWithoutSharingGuestOrOtherCvs() = runBlocking {
        val app = RuntimeEnvironment.getApplication()
        val transport = MapTransport()
        val vm = AppViewModel(app)
        val guestId = vm.doc.value.cvs.first().id
        vm.edit(guestId) { Edit.renameCv(it, guestId, "guest sentinel") }
        assertFalse(vm.enableSync("A"))
        vm.onSession("A")
        val aId = vm.doc.value.cvs.first().id
        vm.edit(aId) { Edit.renameCv(it, aId, "account A sentinel") }
        assertTrue(vm.enableSync("A"))
        vm.remoteFor = { uid -> DocumentRemoteStore(uid, transport) }
        assertTrue(vm.syncNow("A"))
        assertTrue(transport.docs.keys.any { it == "users/A/cvs/$aId" })
        vm.onSession("B")
        assertFalse(vm.maySync("A"))
        assertFalse(vm.maySync("B"))
        assertFalse(vm.enableSync("A"))
        assertFalse(vm.syncNow("A"))
        assertFalse(vm.syncNow("B"))
        val bId = vm.doc.value.cvs.first().id
        vm.edit(bId) { Edit.renameCv(it, bId, "account B sentinel") }
        // Avoid background work in this test; the real call site is exercised by the explicit tick.
        vm.remoteFor = null
        assertTrue(vm.enableSync("B"))
        vm.remoteFor = { uid -> DocumentRemoteStore(uid, transport) }
        assertTrue(vm.syncNow("B"))
        assertTrue(transport.docs.keys.any { it == "users/B/cvs/$bId" })
        assertFalse(transport.docs.filterKeys { it.startsWith("users/B/") }.values.toString().contains("account A sentinel"))
        assertFalse(transport.docs.values.toString().contains("guest sentinel"))
        vm.onSession("A")
        assertTrue(vm.maySync("A"))
        assertEquals("account A sentinel", vm.doc.value.cvs.first { it.id == aId }.name)
        vm.onSession(null)
        assertFalse(vm.maySync("A"))
        assertFalse(vm.syncNow("A"))
        assertEquals("guest sentinel", vm.doc.value.cvs.first { it.id == guestId }.name)
    }

    @Test fun legacyGlobalClaimIsUntouchedAndDoesNotAutoEnableAnyAccount() = runBlocking {
        val app = RuntimeEnvironment.getApplication()
        val legacy = LocalOwnershipStore(app.filesDir)
        legacy.claim("A", true)
        val legacyFile = File(app.filesDir, "ownership.json")
        val original = legacyFile.readText()
        val vm = AppViewModel(app)
        val transport = MapTransport()
        vm.remoteFor = { uid -> DocumentRemoteStore(uid, transport) }
        vm.onSession("A")
        assertFalse(vm.maySync("A"))
        assertFalse(vm.syncNow("A"))
        vm.onSession("B")
        assertFalse(vm.maySync("B"))
        assertFalse(vm.syncNow("B"))
        assertTrue(transport.docs.isEmpty())
        vm.remoteFor = null
        assertTrue(vm.enableSync("B"))
        assertEquals(original, legacyFile.readText())
        assertTrue(vm.maySync("B"))
    }

    @Test fun corruptPerAccountConsentRequiresExplicitRepairAndPreservesTheBrokenRecord() = runBlocking {
        val app = RuntimeEnvironment.getApplication()
        val root = LocalCollectionRouter(app.filesDir).account("A")
        root.mkdirs()
        val marker = File(root, "ownership.json");marker.writeText("corrupt ownership sentinel")
        val vm = AppViewModel(app)
        val transport = MapTransport()
        vm.remoteFor = { uid -> DocumentRemoteStore(uid, transport) }
        vm.onSession("A")
        assertFalse(vm.maySync("A"))
        assertFalse(vm.syncNow("A"))
        assertTrue(transport.docs.isEmpty())
        assertEquals("corrupt ownership sentinel",marker.readText())
        vm.remoteFor = null
        assertTrue(vm.enableSync("A"))
        assertTrue(vm.maySync("A"))
        assertEquals("A",LocalOwnershipStore(root).read().ownerUid)
        assertTrue(root.listFiles().orEmpty().any { it.name.startsWith("ownership.corrupt.") && it.readText() == "corrupt ownership sentinel" })
    }

    @Test fun aTickQueuedForAnOldSessionCannotFallBackToTheGuestCollection() = runBlocking {
        val app = RuntimeEnvironment.getApplication()
        val vm = AppViewModel(app)
        val guestId = vm.doc.value.cvs.first().id
        vm.edit(guestId) { Edit.renameCv(it, guestId, "private guest sentinel") }
        vm.onSession("A")
        val aId = vm.doc.value.cvs.first().id
        vm.edit(aId) { Edit.renameCv(it, aId, "account A only") }
        assertTrue(vm.enableSync("A"))
        val backing = MapTransport()
        val entered = CompletableDeferred<Unit>()
        val gate = CountDownLatch(1)
        val transport = object : DocumentTransport {
            override fun get(path: String): Map<String, Any?>? {
                if (entered.complete(Unit)) check(gate.await(10,TimeUnit.SECONDS))
                return backing.get(path)
            }
            override fun list(path: String) = backing.list(path)
            override fun put(path: String, fields: Map<String, Any?>) = backing.put(path,fields)
        }
        vm.remoteFor = { uid -> DocumentRemoteStore(uid, transport) }
        val first = async { vm.syncNow("A") }
        try {
            withTimeout(10000) { entered.await() }
            // Starts inline up to the held sync mutex, after capturing consent and the account's epoch.
            val queued = async(start=CoroutineStart.UNDISPATCHED) { vm.syncNow("A") }
            vm.onSession(null)
            gate.countDown()
            assertFalse(first.await())
            assertFalse(queued.await())
            assertEquals("private guest sentinel",vm.doc.value.cvs.first { it.id==guestId }.name)
            assertFalse(backing.docs.values.toString().contains("private guest sentinel"))
        } finally { gate.countDown() }
    }
}
