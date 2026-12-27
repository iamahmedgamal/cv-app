package cv.app

import org.junit.Assert.*
import org.junit.Test

class HomeVisualPlanTest {
    @Test fun welcomeOnlyForEmptyCollection() {
        assertTrue(homeVisualPlan(0,390,1f).showWelcome)
        assertFalse(homeVisualPlan(1,390,1f).showWelcome)
        assertFalse(homeVisualPlan(20,390,1f).showWelcome)
    }
    @Test fun narrowOrLargeFontStacksActions() {
        assertTrue(homeVisualPlan(1,320,1f).stackActions)
        assertTrue(homeVisualPlan(1,390,2f).stackActions)
        assertTrue(homeVisualPlan(1,360,1.3f).stackActions)
        assertFalse(homeVisualPlan(1,360,1f).stackActions)
    }
    @Test fun decorativeGlyphOnlyWhenContentHasRoom() {
        assertTrue(homeVisualPlan(1,390,1f).showFileGlyph)
        assertFalse(homeVisualPlan(1,389,1f).showFileGlyph)
        assertFalse(homeVisualPlan(1,390,1.3f).showFileGlyph)
        assertFalse(homeVisualPlan(0,390,1f).showFileGlyph)
    }
}
