package cv.core

import app.cvbuilder.importer.PaginationMarker
import app.cvbuilder.importer.parseCvLines
import kotlinx.serialization.json.JsonObject
import kotlin.test.*

class NativePaginationCoverTest {
    @Test fun exactIsolatedMarkersOnly() {
        for (s in listOf("Page 1 of 2", "PAGE 1/2", "• Page 02 of 02", "\u200fصفحة ١ من ٢", "الصفحة ۲/۳", "Page\u00a01 of 2")) assertTrue(PaginationMarker.isMarker(s), s)
        for (s in listOf("Page 0 of 2", "Page 3 of 2", "Page 1", "Read Page 1 of 2", "Page 1 of 2 redesign", "صفحة ١ من ٢ للعملاء", "1/2", "Page 1 of 2\nGrew sales")) assertFalse(PaginationMarker.isMarker(s), s)
        assertEquals("first\r\nlegitimate Page 1 of 2 sentence\nlast", PaginationMarker.withoutMarkers("first\r\nPage 1 of 2\r\nlegitimate Page 1 of 2 sentence\nصفحة ١ من ٢\nlast"))
    }

    @Test fun englishParserSkipsOnlyIsolatedMarker() {
        val original = listOf("Nour Example", "nour@example.invalid", "Experience", "Analyst | Example Studio | 2020 - 2023", "- Improved reporting 12%", "- Read Page 1 of 2 for the procedure")
        val inserted = original.take(5) + "Page 1 of 2" + original.drop(5)
        assertEquals(parseCvLines(original)["profile"], parseCvLines(inserted)["profile"])
    }

    @Test fun arabicParserSkipsOnlyIsolatedMarker() {
        val original = listOf("نور مثال", "nour@example.invalid", "الخبرة العملية", "محللة أعمال | شركة مثال | 2020 - 2023", "- أعددت التقارير الشهرية")
        assertEquals(parseCvLines(original)["profile"], parseCvLines(original + "الصفحة ١ من ٢")["profile"])
    }

    private fun resolved(locale: String): ResolvedCv {
        val ar = locale == "ar"
        fun run(t: String) = Run(t, if (ar) "rtl" else "ltr", "text")
        fun section(kind: String, role: String, vararg strings: String) = ResolvedSection(kind, kind, run(kind), listOf(ResolvedItem("id-$kind", strings.map { Line(role, listOf(run(it))) })))
        return ResolvedCv(1, locale, if (ar) "rtl" else "ltr", "a4", "clean-1", JsonObject(emptyMap()),
            Header(listOf(run(if (ar) "نور مثال" else "Nour Example")), listOf(Contact(listOf(run("PRIVATE-CONTACT")))), null, listOf(run(if (ar) "محللة أعمال" else "Analyst"))),
            listOf(section("summary","body",if (ar) "خبرة في التقارير" else "Reporting experience"),
                section("experience","bullet",if (ar) "الصفحة ١ من ٩٩" else "Page 1 of 99",if (ar) "أعددت 12 تقريرًا" else "Prepared 12 reports",if (ar) "تابعت 12 تقرير" else "Improved reporting 10%"),
                section("references","body","PRIVATE-REFERENCE")), Footer("Page","of","0123456789"), emptyList())
    }

    @Test fun coverUsesVisibleFactsNotFooterContactOrHiddenFields() {
        for (lang in listOf("ar","en")) {
            val f = FactualCoverDraft.facts(resolved(lang))
            val result = FactualCoverDraft.draft(f,lang,"","",true,true)
            assertTrue(f.example.isNotBlank())
            assertTrue(result.contains(f.example))
            assertFalse(result.contains("99"))
            assertFalse(result.contains("PRIVATE"))
            assertFalse(result.contains("Page 1 of"))
            assertFalse(result.contains("الصفحة"))
            val omitted = FactualCoverDraft.draft(f,lang,"","",false,false)
            assertFalse(omitted.contains(f.example))
            assertFalse(omitted.contains(f.summary))
        }
    }
}
