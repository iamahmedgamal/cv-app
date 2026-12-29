package cv.app

import java.net.HttpURLConnection
import java.net.URL
import java.io.ByteArrayOutputStream
import java.io.IOException
import java.util.UUID
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.booleanOrNull
import kotlinx.serialization.json.contentOrNull

/** Connected synthetic QA package only. This fixture is not production authentication or a payment client. */
internal class AiPolicyLoopbackClient {
    private var token: String? = null
    private fun request(path: String, body: String? = null, authenticated: Boolean = true): String {
        check(BuildConfig.CV_AI_CONNECTED_LAB && BuildConfig.CV_AI_LAB_PORT in 1024..65535)
        require(path in setOf("/lab/client-session", "/v2/ai/status", "/v2/ai/run"))
        val c = URL("http://127.0.0.1:${BuildConfig.CV_AI_LAB_PORT}$path").openConnection(java.net.Proxy.NO_PROXY) as HttpURLConnection
        try {
            c.instanceFollowRedirects = false
            c.connectTimeout = 3500
            c.readTimeout = 5000
            c.useCaches = false
            c.requestMethod = if (body == null) "GET" else "POST"
            c.setRequestProperty("Accept", "application/json")
            if (authenticated) c.setRequestProperty("Authorization", "Bearer " + requireNotNull(token))
            if (body != null) {
                c.doOutput = true
                c.setRequestProperty("Content-Type", "application/json")
                c.outputStream.use { it.write(body.toByteArray(Charsets.UTF_8)) }
            }
            val status = c.responseCode
            if (status == 401 || status == 403) token = null
            if (status !in 200..299) throw IOException("Mock service status $status")
            val bytes = ByteArrayOutputStream()
            c.inputStream.use { input ->
                val chunk = ByteArray(4096)
                while (true) {
                    val n = input.read(chunk); if (n < 0) break
                    if (bytes.size() + n > 32768) throw IOException("Mock response too large")
                    bytes.write(chunk, 0, n)
                }
            }
            return bytes.toString("UTF-8")
        } finally { c.disconnect() }
    }
    fun load(): AiPolicyStatus? = runCatching {
        if (token == null) {
            val j = Json.parseToJsonElement(request("/lab/client-session", authenticated = false)).jsonObject
            require(j["lab"]?.jsonPrimitive?.booleanOrNull == true)
            token = requireNotNull(j["token"]?.jsonPrimitive?.contentOrNull).also {
                require(it.length in 32..128 && it.all { ch -> ch.isLetterOrDigit() || ch == '-' || ch == '_' })
            }
        }
        requireNotNull(AiPolicyStatus.parse(request("/v2/ai/status")))
    }.getOrNull()
    fun runMock(action: String): Boolean = runCatching {
        require(action in AiPolicyStatus.ACTIONS)
        val id = UUID.randomUUID().toString() // one key per deliberate action, no automatic retries
        val j = Json.parseToJsonElement(request("/v2/ai/run", """{"idempotency_key":"$id","action":"$action"}""")).jsonObject
        j["mock"]?.jsonPrimitive?.booleanOrNull == true && j["status"]?.jsonPrimitive?.content == "committed"
    }.getOrDefault(false)
}
