package cv.core

import java.io.File
import kotlin.test.*
import kotlinx.serialization.json.*

/** uncoveredChars vs engine v26 (engine.mjs) on resolved files; reference list written by node into labDir/unc/ref-unc.json. */
class UncoveredTest {
    @Test fun matchesEngineCaseByCase() {
        val lab = System.getProperty("labDir") ?: return
        val dir = File(lab, "unc"); if (!File(dir, "ref-unc.json").exists()) return
        val assets = File("../app/src/main/assets/pdf")
        val names = listOf("NotoSans-Regular.ttf", "NotoSans-Bold.ttf", "NotoNaskhArabic-Regular.ttf", "NotoNaskhArabic-Bold.ttf", "NotoEmoji-Regular.ttf")
        val cov = FontCoverage(names.map { File(assets, it).readBytes() })
        val ref = Json.parseToJsonElement(File(dir, "ref-unc.json").readText()).jsonObject
        var n = 0; var nonEmpty = 0
        for ((k, v) in ref) {
            val doc = Json.parseToJsonElement(File(dir, k).readText()).jsonObject
            val want = v.jsonArray.map { it.jsonPrimitive.content }
            assertEquals(want, Uncovered.find(doc, cov), "uncoveredChars differ for $k")
            n++; if (want.isNotEmpty()) nonEmpty++
        }
        assertTrue(n >= 27)
        println("uncovered parity: $n cases identical to engine v26 ($nonEmpty with uncovered characters)")
    }
}
