package cv.core

import app.cvbuilder.importer.*
import kotlin.test.*

/** Port of lane D v0.5.4 kotlin/tests/AiSmoke.kt: same matrix as a JUnit test, injected transport, no socket. */
class AiHookTest {
    private var sent = 0
    private var lastUrl = ""
    private var lastBody = ""

    private val ok = AiTransport { url, body ->
        sent++; lastUrl = url; lastBody = body
        AiResponse(200, "{\"profile\":{\"personal\":{\"fullName\":{\"ar\":\"أحمد\"}}},\"source\":\"text\"}")
    }

    private fun opts(enabled: Boolean, optedIn: Boolean, t: AiTransport) =
        AiOptions(enabled, "https://lane-e.invalid/", optedIn, t, "ar")

    private fun expect(code: String, block: () -> Unit) {
        try {
            block(); fail("expected $code, nothing thrown")
        } catch (e: ImportError) {
            assertEquals(code, e.code)
        }
    }

    @Test fun gating() {
        expect("ai_disabled") { structureWithAi("x", opts(false, true, ok)) }
        expect("ai_disabled") { structureWithAi("x", opts(true, false, ok)) }
        assertEquals(0, sent, "nothing sent while off")
    }

    @Test fun successShape() {
        val r = structureWithAi("نص", opts(true, true, ok))
        assertEquals(1, sent, "one call")
        assertEquals("https://lane-e.invalid/v1/ai/structure-import", lastUrl)
        assertTrue(lastBody.contains("\"hintLocale\":\"ar\""), "body carries hintLocale")
        val prof = r["profile"] as Map<*, *>
        val pers = prof["personal"] as Map<*, *>
        val name = pers["fullName"] as Map<*, *>
        assertEquals("أحمد", name["ar"])
        assertEquals("text", r["source"])
    }

    @Test fun textCappedAt20000() {
        var big = ""
        val cap = AiTransport { _, body -> big = body; AiResponse(200, "{\"profile\":{\"personal\":{}}}") }
        structureWithAi("a".repeat(25000), opts(true, true, cap))
        val textLen = Regex("\"text\":\"([^\"]*)\"").find(big)?.groupValues?.get(1)?.length ?: -1
        assertEquals(20000, textLen, "text capped at 20000")
    }

    @Test fun errorCodes() {
        expect("ai_rate_limited") { structureWithAi("x", opts(true, true, AiTransport { _, _ -> AiResponse(429, "") })) }
        expect("ai_failed") { structureWithAi("x", opts(true, true, AiTransport { _, _ -> AiResponse(500, "") })) }
        expect("ai_bad_shape") { structureWithAi("x", opts(true, true, AiTransport { _, _ -> AiResponse(200, "{\"nope\":1}") })) }
        expect("ai_bad_shape") { structureWithAi("x", opts(true, true, AiTransport { _, _ -> AiResponse(200, "{\"profile\":{\"summary\":\"x\"}}") })) }
    }
}
