package cv.core

import kotlin.test.Test
import kotlin.test.assertEquals

/**
 * The four Arabic count forms, plus zero. The dual and the zero come first because they are the two a naive
 * implementation gets wrong: one prints the numeral («2 نتيجتين»), the other prints a plural («0 نتائج»).
 */
class ArabicCountTest {
    private val forms = ArabicCount.Forms(zero = null, one = "قسم واحد", two = "قسمين", few = "أقسام", many = "قسمًا")

    @Test fun twoDropsTheNumeral() = assertEquals("قسمين", ArabicCount.of(2, forms))

    @Test fun zeroWithNoZeroFormFallsBackToZeroPlusTheManyForm() = assertEquals("0 قسمًا", ArabicCount.of(0, forms))

    @Test fun zeroWithAZeroFormUsesIt() =
        assertEquals("لا أقسام", ArabicCount.of(0, forms.copy(zero = "لا أقسام")))

    @Test fun oneUsesTheSingularForm() = assertEquals("قسم واحد", ArabicCount.of(1, forms))

    @Test fun threeToTenTakeThePlural() {
        assertEquals("3 أقسام", ArabicCount.of(3, forms))
        assertEquals("5 أقسام", ArabicCount.of(5, forms))
        assertEquals("10 أقسام", ArabicCount.of(10, forms))
    }

    @Test fun elevenAndUpTakeTheSingularAccusative() {
        assertEquals("11 قسمًا", ArabicCount.of(11, forms))
        assertEquals("109 قسمًا", ArabicCount.of(109, forms))
    }

    @Test fun theSignIsDroppedAndTheDigitsStayLatin() = assertEquals("3 أقسام", ArabicCount.of(-3, forms))
}
