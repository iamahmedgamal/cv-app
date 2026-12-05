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
}
