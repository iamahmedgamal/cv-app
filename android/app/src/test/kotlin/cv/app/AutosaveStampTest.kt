package cv.app

import cv.core.Edit
import java.io.File
import java.util.concurrent.TimeUnit
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.shadows.ShadowLooper
import org.robolectric.annotation.Config
import kotlin.test.assertEquals
import kotlin.test.assertNotNull
import kotlin.test.assertTrue

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [33])
class AutosaveStampTest {
    private fun awaitSaved(vm: AppViewModel) {
        val deadline = System.currentTimeMillis() + 8000
        while (System.currentTimeMillis() < deadline) {
            ShadowLooper.idleMainLooper(450, TimeUnit.MILLISECONDS)
            if (vm.saveState.value == SaveState.SAVED) return
            Thread.sleep(15)
        }
        assertEquals(SaveState.SAVED, vm.saveState.value)
    }

    @Test fun ordinaryEditWithinVersionWindowGetsANewStampWithoutANewVersion() {
        val app = RuntimeEnvironment.getApplication()
        val vm = AppViewModel(app)
        val id = vm.doc.value.cvs.first().id
        vm.edit(id) { Edit.renameCv(it, id, "first autosave") }
        awaitSaved(vm)
        val disk = FileCvStore(File(app.filesDir, "cv"))
        val first = disk.load()!!.cvs.first { it.id == id }
        val firstAt = assertNotNull(first.updatedAtMillis)
        val versionIdsBefore = vm.versions(id).map { it.id }
        val versionsBefore = versionIdsBefore.size
        assertTrue(versionsBefore > 0, "first save must establish the two-minute version window")
        Thread.sleep(20)
        vm.edit(id) { Edit.renameCv(it, id, "second autosave") }
        awaitSaved(vm)
        val second = disk.load()!!.cvs.first { it.id == id }
        assertEquals("second autosave", second.name)
        assertTrue(assertNotNull(second.updatedAtMillis) > firstAt, "ordinary autosave must move the timestamp within the version window")
        assertEquals(versionsBefore, vm.versions(id).size, "timestamping must not create an extra version snapshot")
        assertEquals(versionIdsBefore, vm.versions(id).map { it.id }, "existing version identities must survive autosave")
    }
}
