package cv.app

import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNull
import kotlin.test.assertNotNull

class AiPolicyStatusTest {
    private val fixture = """{"version":1,"balance":2,"trial_claimed":true,"reward":{"enabled":false,"remaining_today":3,"reset_at":"2026-12-27T00:00:00Z","credit_amount":1,"web_available":false},"actions":{"paragraph":{"cost":1,"enabled":true},"bullets":{"cost":1,"enabled":true},"draft":{"cost":3,"enabled":true},"tailor":{"cost":3,"enabled":true},"cover_letter":{"cost":1,"enabled":true},"interview":{"cost":1,"enabled":true}},"provider":{"available":false,"reason":"LAB_NO_PROVIDER"},"offers":{"pack":{"credits":10,"sku":"lab_credit10","price_hypothesis_egp":39},"pass":{"credits":35,"days":30,"sku":"lab_pass30","price_hypothesis_egp":49}},"local_core_free":true,"lab":true}"""
    @Test fun serverShapeAndGatingFailClosed() {
        val s = assertNotNull(AiPolicyStatus.parse(fixture))
        val ready = s.copy(provider = AiProvider(true))
        assertEquals(AiEligibility.SIGN_IN, ready.displayEligibility("paragraph", false, true))
        assertEquals(AiEligibility.STALE, ready.displayEligibility("paragraph", true, false))
        assertEquals(AiEligibility.UNAVAILABLE, s.displayEligibility("paragraph", true, true))
        assertEquals(AiEligibility.LOW_BALANCE, ready.displayEligibility("draft", true, true))
        assertEquals(AiEligibility.ELIGIBLE, ready.displayEligibility("paragraph", true, true))
        assertEquals(AiEligibility.UNAVAILABLE, ready.displayEligibility("unknown", true, true))
        assertEquals(2, ready.balance) // no client spending
        assertNull(AiPolicyStatus.parse(fixture.replace("\"balance\":2", "\"balance\":-1")))
        assertNull(AiPolicyStatus.parse(fixture.replace("\"lab\":true", "\"lab\":false")))
    }
}
