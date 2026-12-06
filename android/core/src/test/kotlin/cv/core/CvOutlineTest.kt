package cv.core

import java.io.File
import kotlin.test.*

/**
 * The outline the machine-readable exports are built from has to be the page's own lines: if it drifts, a DOCX or a
 * text export stops matching the CV it claims to be. `Resolver.expectedLines` is what the PDF gate extracts against and
 * what `CorpusTest` already holds to the goldens, so matching it is matching the goldens.
 */
class CvOutlineTest {
    private val dir = File(System.getProperty("contractsDir")!!)
    private val locales by lazy { Codec.parseLocales(File(dir, "locales.json").readText()) }
    private val catalogs by lazy {
        Catalogs(File(dir, "i18n").listFiles { f -> f.extension == "json" && !f.name.startsWith("ui") }!!
            .associate { it.nameWithoutExtension to Codec.parseCatalog(it.readText()) })
    }
    private val cases get() = File(dir, "corpus/cases").listFiles { f -> f.extension == "json" }!!.sortedBy { it.name }

    /** The outline keeps harakat, so both sides are compared in the form the PDF text layer would hold. */
    private fun norm(s: String) = Resolver.stripMarks(s.replace(Regex("[\u2066-\u2069\u200E\u200F\u202A-\u202E\u061C]"), "")).trim()

    @Test fun matchesTheLinesTheRendererPrints() {
        var checked = 0
        for (c in cases) {
            val d = Codec.parseDocument(c.readText())
            val r = Resolver.resolve(d, d.cvs[0].id, locales, catalogs)
            assertEquals(
                Resolver.expectedLines(r).map(::norm), CvOutline.of(r).map { norm(it.text) },
                "outline differs from the rendered lines for ${c.nameWithoutExtension}",
            )
            checked++
        }
        println("outline matched the rendered lines of $checked cases")
    }

    /** One joined keyword line per group, label on its own line: the rule the renderer prints and a writer must copy. */
    @Test fun tagSectionsJoinTheWayThePageJoins() {
        val c = cases.first { it.name.startsWith("11") }
        val d = Codec.parseDocument(c.readText())
        val r = Resolver.resolve(d, d.cvs[0].id, locales, catalogs)
        val lines = CvOutline.of(r)
        val labels = lines.filter { it.kind == CvOutline.Kind.GROUPLABEL }
        val tags = lines.filter { it.kind == CvOutline.Kind.TAGLINE }
        val tagItems = r.sections.flatMap { s -> s.items.filter { it.lines.size == 1 && it.lines[0].role == "tag" } }
        assertTrue(labels.isNotEmpty(), "case 11 has skill groups, so its labels must appear as their own lines")
        assertTrue(labels.all { it.text.endsWith(":") }, "every group label ends in a colon")
        assertTrue(tags.size < tagItems.size, "tags are joined into one line per group, never one line per tag")
        assertTrue(tags.any { it.text.contains("·") }, "a group with more than one tag prints them joined")
    }

    /** The roles are what a DOCX writer turns into headings and list items, so they must not all collapse to BODY. */
    @Test fun keepsTheRolesAWriterNeeds() {
        val c = cases.first { it.name.startsWith("01") }
        val d = Codec.parseDocument(c.readText())
        val kinds = CvOutline.of(Resolver.resolve(d, d.cvs[0].id, locales, catalogs)).map { it.kind }.toSet()
        for (k in listOf(CvOutline.Kind.NAME, CvOutline.Kind.CONTACT, CvOutline.Kind.SECTION, CvOutline.Kind.TITLE, CvOutline.Kind.BULLET)) {
            assertTrue(k in kinds, "case 01 must produce a $k line")
        }
    }
}
