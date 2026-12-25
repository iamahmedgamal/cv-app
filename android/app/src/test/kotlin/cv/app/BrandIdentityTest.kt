package cv.app

import android.graphics.drawable.AdaptiveIconDrawable
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.annotation.Config
import kotlin.test.assertEquals
import kotlin.test.assertTrue

@RunWith(RobolectricTestRunner::class)
@Config(sdk=[33])
class BrandIdentityTest {
    @Test @Config(qualifiers="en") fun latinLabelAndAboutUseApprovedBrand() {
        val ctx=RuntimeEnvironment.getApplication()
        assertEquals("CVLineo",ctx.getString(R.string.app_name))
        assertTrue(UiStrings(ctx).get("en","ui.about.p1").contains("CVLineo"))
    }
    @Test @Config(qualifiers="ar") fun arabicLabelAndAboutUseApprovedTransliteration() {
        val ctx=RuntimeEnvironment.getApplication()
        assertEquals("سي في لينيو",ctx.getString(R.string.app_name))
        assertTrue(UiStrings(ctx).get("ar","ui.about.p1").contains("سي في لينيو"))
    }
    @Test fun launcherAndUiMarkUseApprovedAdaptiveResources() {
        val ctx=RuntimeEnvironment.getApplication()
        assertTrue(ctx.getDrawable(R.drawable.ic_launcher) is AdaptiveIconDrawable)
        assertTrue(ctx.getDrawable(R.drawable.cvlineo_mark)!=null)
    }
}
