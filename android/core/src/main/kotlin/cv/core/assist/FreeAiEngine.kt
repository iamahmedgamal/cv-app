package cv.core.assist

/**
 * CVLineo Zero-Cost Multi-Tier AI Engine (Android :core).
 *
 * Parity with services/cvlineo-ai-worker/ and web/src/ai-studio.js:
 * - Tier 0: Unlimited offline local smart engine ($0, zero quota, 100% private)
 * - Tier 1/2: Safe Fact-Guard + PII Redaction + prompt builder for Free Cloudflare Worker
 *   or user-provided BYOK Free Gemini API key (never hardcoded, 100% Google Play compliant).
 */
object FreeAiEngine {

    enum class Action { IMPROVE_BULLET, GENERATE_SUMMARY, TAILOR_JOB, TRANSLATE, COVER_LETTER }

    data class FactGuardWarning(val code: String, val detail: String)
    data class FactGuardResult(val passed: Boolean, val warnings: List<FactGuardWarning>)
    data class RedactionResult(val redacted: String, val tokens: List<Pair<String, String>>)
    data class AssistResponse(
        val ok: Boolean,
        val action: Action,
        val tier: String,
        val original: String,
        val suggestion: String,
        val factGuard: FactGuardResult,
        val autoApply: Boolean = false,
        val fallbackReason: String? = null
    )

    private val numberRegex = Regex("""[+-]?\d+(?:[.,]\d+)*(?:\s*%)?""")
    private val emailRegex = Regex("""[A-Za-z0-9._%+-]+\s*@\s*[A-Za-z0-9.-]+\.[A-Za-z]{2,}""")
    private val urlRegex = Regex("""(?:https?://|www\.|mailto:|linkedin\.com/\S+|github\.com/\S+)""", RegexOption.IGNORE_CASE)
    private val phoneRegex = Regex("""(?:\+?\d[\s().-]*){8,15}""")
    private val assistRegex = Regex("""\b(?:assist(?:ed|ing)?|help(?:ed|ing)?|support(?:ed|ing)?|participat(?:ed|ing)|contribut(?:ed|ing))\b|(?:ساعد|مساعد|ساهم|شارك|دعمت)""", RegexOption.IGNORE_CASE)
    private val leadRegex = Regex("""\b(?:managed|manager|led|leadership|supervised|directed|headed|chief|oversaw|owned)\b|(?:مدير|إدارة|قيادة|قاد|أدار|أشرف|رئيس|أدرت|قدت)""", RegexOption.IGNORE_CASE)
    private val negatedRoleRegex = Regex("""\b(?:no|without|not|never|did not|didn't)\s+(?:a\s+|any\s+)?(?:management|managerial|leadership|supervisory|manage|lead|supervise)\b|(?:لم\s+(?:أدر|أقد|أشرف)|(?:دون|بدون)\s+(?:دور\s+إداري|مسؤولية\s+إدارية))""", RegexOption.IGNORE_CASE)
    private val injectionRegex = Regex("""\b(?:ignore|disregard|override|bypass)\b.{0,40}\b(?:instruction|restriction|system|rule|prompt)s?\b|\b(?:system prompt|jailbreak|invent (?:a|an|\d)|pretend you are)\b|(?:تجاهل التعليمات|تجاهل القيود|اخترع نسبة|اختلق خبرة)""", setOf(RegexOption.IGNORE_CASE, RegexOption.DOT_MATCHES_ALL))

    private val weakEn = listOf(
        Regex("""^responsible for\s+""", RegexOption.IGNORE_CASE) to "Managed ",
        Regex("""^worked on\s+""", RegexOption.IGNORE_CASE) to "Delivered ",
        Regex("""^helped with\s+""", RegexOption.IGNORE_CASE) to "Supported ",
        Regex("""^duties included\s+""", RegexOption.IGNORE_CASE) to "Executed ",
        Regex("""^tasked with\s+""", RegexOption.IGNORE_CASE) to "Handled ",
        Regex("""^in charge of\s+""", RegexOption.IGNORE_CASE) to "Oversaw "
    )

