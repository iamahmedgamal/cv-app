package cv.app

import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.luminance
import org.junit.Test
import kotlin.test.assertTrue

class StudioChromeTest {
    @Test fun chromeSemanticTextAndActionsMeetAaInBothModes() {
        val base = ThemeColors(Color.Black, Color.Black, Color.Black, Color.White, Color.White, Color.White, Color.Black, Color.White, Color.Red, Color.Black)
        for (dark in listOf(false, true)) {
            val c = studioChrome(base, dark)
            fun contrast(a: Color, b: Color): Float {
                val x = a.luminance(); val y = b.luminance()
                return (maxOf(x,y)+0.05f)/(minOf(x,y)+0.05f)
            }
            for (bg in listOf(c.surface,c.surfaceDim,c.surfaceRaised)) for (fg in listOf(c.ink,c.muted,c.primary,c.danger))
                assertTrue(contrast(fg,bg) >= 4.5f, "dark=$dark foreground=$fg background=$bg")
            assertTrue(contrast(c.onPrimary,c.primary)>=4.5f)
        }
    }
}
