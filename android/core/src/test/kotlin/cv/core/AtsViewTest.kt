package cv.core

import java.io.File
import kotlin.test.*

class AtsViewTest {
    @Test fun oneColumnPlainTextFromResolvedCv() {
        val dir = File(System.getProperty("contractsDir")!!)
        val d = Codec.parseDocument(File(dir, "corpus/cases/01-ar-experienced.json").readText())
        val loc = Codec.parseLocales(File(dir, "locales.json").readText())
        val cat = Catalogs(File(dir, "i18n").listFiles { f -> f.extension == "json" && !f.name.startsWith("ui") }!!.associate { it.nameWithoutExtension to Codec.parseCatalog(it.readText()) })
        val t = AtsView.text(Resolver.resolve(d, d.cvs[0].id, loc, cat))
        println(t.lines().take(8).joinToString(" | "))
        assertTrue(t.startsWith("أحمد") || t.isNotBlank())
        assertFalse(t.contains("\u2066")); assertFalse(t.contains("1996"))
        assertTrue(t.contains("test.user@example.com"))
    }

    /**
     * The words the Arabic PDF loses (delivery/ARABIC-PDF-FINDING.md): the PDF text layer writes a lam-alef ligature as
     * separate RLE-wrapped runs, so العملاء reaches an extractor as اءلالعم and خلال as اللخ, and the render projection
     * strips the harakat. Plain text reads the resolved model instead of a page, so it must carry both the words and
     * their marks - this is the export an ATS can actually read.
     */
    @Test fun carriesTheWordsTheArabicPdfLoses() {
        val dir = File(System.getProperty("contractsDir")!!)
        val d = Codec.parseDocument(File(dir, "corpus/cases/01-ar-experienced.json").readText())
        val loc = Codec.parseLocales(File(dir, "locales.json").readText())
        val cat = Catalogs(File(dir, "i18n").listFiles { f -> f.extension == "json" && !f.name.startsWith("ui") }!!.associate { it.nameWithoutExtension to Codec.parseCatalog(it.readText()) })
        val t = AtsView.text(Resolver.resolve(d, d.cvs[0].id, loc, cat))
        for (w in listOf("العملاء", "خلال", "حسابًا")) assertTrue(t.contains(w), "the plain-text export must carry $w")
    }

    /**
     * One walk: the screen and the exports read the same outline, so the screen cannot promise a document the file does
     * not hold. Case 11 is the one that used to disagree - its skill groups printed one line per tag on screen while the
     * page joined them.
     */
    @Test fun showsTheSameLinesTheExportsWrite() {
        val dir = File(System.getProperty("contractsDir")!!)
        val d = Codec.parseDocument(File(dir, "corpus/cases/11-ar-skill-groups.json").readText())
        val loc = Codec.parseLocales(File(dir, "locales.json").readText())
        val cat = Catalogs(File(dir, "i18n").listFiles { f -> f.extension == "json" && !f.name.startsWith("ui") }!!.associate { it.nameWithoutExtension to Codec.parseCatalog(it.readText()) })
        val r = Resolver.resolve(d, d.cvs[0].id, loc, cat)
        assertEquals(CvOutline.of(r).filter { it.text.isNotEmpty() }.map { it.text }, AtsView.lines(r).filter { it.isNotEmpty() })
        assertTrue(AtsView.text(r).contains("  ·  "), "a skill section shows the joined keyword line a screener receives")
    }
}