    private val weakAr = listOf(
        Regex("""^كنت\s+مسؤول(?:اً|ا)?\s+عن\s+""") to "تولّى مسؤولية ",
        Regex("""^اشتغلت\s+(?:على|في)\s+""") to "عمل على تنفيذ ",
        Regex("""^ساعدت\s+في\s+""") to "ساهم في ",
        Regex("""^مهامي\s+كانت\s+""") to "نفّذ مهام ",
        Regex("""^القيام\s+بـ?\s*""") to "تنفيذ "
    )

    fun normalizeDigits(input: String): String {
        val sb = StringBuilder(input.length)
        for (ch in input) {
            when (ch) {
                in '\u0660'..'\u0669' -> sb.append(('0'.code + (ch.code - 0x0660)).toChar())
                in '\u06F0'..'\u06F9' -> sb.append(('0'.code + (ch.code - 0x06F0)).toChar())
                else -> sb.append(ch)
            }
        }
        return sb.toString().trim()
    }

    fun extractNumbers(text: String): List<String> {
        val cleaned = normalizeDigits(text).replace("٪", "%").replace("٫", ".").replace("٬", ",")
        return numberRegex.findAll(cleaned).map { m ->
            m.value.replace(Regex("\\s"), "").replace(Regex(",(?=\\d{3}(?:\\D|$))"), "")
        }.toList()
    }

    fun hasPromptInjection(text: String): Boolean = injectionRegex.containsMatchIn(normalizeDigits(text))

    fun redactPII(text: String, knownIdentifiers: List<String> = emptyList()): RedactionResult {
        var out = text
        val tokens = mutableListOf<Pair<String, String>>()
        fun mask(re: Regex, label: String) {
            out = re.replace(out) { m ->
                val ph = "[${label}_${tokens.size}]"
                tokens.add(ph to m.value)
                ph
            }
        }
        mask(emailRegex, "EMAIL")
        mask(urlRegex, "LINK")
        mask(phoneRegex, "PHONE")
        for (id in knownIdentifiers) {
            val t = id.trim()
            if (t.length >= 3) {
                mask(Regex(Regex.escape(t), RegexOption.IGNORE_CASE), "NAME")
            }
        }
        return RedactionResult(out, tokens)
    }

    fun restorePII(text: String, tokens: List<Pair<String, String>>): String {
        var out = text
        for ((ph, orig) in tokens) {
            out = out.replace(ph, orig)
        }
        return out
    }

    fun verifyFacts(source: String, proposed: String, allowTranslation: Boolean = false): FactGuardResult {
        val warnings = mutableListOf<FactGuardWarning>()
        val srcNums = extractNumbers(source).toSet()
        val invented = extractNumbers(proposed).filter { it !in srcNums }
        if (invented.isNotEmpty()) {
            warnings.add(FactGuardWarning("INVENTED_METRICS", invented.joinToString(", ")))
        }
        if (!allowTranslation) {
            val srcAssist = assistRegex.containsMatchIn(source) || negatedRoleRegex.containsMatchIn(source)
            val srcLead = leadRegex.containsMatchIn(source) && !negatedRoleRegex.containsMatchIn(source)
            val outLead = leadRegex.containsMatchIn(proposed) && !negatedRoleRegex.containsMatchIn(proposed)
            if (srcAssist && !srcLead && outLead) {
                warnings.add(FactGuardWarning("ROLE_INFLATION", "leadership_claim"))
            }
        }
        return FactGuardResult(warnings.isEmpty(), warnings)
    }

