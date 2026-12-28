package cv.app

import cv.core.LayoutVersion
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNotNull
import kotlin.test.assertNull
import kotlin.test.assertTrue

class TemplateSampleTest {
    @Test fun exactRouteAndLocale() {
        val ids = mutableSetOf<Int>()
        for ((version, hash) in LayoutVersion.hashes) {
            for (variant in if (version == "native-legacy") listOf("a") else listOf("a", "b")) {
                val route = LayoutVersion.Route.Selected(version, variant, hash)
                for (lang in listOf("ar", "en")) {
                    assertTrue(ids.add(assertNotNull(TemplateSample.atlas(route, lang))))
                }
                assertNull(TemplateSample.atlas(route, "fr"))
                assertNull(TemplateSample.atlas(route.copy(sha256 = "incorrect"), "en"))
            }
        }
        assertEquals(14, ids.size)
        assertNull(TemplateSample.atlas(LayoutVersion.Route.ChoiceRequired, "ar"))
        assertNull(TemplateSample.atlas(LayoutVersion.Route.Blocked("unknown-layout"), "en"))
        assertNull(TemplateSample.atlas(LayoutVersion.Route.Selected("native-legacy", "b", LayoutVersion.hashes.getValue("native-legacy")), "en"))
    }

    @Test fun sixExactTilesAndNoGuessing() {
        val ids = listOf("clean-1", "classic-1", "minimal-1", "executive-1", "creative-1", "organised-1")
        ids.forEachIndexed { index, id -> assertEquals(index, TemplateSample.tile(id)) }
        assertNull(TemplateSample.tile("institutional-1"))
        assertNull(TemplateSample.tile("unknown"))
    }
}
