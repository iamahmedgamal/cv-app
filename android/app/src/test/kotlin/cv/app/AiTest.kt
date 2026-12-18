package cv.app

import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertTrue

/**
 * Offline proof for [Ai]: the consent gate, the fact guard and the
 * transport behaviour, with a stubbed transport. No network is touched.
 * The guard cases are the same ones web/scripts/ai-check.mjs runs against
 * web/src/ai.js, so the two guards are held to one list.
 */
class AiTest {

    private fun stub(vararg answers: Ai.TransportResult): Pair<(String) -> Ai.TransportResult, () -> Int> {
        var calls = 0
        val queue = answers.toMutableList()
        val transport = { _: String ->
            calls += 1
            if (queue.size > 1) queue.removeAt(0) else queue[0]
        }
        return transport to { calls }
    }

    @Test
    fun noConsentNoRequest() {
        val (transport, calls) = stub(Ai.TransportResult(true, raw = "anything"))
        val r = Ai.improveSummary(
            "Accountant with 5 years of experience in Excel reporting.",
            consent = false, transport = transport, sleep = {},
        )
        assertFalse(r.ok)
        assertEquals("consent-required", r.reason)
        assertEquals(0, calls(), "transport is never called without consent")
    }

    @Test
    fun faithfulRewriteAccepted() {
        val original = "Accountant with 5 years experience using Excel and SAP, prepared monthly reports for management."
        val rewritten = "Accountant with 5 years of experience in Excel and SAP, preparing monthly management reports."
        val (transport, calls) = stub(Ai.TransportResult(true, raw = rewritten))
        val r = Ai.improveSummary(original, consent = true, transport = transport, sleep = {})
        assertTrue(r.ok, "faithful rewrite accepted, reasons=${r.guardReasons}")
        assertEquals(rewritten, r.text)
        assertTrue(r.changed)
        assertEquals(1, calls(), "exactly one request per action")
    }

    @Test
    fun guardCases() {
        // original, candidate, shouldPass — mirrored from ai-check.mjs.
        val cases = listOf(
            Triple("Grew sales by 20% in 2023 across the Cairo branch network.",
                "Grew sales by 35% in 2023 across the Cairo branch network.", false),
            Triple("Grew sales by 20% in 2023 across the Cairo branch network.",
                "Grew sales across the Cairo branch network.", false),
            Triple("Worked at Nile Foods from January 2020 to March 2022 in accounting.",
                "Worked at Nile Foods from January 2020 to June 2022 in accounting.", false),
            Triple("Worked in accounting from January 2020 to present, preparing monthly reports.",
                "Worked in accounting from January 2020, preparing monthly reports.", false),
            Triple("Accountant preparing monthly reports and reconciling bank accounts daily.",
                "Accountant at Google preparing monthly reports and reconciling bank accounts.", false),
            Triple("Accountant at Nile Foods preparing monthly reports and bank reconciliations.",
                "Accountant preparing monthly reports and bank reconciliations daily.", false),
            Triple("خبرة خمس سنوات في المحاسبة وإعداد التقارير الشهرية باستخدام إكسل.",
                "خبرة سبع سنوات في المحاسبة وإعداد التقارير الشهرية باستخدام إكسل.", false),
            Triple("محاسب خبرة ٥ سنوات في إعداد التقارير الشهرية ومراجعة الحسابات البنكية.",
                "محاسب بخبرة 5 سنوات في إعداد التقارير الشهرية ومراجعة الحسابات البنكية.", true),
            Triple("Managed a budget of 1,000,000 pounds for office supplies and vendor contracts.",
                "Managed a budget of 1000000 pounds for office supplies and vendor contracts.", true),
            Triple("Reduced reporting time by 50% through Excel automation of monthly closing.",
                "Reduced reporting time by 50 percent through Excel automation of monthly closing.", true),
            Triple("Accountant with experience in monthly reporting and bank reconciliation work.",
                "Here is the rewritten text: Accountant with experience in monthly reporting.", false),
            Triple("Accountant with experience in monthly reporting and bank reconciliation work.",
                "Accountant with [X] years of experience in monthly reporting and reconciliation.", false),
            Triple("محاسب لديه خبرة في إعداد التقارير الشهرية ومراجعة الحسابات البنكية يوميا.",
                "Accountant with experience in monthly reporting and daily bank reconciliation.", false),
            Triple("Accountant preparing monthly reports and reconciling bank accounts for the branch.",
                "Chef cooking meals in a busy restaurant kitchen for many happy customers daily.", false),
            Triple("محاسب يعد التقارير الشهرية ويراجع الحسابات البنكية وقيود اليومية بانتظام.",
                "محاسب في شركة النيل يعد التقارير الشهرية ويراجع الحسابات البنكية وقيود اليومية.", false),
            Triple("Accountant preparing monthly reports and reconciling bank accounts for the branch.",
                "Senior accountant preparing monthly reports and reconciling bank accounts for the branch.", false),
            Triple("Accountant preparing monthly reports and reconciling bank accounts for the branch.",
                "Accountant preparing monthly reports in python and reconciling bank accounts.", false),
            Triple("محاسب يعد التقارير الشهرية ويراجع الحسابات البنكية وقيود اليومية بانتظام.",
                "محاسب يجيد الفرنسية ويعد التقارير الشهرية ويراجع الحسابات البنكية وقيود اليومية.", false),
            Triple("Contact sara@example.com for monthly reporting and bank reconciliation services.",
                "Contact sara@other.com for monthly reporting and bank reconciliation services.", false),
        )
        for ((original, candidate, shouldPass) in cases) {
            val reasons = Ai.guardReasons(original, candidate, "summary")
            assertEquals(shouldPass, reasons.isEmpty(), "guard: $candidate -> $reasons")
        }
    }

