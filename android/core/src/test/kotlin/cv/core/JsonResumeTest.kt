package cv.core

import java.io.File
import kotlin.test.*
import kotlinx.serialization.json.*

class JsonResumeTest {
    private val dir = File(System.getProperty("contractsDir")!!)
    private fun doc(n: String) = Codec.parseDocument(File(dir, "corpus/cases/$n.json").readText())
    private fun parse(s: String) = Json.parseToJsonElement(s).jsonObject

    @Test fun mapsAndExcludesSensitive() {
        val d = doc("01-ar-experienced")
        val s = JsonResumeExport.export(d, d.cvs[0].id)
        val j = parse(s)
        println("json resume 01-ar-experienced keys=${j.keys} work=${j["work"]!!.jsonArray.size} skills=${j["skills"]?.jsonArray?.size}")
        assertEquals("أحمد جمال", j["basics"]!!.jsonObject["name"]!!.jsonPrimitive.content)
        assertEquals("v1.0.0", j["meta"]!!.jsonObject["version"]!!.jsonPrimitive.content)
        assertEquals(listOf("version"), j["meta"]!!.jsonObject.keys.toList())
        for (bad in listOf("1996-12-21", "blob:photo", "مصري", "postponed", "single", "birthDate", "courses")) assertFalse(s.contains(bad), "must not export $bad")
        val w = j["work"]!!.jsonArray[0].jsonObject
        assertEquals("Orange Egypt", w["name"]!!.jsonPrimitive.content)
        assertEquals("مدير حساب", w["position"]!!.jsonPrimitive.content)
        assertEquals("2022-01", w["startDate"]!!.jsonPrimitive.content)
        assertEquals(2, w["highlights"]!!.jsonArray.size)
        assertEquals("Native speaker", j["languages"]!!.jsonArray[0].jsonObject["fluency"]!!.jsonPrimitive.content)
        assertEquals("العربية", j["languages"]!!.jsonArray[0].jsonObject["language"]!!.jsonPrimitive.content)
    }

    @Test fun englishLocalePicksEnglishSlots() {
        val d = doc("01-ar-experienced")
        val j = parse(JsonResumeExport.export(d, d.cvs[0].id, "en"))
        assertEquals("Ahmed Gamal", j["basics"]!!.jsonObject["name"]!!.jsonPrimitive.content)
        assertEquals("Managed 40 key accounts worth EGP 3.5M", j["work"]!!.jsonArray[0].jsonObject["highlights"]!!.jsonArray[0].jsonPrimitive.content)
    }

    @Test fun hiddenFieldsAreAbsentFromTheFile() {
        val d = doc("01-ar-experienced"); val id = d.cvs[0].id
        val full = parse(JsonResumeExport.export(d, id))
        assertTrue("phone" in full["basics"]!!.jsonObject); assertTrue("languages" in full)
        val hidden = d.copy(cvs = d.cvs.map { c -> c.copy(
            fields = c.fields + mapOf("personal.phone" to FieldView(false), "experience.e1.company" to FieldView(false), "experience.e1.bullets.b2" to FieldView(false), "education.d1" to FieldView(false)),
            sections = c.sections.map { if (it.kind == "languages") it.copy(visible = false) else it },
        ) })
        val j = parse(JsonResumeExport.export(hidden, id)); val s = j.toString()
        assertFalse("phone" in j["basics"]!!.jsonObject); assertFalse(s.contains("+20 100 123 4567"))
        assertFalse(j["work"]!!.jsonArray.any { it.jsonObject["name"]?.jsonPrimitive?.content == "Orange Egypt" })
        assertEquals(1, j["work"]!!.jsonArray[0].jsonObject["highlights"]!!.jsonArray.size)
        assertFalse("education" in j, "section with all items hidden is left out")
        assertFalse("languages" in j)
        // no CV chosen = whole profile
        val whole = parse(JsonResumeExport.export(hidden, null, "ar"))
        assertTrue("phone" in whole["basics"]!!.jsonObject); assertTrue("education" in whole); assertTrue("languages" in whole)
    }

    @Test fun cvOverridesAreUsed() {
        val d = doc("01-ar-experienced"); val id = d.cvs[0].id
        val o = d.copy(cvs = d.cvs.map { it.copy(overrides = it.overrides + ("personal.headline" to mapOf("ar" to "عنوان خاص"))) })
        assertEquals("عنوان خاص", parse(JsonResumeExport.export(o, id))["basics"]!!.jsonObject["label"]!!.jsonPrimitive.content)
    }

    @Test fun allCorpusCasesExportValidDatesAndNoEmptySections() {
        val ymd = Regex("^\\d{4}(-\\d{2})?$")
        for (c in File(dir, "corpus/cases").listFiles { f -> f.extension == "json" }!!.sortedBy { it.name }) {
            val d = Codec.parseDocument(c.readText())
            val j = parse(JsonResumeExport.export(d, d.cvs[0].id))
            for ((k, v) in j) if (v is JsonArray) assertTrue(v.isNotEmpty(), "${c.name}: empty section $k")
            fun walk(e: JsonElement) { when (e) { is JsonObject -> e.forEach { (k, v) -> if (k == "startDate" || k == "endDate" || k == "date") assertTrue(ymd.matches(v.jsonPrimitive.content), "${c.name} $k"); walk(v) }; is JsonArray -> e.forEach { walk(it) }; else -> {} } }
            walk(j)
        }
    }

    /** Dumps outputs for the lane D (TypeScript exportJsonResume) comparison: ~/work/laned/jr-compare.mts */
    @Test fun dumpForLaneDComparison() {
        val out = File("build/jr-out").also { it.mkdirs() }
        for (c in File(dir, "corpus/cases").listFiles { f -> f.extension == "json" }!!.sortedBy { it.name }) {
            val d = Codec.parseDocument(c.readText()); val n = c.nameWithoutExtension
            File(out, "$n.whole.en.json").writeText(JsonResumeExport.export(d, null, "en"))
            File(out, "$n.whole.ar.json").writeText(JsonResumeExport.export(d, null, "ar"))
            for (cv in d.cvs) File(out, "$n.${cv.id}.json").writeText(JsonResumeExport.export(d, cv.id, cv.locale))
        }
    }
}
