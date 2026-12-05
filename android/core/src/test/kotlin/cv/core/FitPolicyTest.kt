package cv.core

import kotlin.test.*

/**
 * The pure fit rule. The measured cases are engine v18's (engine-pdf/web/fit-rule-test.mjs): 06 and H06-en are 3 pages
 * natural and 3 compressed, H06-ar is 4 natural and 3 compressed, run at targets 3 and 2.
 *
 * The selection itself is exercised end to end over the real engine in FitSelectionTest; this file is only the arithmetic
 * of [chooseFit], so it needs no contracts folder and no fixture.
 */
class FitPolicyTest {
    private fun c(vararg p: Int, t: Int) = chooseFit(p.toList(), t).let { it.level to it.reached }

    @Test fun naturalFits() {
        assertEquals(0 to true, c(1, 1, 1, 1, t = 1))
        assertEquals(0 to true, c(3, 2, 2, 2, t = 3))
    }

    @Test fun firstLevelAtOrBelowTargetWins() {
        assertEquals(1 to true, c(2, 1, 1, 1, t = 1))                 // H02-en: reaches 1 at level 1, lowest level wins
        assertEquals(3 to true, c(4, 4, 4, 3, t = 3))                 // H06-ar target 3
        assertEquals(2 to true, c(5, 5, 1, 1, t = 1))                 // lowest level that reaches, not the most compressed
    }

    @Test fun nothingReaches_nothingShorterShipsNatural() {
        assertEquals(0 to false, c(2, 2, 2, 2, t = 1))                // H02-ar
        assertEquals(0 to false, c(3, 3, 3, 3, t = 2))                // 06 / H06-en target 2
    }

    @Test fun nothingReaches_shipsFewestPagesBelowNatural() {
        assertEquals(2 to false, c(5, 5, 4, 4, t = 2))                // strictly below natural, lowest level on ties
        assertEquals(3 to false, c(6, 6, 5, 4, t = 2))                // the most compressed wins when it is the shortest
        assertEquals(0 to false, c(4, 4, 5, 5, t = 1))                // a level that is longer than natural is never picked
    }
}
