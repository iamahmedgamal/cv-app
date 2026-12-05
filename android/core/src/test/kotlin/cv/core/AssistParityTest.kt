package cv.core

import cv.core.assist.*
import java.io.File
import kotlin.test.*
import kotlinx.serialization.json.*

/** Kotlin findings engine vs lane K goldens (inputs: contracts corpus, job text and pageCount 1 as in lane K make-goldens.ts). */
class AssistParityTest {
    private val dir = System.getProperty("contractsDir")
    private val res = File("src/test/resources")
    private val assist = Assist(AssistData { File(res, "assist/$it").readText() })
    private val job = "Key account manager. CRM and SQL required. Key account management, negotiation, forecasting. CRM tools every day."

    @Test fun corpusFindingsEqualLaneKGoldens() {
        var n = 0
        for (g in File(res, "assist-goldens").listFiles()!!.sortedBy { it.name }) {
            val name = g.name.removeSuffix(".findings.json")
            // lane K goldens were made on contracts with the pre-rename case 06; skip cases that no longer exist
            val c = File(dir, "corpus/cases").listFiles()!!.firstOrNull { it.nameWithoutExtension == name } ?: continue
            val doc = Json.parseToJsonElement(c.readText()).jsonObject
            val got = assist.runChecks(doc, doc["cvs"]!!.jsonArray[0].jsonObject["id"]!!.jsonPrimitive.content, 1, job).toJson()
            val want = Json.parseToJsonElement(g.readText())
            assertEquals(want, got, "findings differ for $name")
            n++
        }
        assertTrue(n >= 8, "compared $n cases")
        println("assist parity: $n cases identical")
    }
    @Test fun writeLaneHFindings() {
        val lab = System.getProperty("labDir") ?: return
        val cases = File(lab, "hf/findings-cases"); if (!cases.exists()) return
        val out = File("build/findings-out"); out.mkdirs()
        for (f in File(cases, "cases").listFiles()!!.sortedBy { it.name }) {
            val name = f.nameWithoutExtension
            val doc = Json.parseToJsonElement(f.readText()).jsonObject
            val exp = Json.parseToJsonElement(File(cases, "expected/$name.expect.json").readText()).jsonObject
            val pc = exp["pageCount"]?.jsonPrimitive?.intOrNull
            val id = doc["cvs"]!!.jsonArray[0].jsonObject["id"]!!.jsonPrimitive.content
            File(out, "$name.findings.json").writeText(assist.runChecks(doc, id, pc).toJson().toString())
        }
    }
    @Test fun hash16Vector() { assertEquals(16, cv.core.assist.Text.hash16("crm|key account").length) }
}
