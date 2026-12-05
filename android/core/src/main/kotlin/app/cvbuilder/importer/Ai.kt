// Optional AI structuring (lane E endpoint). Port of src/ai.ts.
//
// The library never opens a socket: the app passes an AiTransport, so nothing leaves the device unless the
// caller supplies one. Off by default - the caller must pass enabled = true AND the user must have opted in.
// The non-AI path (parseCvLines) always runs first; the AI result is a second candidate and never overwrites
// silently. Contract: POST {endpoint}/v1/ai/structure-import {text (<= 20000 chars), hintLocale?} ->
// ImportResult-shaped JSON. See contracts/worker-api.openapi.yaml.
package app.cvbuilder.importer

/** One HTTP round trip, supplied by the app (OkHttp, HttpURLConnection, whatever it already ships). */
fun interface AiTransport {
    fun post(url: String, jsonBody: String): AiResponse
}

/** status is the HTTP status; body is the response text. The transport must not throw for a non-2xx status. */
class AiResponse(val status: Int, val body: String)

class AiOptions(
    val enabled: Boolean,
    val endpoint: String,
    val userOptedIn: Boolean,
    val transport: AiTransport,
    val locale: String? = null,
)

/** Returns an ImportResult-shaped object with source = "text". Throws ImportError with a catalogued code:
 *  ai_disabled when the feature is off or the user did not opt in, ai_rate_limited on 429, ai_failed on any
 *  other non-2xx, ai_bad_shape when the body has no profile.personal. */
fun structureWithAi(text: String, opts: AiOptions): JObj {
    if (!opts.enabled || !opts.userOptedIn) throw ImportError("ai_disabled", "AI structuring is off. No text was sent anywhere.")
    val url = opts.endpoint.trimEnd('/') + "/v1/ai/structure-import"
    val body = JObj()
    body["text"] = if (text.length <= 20000) text else text.substring(0, 20000)
    if (opts.locale != null) body["hintLocale"] = opts.locale
    val res = opts.transport.post(url, Json.canonical(body))
    if (res.status == 429) throw ImportError("ai_rate_limited", "AI quota reached. The normal import result is still available.")
    if (res.status < 200 || res.status >= 300) throw ImportError("ai_failed", "AI service returned " + res.status)
    val parsed = Json.parse(res.body)
    val j = parsed as? Map<*, *> ?: throw ImportError("ai_bad_shape", "AI response did not contain a profile.")
    val prof = j["profile"] as? Map<*, *> ?: throw ImportError("ai_bad_shape", "AI response did not contain a profile.")
    if (prof["personal"] !is Map<*, *>) throw ImportError("ai_bad_shape", "AI response did not contain a profile.")
    val out = JObj()
    for ((k, v) in j) if (k is String) out[k] = v
    out["source"] = "text"
    return out
}
