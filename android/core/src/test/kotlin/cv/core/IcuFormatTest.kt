package cv.core

import kotlin.test.*

class IcuFormatTest {
    private val pages = "{n, plural, one {صفحة واحدة} two {صفحتان} few {# صفحات} other {# صفحة}}"
    @Test fun arabicCounts() {
        fun f(n: Int) = IcuFormat.format(pages, "ar", mapOf("n" to n))
        assertEquals("0 صفحة", f(0)); assertEquals("صفحة واحدة", f(1)); assertEquals("صفحتان", f(2))
        assertEquals("3 صفحات", f(3)); assertEquals("11 صفحة", f(11)); assertEquals("100 صفحة", f(100))
        assertEquals("10 صفحات", f(10)); assertEquals("102 صفحة", f(102))
    }
    @Test fun arabicCategories() {
        val c = { n: Long -> IcuFormat.category("ar", n) }
        assertEquals(listOf("zero", "one", "two", "few", "many", "other", "other", "few", "many"), listOf(0L, 1, 2, 3, 11, 100, 101, 103, 111).map(c))
    }
    @Test fun englishAndNamed() {
        assertEquals("1 page", IcuFormat.format("{n, plural, one {# page} other {# pages}}", "en", mapOf("n" to 1)))
        assertEquals("5 pages", IcuFormat.format("{n, plural, one {# page} other {# pages}}", "en", mapOf("n" to 5)))
        assertEquals("About 11 MB once", IcuFormat.format("About {mb} MB once", "en", mapOf("mb" to 11)))
    }
    @Test fun positionalFillsNamed() {
        assertEquals("Last 10 saved", IcuFormat.format("Last {n} saved", "en", positional = listOf(10)))
        assertEquals("30 يومًا", IcuFormat.format("{days, plural, other {# يومًا}}", "ar", positional = listOf(30)))
    }
    @Test fun exactMatch() { assertEquals("none", IcuFormat.format("{n, plural, =0 {none} other {#}}", "en", mapOf("n" to 0))) }
}
