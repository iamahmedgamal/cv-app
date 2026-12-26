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
class ConnectedPolicyLabIsolationTest {
    @Test fun distinctConnectedLabHasNoCloudProviderOrRealLogin() {
        assumeTrue(BuildConfig.CV_AI_CONNECTED_LAB)
        val ctx = RuntimeEnvironment.getApplication()
        val pm = ctx.packageManager
        assertTrue(BuildConfig.CV_OFFLINE_LAB && BuildConfig.CV_AI_POLICY_LAB)
        assertEquals("app.cvbuilder.local.lab.ai", ctx.packageName)
        assertEquals("CVLineo AI Test", ctx.getString(R.string.app_name))
        assertTrue(BuildConfig.CV_AI_LAB_PORT in 1024..65535)
        @Suppress("DEPRECATION")
        val permissions = pm.getPackageInfo(ctx.packageName, PackageManager.GET_PERMISSIONS).requestedPermissions.orEmpty()
        assertTrue("android.permission.INTERNET" in permissions)
        assertNull(pm.resolveContentProvider(ctx.packageName + ".firebaseinitprovider", 0))
        OfflineLabAccountController.signIn()
        assertEquals(cv.core.AccountState.SignedOut, OfflineLabAccountController.state())
    }
}
