package cv.app

import android.content.pm.PackageManager
import org.junit.Assume.assumeTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.annotation.Config
import kotlin.test.*

@RunWith(RobolectricTestRunner::class)
@Config(sdk=[33])
class OfflineLabIsolationTest {
    @Test fun labUsesItsOwnPackageAndHasNoCloudPermissionOrProvider() {
        assumeTrue(BuildConfig.CV_OFFLINE_LAB && !BuildConfig.CV_AI_CONNECTED_LAB)
        val ctx = RuntimeEnvironment.getApplication()
        val pm = ctx.packageManager
        assertEquals("app.cvbuilder.local.lab", ctx.packageName)
        assertEquals("CVLineo Test", ctx.getString(R.string.app_name))
        @Suppress("DEPRECATION")
        val permissions = pm.getPackageInfo(ctx.packageName, PackageManager.GET_PERMISSIONS).requestedPermissions.orEmpty()
        assertFalse("android.permission.INTERNET" in permissions)
        assertNull(pm.resolveContentProvider(ctx.packageName + ".firebaseinitprovider", 0))
        val files = assertNotNull(pm.resolveContentProvider(ctx.packageName + ".files", 0))
        assertFalse(files.exported)
        assertTrue(files.grantUriPermissions)
        OfflineLabAccountController.signIn()
        assertEquals(cv.core.AccountState.SignedOut, OfflineLabAccountController.state())
    }
}