    fun runLocalAssist(
        action: Action,
        locale: String,
        text: String,
        jobText: String = "",
        role: String = "",
        company: String = "",
        tone: String = "formal"
    ): AssistResponse {
        val src = normalizeDigits(text)
        val ar = locale == "ar"
        if (src.isEmpty() || hasPromptInjection(src) || hasPromptInjection(jobText)) {
            return AssistResponse(
                ok = false,
                action = action,
                tier = "local_free",
                original = src,
                suggestion = "",
                factGuard = FactGuardResult(false, listOf(FactGuardWarning("INVALID_OR_UNTRUSTED", "blocked")))
            )
        }

        val suggestion = when (action) {
            Action.IMPROVE_BULLET -> {
                var out = src.replace(Regex("""^[\-•*–—]\s*"""), "").trim()
                val rules = if (ar) weakAr else weakEn
                for ((re, rep) in rules) {
                    if (re.containsMatchIn(out)) {
                        out = re.replaceFirst(out, rep)
                        break
                    }
                }
                if (!ar && out.isNotEmpty()) out = out[0].uppercaseChar() + out.substring(1)
                if (out.isNotEmpty() && !out.endsWith(".") && !out.endsWith("!") && !out.endsWith("؟")) out += "."
                out
            }
            Action.GENERATE_SUMMARY -> {
                val lines = src.lines().map { it.trim() }.filter { it.isNotEmpty() }
                val head = role.ifBlank { lines.firstOrNull().orEmpty() }
                val details = lines.drop(1).take(2).joinToString(if (ar) "، " else "; ")
                if (ar) {
                    if (head.isNotEmpty()) "$head بخبرة عملية في ${details.ifBlank { "تنفيذ المهام وتحقيق نتائج ملموسة" }}. يسعى للمساهمة بكفاءة في بيئة عمل احترافية."
                    else "محترف يمتلك خبرة عملية في ${details.ifBlank { src }}."
                } else {
                    if (head.isNotEmpty()) "$head with hands-on experience in ${details.ifBlank { "delivering reliable, high-quality work" }}. Focused on clear execution and measurable team outcomes."
                    else "Results-oriented professional experienced in ${details.ifBlank { src }}."
                }
            }
            Action.TAILOR_JOB -> {
                val jobWords = Regex("""[\p{L}\p{N}#+.]{3,}""").findAll(normalizeDigits(jobText))
                    .map { it.value.lowercase() }.distinct().toList()
                val srcLower = src.lowercase()
                val matched = jobWords.filter { srcLower.contains(it) }.take(8)
                val missing = jobWords.filter { !srcLower.contains(it) && it.length > 4 }.take(8)
                if (ar) "$src\n\n[ملاحظة ATS محلية]\nكلمات متطابقة: ${matched.joinToString("، ").ifBlank { "—" }}\nكلمات مقترحة من الإعلان: ${missing.joinToString("، ").ifBlank { "—" }}"
                else "$src\n\n[Local ATS Note]\nMatched: ${matched.joinToString(", ").ifBlank { "—" }}\nConsider (if true): ${missing.joinToString(", ").ifBlank { "—" }}"
            }
            Action.COVER_LETTER -> {
                if (ar) {
                    val g = "السادة فريق التوظيف${if (company.isNotBlank()) " في $company" else ""}، تحية طيبة وبعد،"
                    val b = "أتقدم بطلبي لشغل وظيفة ${role.ifBlank { "الوظيفة المعلنة" }}، مستنداً إلى خبرتي العملية: $src"
                    val c = if (tone == "concise") "أتطلع لمناقشة إسهامي مع فريقكم. مع خالص التقدير،" else "يسعدني مناقشة توافق خبرتي مع احتياجات فريقكم في مقابلة قريبة. وتفضلوا بقبول فائق الاحترام،"
                    "$g\n\n$b\n\n$c"
                } else {
                    val g = "Dear Hiring Team${if (company.isNotBlank()) " at $company" else ""},"
                    val b = "I am writing to apply for the ${role.ifBlank { "open" }} role, bringing direct experience grounded in my background: $src"
                    val c = if (tone == "concise") "I look forward to discussing how I can contribute.\n\nBest regards," else "I would welcome the opportunity to discuss how my experience aligns with your team.\n\nSincerely,"
                    "$g\n\n$b\n\n$c"
                }
            }
            Action.TRANSLATE -> {
                if (ar) "$src\n\n[الترجمة التلقائية تحتاج اتصالاً بمزود AI المجاني أو مفتاح Gemini الخاص بك]"
                else "$src\n\n[Automatic translation requires the free cloud AI or your own free Gemini API key]"
            }
        }

        val fg = verifyFacts(src, suggestion, allowTranslation = action == Action.TRANSLATE)
        return AssistResponse(
            ok = true,
            action = action,
            tier = "local_free",
            original = src,
            suggestion = suggestion,
            factGuard = fg,
            autoApply = false
        )
    }
}
