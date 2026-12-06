package cv.core

import java.io.File
import kotlin.test.*
import kotlinx.serialization.json.*

/**
 * The versions screen states two limits in a sentence. They are numbers about the product, so they live in
 * `ui-params.json` rather than typed into the string - and they have to be the same numbers the store enforces, or the
 * app tells the person a limit it does not keep. This is the guard that keeps the sentence honest when either budget
 * changes, in both languages and in both copies of the catalog (contracts source and the app's bundled assets).
 */
class VersionCapStringsTest {
    private val dir = File(System.getProperty("contractsDir") ?: "../../contracts")
    private val params = Json.parseToJsonElement(File(dir, "i18n/ui-params.json").readText()).jsonObject
    private val en = Json.parseToJsonElement(File(dir, "i18n/ui.en.json").readText()).jsonObject
    private val ar = Json.parseToJsonElement(File(dir, "i18n/ui.ar.json").readText()).jsonObject

    private fun param(name: String): Long =
        params["ui.versions.hint"]!!.jsonObject[name]!!.jsonObject["value"]!!.jsonPrimitive.long

    @Test fun theHintStatesTheBudgetsTheStoreEnforces() {
        assertEquals(VersionLog.MAX_VERSIONS.toLong(), param("n"), "the hint's ordinary-version count drifted from VersionLog")
        assertEquals(VersionLog.MAX_CONFLICT_VERSIONS.toLong(), param("k"), "the hint's conflict-copy count drifted from VersionLog")
    }

    @Test fun bothLanguagesCarryBothPlaceholders() {
        for ((code, catalog) in listOf("en" to en, "ar" to ar)) {
            val hint = catalog["ui.versions.hint"]?.jsonPrimitive?.content
            assertNotNull(hint, "ui.versions.hint is missing from $code")
            for (p in listOf("{n}", "{k}")) {
                assertTrue(hint.contains(p), "$code hint does not state $p: $hint")
            }
        }
    }

    @Test fun theBundledCatalogSaysTheSameThing() {
        val bundled = File("../app/src/main/assets/contract/i18n")
        for (code in listOf("en", "ar")) {
            val source = File(dir, "i18n/ui.$code.json").readText()
            val copy = File(bundled, "ui.$code.json").readText()
            val key = "ui.versions.hint"
            assertTrue(copy.contains(key), "the bundled $code catalog is missing $key, so the app shows the old sentence")
            val srcLine = source.lines().first { it.contains(key) }
            assertTrue(copy.contains(srcLine.trim()), "the bundled $code catalog drifted from contracts: ${srcLine.trim()}")
        }
        assertTrue(
            File(bundled, "ui-params.json").readText().contains("ui.versions.hint"),
            "the bundled ui-params.json has no ui.versions.hint, so the sentence would render with empty braces",
        )
    }
}
