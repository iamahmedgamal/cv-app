package cv.core

import java.io.File
import kotlin.test.*

class MarkdownTest {
    private val dir = File(System.getProperty("contractsDir")!!)
    private fun cat(l: String) = Codec.parseCatalog(File(dir, "i18n/${l.substringBefore('-')}.json").let { if (it.exists()) it else File(dir, "i18n/en.json") }.readText())

    /** Output files are compared with lane D exportMarkdown by ~/work/laned43/import/md-compare.mts (parity gate 9/9). */
    @Test fun dumpAndBasicRules() {
        val out = File("build/md-out").also { it.mkdirs() }
        for (c in File(dir, "corpus/cases").listFiles { f -> f.extension == "json" }!!.sortedBy { it.name }) {
            val d = Codec.parseDocument(c.readText())
            for (cv in d.cvs) File(out, "${c.nameWithoutExtension}.${cv.id}.md").writeText(MarkdownExport.export(d, cv.id, cv.locale, cat(cv.locale)))
        }
        val d = Codec.parseDocument(File(dir, "corpus/cases/05-ar-minimal.json").readText())
        val md = MarkdownExport.export(d, d.cvs[0].id, d.cvs[0].locale, cat(d.cvs[0].locale))
        assertTrue(md.startsWith("# ")); assertFalse(md.contains("\u2068")); assertTrue(md.endsWith("\n"))
    }

    @Test fun hiddenItemsAndContactAreAbsent() {
        val d = Codec.parseDocument(File(dir, "corpus/cases/01-ar-experienced.json").readText()); val id = d.cvs[0].id
        val h = d.copy(cvs = d.cvs.map { it.copy(fields = it.fields + mapOf("personal.phone" to FieldView(false), "experience.e1" to FieldView(false)),
            sections = it.sections.map { s -> if (s.kind == "languages") s.copy(visible = false) else s }) })
        val md = MarkdownExport.export(h, id, "en", cat("en"))
        assertFalse(md.contains("+20 100 123 4567")); assertFalse(md.contains("### Account Manager | Orange Egypt")); assertFalse(md.contains("Languages"))
        assertTrue(MarkdownExport.export(h, null, "en", cat("en")).contains("+20 100 123 4567"))
    }
}
