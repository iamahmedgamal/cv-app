package cv.core

import java.io.File
import kotlin.test.Test
import kotlin.test.assertTrue
import kotlinx.serialization.json.*

/**
 * Fit-selection parity, Kotlin side.
 *
 * This test asserts almost nothing by itself: it runs the shipped [chooseFit] over engine-pdf/web/fit-cases.json and
 * writes one line per case to build/fit-parity/kotlin.txt. CI then runs engine-pdf/web/choosefit-js.mjs - which extracts
 * engine.mjs's own chooseFit from the source text and runs it over the same table - and diffs the two files. The diff is
 * the proof; two implementations described as "the same rule" is a claim.
 */
class FitParityTest {
    private val table = File("../../engine-pdf/web/fit-cases.json")
    private val out = File("build/fit-parity/kotlin.txt")

    @Test fun writesTheSelectionForEveryCase() {
        val cases = Json.parseToJsonElement(table.readText()).jsonObject["cases"]!!.jsonArray
        assertTrue(cases.size > 1000, "the shared case table has to be there: ${table.absolutePath}")
        val sb = StringBuilder()
        for (c in cases) {
            val o = c.jsonObject
            val pages = o["pages"]!!.jsonArray.map { it.jsonPrimitive.int }
            val target = o["target"]!!.jsonPrimitive.int
            val pick = chooseFit(pages, target)
            sb.append(pick.level).append(' ').append(if (pick.reached) 1 else 0).append('\n')
        }
        out.parentFile.mkdirs()
        out.writeText(sb.toString())
    }
}
