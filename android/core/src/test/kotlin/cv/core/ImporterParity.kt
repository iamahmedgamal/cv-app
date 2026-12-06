package cv.core
// Parity runner: for each kotlin/tests/data/*.json, run the Kotlin port and compare to the TS golden.
// Compile: kotlinc src/app/cvbuilder/importer/*.kt tests/Parity.kt -include-runtime -d parity.jar
// Run:     java -cp parity.jar ParityKt tests/data
import app.cvbuilder.importer.*
import java.io.File

@Suppress("UNCHECKED_CAST")
fun runImporterParity(dir: File): Triple<Int, Int, String> {
    val files = dir.listFiles { f -> f.name.endsWith(".json") }!!.sortedBy { it.name }
    var pass = 0; var fail = 0
    val failures = StringBuilder()
    for (f in files) {
        val doc = Json.parse(f.readText()).asMap()
        if (doc.containsKey("pages")) {
            // layout case: run pageLines per page on dumped pdf.js items, compare to TS golden (values rounded to 4dp)
            fun rd(v: Double) = Math.round(v * 10000) / 10000.0
            fun item(m: Any?) : PdfItem { val o = m.asMap(); return PdfItem(o["str"] as String, (o["x"] as Number).toDouble(), (o["y"] as Number).toDouble(), (o["w"] as Number).toDouble(), (o["h"] as Number).toDouble(), ((o["page"] as Number).toInt())) }
            val rtlDoc = doc["rtlDoc"] as Boolean
            val lines = mutableListOf<Any?>()
            var columns = 1; var table = false
            for (pg in doc["pages"].asList()) {
                val p = pg.asMap()
                val r = pageLines(p["items"].asList().map(::item), (p["width"] as Number).toDouble(), rtlDoc)
                columns = maxOf(columns, r.columns); table = table || r.table
                for (l in r.lines) { val o = JObj(); o["text"] = l.text; o["page"] = l.page.toDouble(); o["y"] = rd(l.y); o["x0"] = rd(l.x0); o["x1"] = rd(l.x1); o["col"] = l.col.toDouble(); o["band"] = l.band.toDouble(); lines.add(o) }
            }
            val exp = JObj(); exp["columns"] = columns.toDouble(); exp["table"] = table; exp["lines"] = lines
            val result = Json.canonical(exp)
            val golden = Json.canonical(Json.parse(f.readText()).asMap()["expected"])
            if (result == golden) pass++
            else {
                fail++
                var i = 0
                while (i < minOf(result.length, golden.length) && result[i] == golden[i]) i++
                val ctx = 120
                failures.append("FAIL ${f.name} @char $i\n  expected: ...${golden.substring(maxOf(0, i - ctx), minOf(golden.length, i + ctx))}\n  actual:   ...${result.substring(maxOf(0, i - ctx), minOf(result.length, i + ctx))}\n")
            }
            continue
        }
        val name = doc["name"] as String
        val kind = doc["kind"] as String
        val opts = (doc["opts"] as? Map<String, Any?>) ?: emptyMap()
        var expected = doc["expected"] as? String
        var expectError = doc["expectError"] as? String
        if (kind == "docx") {
            val exp = doc["expected"].asMap()
            if (exp.containsKey("error")) expectError = exp["error"] as String
            else expected = Json.canonical(exp["lines"])
        }
        val result = try {
            when (kind) {
                "parse" -> Json.canonical(parseCvLines(doc["input"].asList(), ParseOptions(source = doc["source"] as String)))
                "jsonresume-import" -> Json.canonical(importJsonResume(if (doc.containsKey("docText")) doc["docText"] else doc["doc"], opts["locale"] as? String))
                "export-json" -> Json.canonical(exportJsonResume(doc["doc"], opts["locale"] as? String, opts["cvId"] as? String))
                "export-md" -> exportMarkdown(doc["doc"], opts["cvId"] as? String, opts["locale"] as? String, (opts["strings"] as? Map<String, Any?>)?.mapValues { it.value as String })
                "export-backup" -> exportBackup(doc["doc"])
                "import-backup" -> Json.canonical(importBackup(doc["docText"]))
                "validate-backup" -> Json.canonical(validateBackup(doc["doc"]).map { i -> val o = JObj(); o["key"] = i.key; o["params"] = i.params; o })
                "docx" -> {
                    val bytes = java.io.File(f.parentFile, name + ".docx").readBytes()
                    Json.canonical(app.cvbuilder.importer.Docx.extract(bytes))
                }
                "linkedin-csv" -> Json.canonical(importLinkedInCsv(doc["files"].asMap().mapValues { it.value as String }))
                "human-error" -> {
                    val e = doc["error"].asMap()
                    val err: Any = if (e.containsKey("code")) ImportError(e["code"] as String, "x") else e
                    Json.canonical(humanError(err, opts["locale"] as? String))
                }
            else -> "UNKNOWN KIND $kind"
            }
        } catch (e: ImportError) {
            if (expectError != null && e.code == expectError) { pass++; continue }
            "ERROR ${e.code}"
        } catch (e: Exception) {
            "EXCEPTION ${e.javaClass.simpleName}: ${e.message}"
        }
        if (expectError != null) {
            fail++
            failures.append("FAIL $name: expected error $expectError, got result\n")
            continue
        }
        if (result == expected) pass++
        else {
            fail++
            var i = 0
            while (i < minOf(result.length, expected!!.length) && result[i] == expected[i]) i++
            val ctx = 80
            failures.append("FAIL $name @char $i\n  expected: ...${expected!!.substring(maxOf(0, i - ctx), minOf(expected.length, i + ctx))}\n  actual:   ...${result.substring(maxOf(0, i - ctx), minOf(result.length, i + ctx))}\n")
        }
    }
    return Triple(pass, fail, failures.toString())
}