    @Test
    fun guardRejectionReturnsOriginal() {
        val original = "Grew sales by 20% in 2023 across the Cairo branch network."
        val (transport, _) = stub(Ai.TransportResult(
            true, raw = "Grew sales by 90% in 2023 across the Cairo branch network."))
        val r = Ai.improveSummary(original, consent = true, transport = transport, sleep = {})
        assertFalse(r.ok)
        assertEquals("guard-rejected", r.reason)
        assertEquals(original, r.text, "original returned unchanged")
        assertTrue("numbers-changed" in r.guardReasons)
    }

    @Test
    fun transientFailureRetriedOnceRateLimitNever() {
        val original = "Accountant with 5 years experience using Excel and SAP for monthly reporting."
        val rewritten = "Accountant with 5 years of experience using Excel and SAP for monthly reporting."

        val (flaky, flakyCalls) = stub(
            Ai.TransportResult(false, reason = "provider-error"),
            Ai.TransportResult(true, raw = rewritten),
        )
        val r = Ai.improveSummary(original, consent = true, transport = flaky, sleep = {})
        assertTrue(r.ok, "retry after a transient failure succeeds")
        assertEquals(2, r.attempts)
        assertEquals(2, flakyCalls())

        val (limited, limitedCalls) = stub(
            Ai.TransportResult(false, reason = "rate-limited", retryAfterSeconds = 45))
        val r2 = Ai.improveSummary(original, consent = true, transport = limited, sleep = {})
        assertFalse(r2.ok)
        assertEquals("rate-limited", r2.reason)
        assertEquals(45, r2.retryAfterSeconds)
        assertEquals(original, r2.text)
        assertEquals(1, limitedCalls(), "a rate limit is never retried into")

        val (down, downCalls) = stub(Ai.TransportResult(false, reason = "network"))
        val r3 = Ai.improveSummary(original, consent = true, transport = down, sleep = {})
        assertFalse(r3.ok)
        assertEquals(original, r3.text, "original returned on network failure")
        assertEquals(2, downCalls(), "retries are bounded (1 + 1 retry)")
    }

    @Test
    fun brandNamePerLanguage() {
        assertEquals("Sira", Brand.nameFor("en"))
        assertEquals("سيرة", Brand.nameFor("ar"))
    }
}
