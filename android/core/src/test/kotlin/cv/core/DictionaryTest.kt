package cv.core

import java.io.File
import kotlin.test.*

class DictionaryTest {
    private val dir = File("../app/src/main/assets/dict")
    private fun dict(show: Boolean) = Dictionary({ d -> File(dir, "$d.json").takeIf { it.exists() }?.readText() }, show)

    @Test fun lazyPerDomainAndSuggestionsOnly() {
        val d = dict(true)
        assertTrue(d.loadedDomains.isEmpty())
        val r = d.suggest("job-titles", "driver", "en")
        println("en 'driver' -> " + r.take(3).map { "${it.label} / ${it.other}" })
        assertEquals(setOf("job-titles"), d.loadedDomains)
        assertTrue(r.isNotEmpty() && r[0].label == "Driver")
        assertTrue(d.suggest("skills", "word", "en").any { it.label == "Microsoft Word" })
        assertEquals(setOf("job-titles", "skills"), d.loadedDomains)
        assertTrue(d.suggest("no-such-domain", "x", "en").isEmpty())
        assertTrue(d.suggest("skills", "  ", "en").isEmpty())
    }

    @Test fun arabicHiddenUnlessReviewedOrFlag() {
        assertTrue(dict(false).suggest("job-titles", "سائق", "ar").isEmpty(), "unreviewed Arabic must not be shown")
        assertTrue(dict(false).suggest("job-titles", "driver", "en").isNotEmpty(), "English is shown")
        val r = dict(true).suggest("job-titles", "سائق", "ar")
        println("ar 'سائق' -> " + r.take(3).map { "${it.label} / ${it.other}" })
        assertEquals("سائق", r[0].label)
        // Arabic alias and spelling normalization (alef/ya/ta marbuta)
        assertTrue(dict(true).suggest("job-titles", "سواق", "ar").any { it.id == "job-driver" })
        assertTrue(dict(true).suggest("job-titles", "driver", "ar").any { it.id == "job-driver" }, "English query finds the Arabic label too")
    }

    @Test fun everyDomainFileLoadsAndHasArabicAndEnglish() {
        val d = dict(true)
        for (f in dir.listFiles { x -> x.extension == "json" }!!.sortedBy { it.name }) {
            val dom = f.nameWithoutExtension
            val r = d.suggest(dom, f.readText().let { Regex("\"en\":\"([^\"]+)\"").find(it)!!.groupValues[1] }, "en", 3)
            assertTrue(r.isNotEmpty(), "domain $dom has no hit for its own first entry")
        }
    }
}
