package cv.app

import android.content.Intent
import com.google.zxing.BinaryBitmap
import com.google.zxing.MultiFormatReader
import com.google.zxing.RGBLuminanceSource
import com.google.zxing.common.HybridBinarizer
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.annotation.Config
import kotlin.test.assertEquals
import kotlin.test.assertNotEquals

@RunWith(RobolectricTestRunner::class)
@Config(sdk=[33])
class WebsiteLinkTest {
    @Test fun defaultsLegacySettingsAndUserOverrideProduceIdenticalQrShareOpenUrl() {
        val settings=Settings.of(RuntimeEnvironment.getApplication())
        assertEquals(WebsiteLink.DEFAULT,settings.websiteAddress)
        settings.websiteAddress="https://example.invalid/cv"
        assertEquals(WebsiteLink.DEFAULT,settings.websiteAddress)
        for (url in listOf(settings.websiteAddress,"https://example.org/custom-cv")) {
            settings.websiteAddress=url
            val saved=settings.websiteAddress
            assertEquals(url,saved)
            assertNotEquals("https://example.invalid/cv",saved)
            assertEquals(saved,WebsiteLink.share(saved).getStringExtra(Intent.EXTRA_TEXT))
            assertEquals(saved,WebsiteLink.open(saved).dataString)
            val m=WebsiteLink.matrix(saved)
            val pixels=IntArray(m.width*m.height){i->if(m[i%m.width,i/m.width]) 0xFF000000.toInt() else 0xFFFFFFFF.toInt()}
            val code=MultiFormatReader().decode(BinaryBitmap(HybridBinarizer(RGBLuminanceSource(m.width,m.height,pixels))))
            assertEquals(saved,code.text)
        }
    }
}
