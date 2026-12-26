package cv.core

import java.io.File
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertTrue

/**
 * Every catalog key that carries ICU plural syntax must format cleanly in en and ar through the same IcuFormat the app
 * uses, with no leftover braces, no key-marker fallback, and the count always visible - as a numeral, or, in Arabic, as
 * the word the language uses for 1 and 2.
 */
class IcuCatalogPluralTest {
    private val contracts = File(System.getProperty("contractsDir") ?: "../contracts")

    private fun catalog(code: String): Map<String, String> =
        Codec.parseCatalog(File(contracts, "i18n/$code.json").readText())

    private val dump = StringBuilder()

    private val nameRe = Regex("""\{([a-zA-Z_][a-zA-Z0-9_]*)[,}]""")

    private fun argsFor(raw: String, n: Long): Map<String, Any> =
        nameRe.findAll(raw).map { it.groupValues[1] }.toSet().associate { if (it == "n") it to n else it to "x" }

    @Test fun pluralKeysFormatInBothLocales() {
        val ns = listOf(0L, 1L, 2L, 3L, 11L, 100L)
        for (code in listOf("en", "ar")) {
            val cat = catalog(code)
            // Every key carrying plural syntax, so a new one is covered the day it lands.
            val keys = (cat.filterValues { it.contains(", plural,") }.keys + "label.years").distinct().sorted()
            for (k in keys) {
                val raw = cat[k] ?: error("$code missing $k")
                val isPlural = raw.contains(", plural,")
                val out = ns.map { IcuFormat.format(raw, code, argsFor(raw, it)) }
                println("$code $k raw=$raw -> ${out.joinToString(" | ")}")
                dump.append("$code $k: raw=").append(raw).append("\n  -> ").append(out.joinToString(" | ")).append('\n')
                for ((i, s) in out.withIndex()) {
                    assertFalse(s.contains('{') || s.contains('}'), "$code $k n=${ns[i]} left braces: $s")
                    assertFalse(s.contains('\u27E6'), "$code $k n=${ns[i]} fell back to key marker")
                    // The rule, with no per-key exception left: an Arabic plural block writes 1 and 2 as a word
                    // («مرة واحدة», «مرتين», «شهرين», «كلمتان», «سنة واحدة», «سنتان») and carries no numeral; every other
                    // count, in every language, keeps one.
                    if (code == "ar" && isPlural && ns[i] in 1L..2L) {
                        assertFalse(s.contains(ns[i].toString()), "$code $k n=${ns[i]} kept a numeral Arabic fuses: $s")
                    } else {
                        assertTrue(s.contains(ns[i].toString()), "$code $k n=${ns[i]} lost the number: $s")
                    }
                }
                assertEquals(ns.size, out.toSet().size, "$code $k: two counts rendered the same: ${out.joinToString(" | ")}")
            }
        }
        File(System.getProperty("java.io.tmpdir"), "icu-plural-out.txt").writeText(dump.toString(), Charsets.UTF_8)
    }

    /** Every key in every shipped locale formats without leaving braces when given a number, so no plural syntax is unhandled. */
    @Test fun noShippedValueLeavesBracesForNumericFill() {
        val codes = File(contracts, "i18n").listFiles { f -> f.extension == "json" && !f.name.startsWith("ui") }!!.map { it.nameWithoutExtension }
        var checked = 0
        for (code in codes) for ((k, raw) in catalog(code)) {
            if (!raw.contains('{')) continue
            val out = IcuFormat.format(raw, code, argsFor(raw, 3L), listOf(3L, "x", 1L))
            checked++
            assertFalse(out.contains('{') || out.contains('}'), "$code $k left braces: $out")
        }
        println("brace-free check: $checked templated values across ${codes.size} locales")
        assertTrue(checked > 0)
    }
}
