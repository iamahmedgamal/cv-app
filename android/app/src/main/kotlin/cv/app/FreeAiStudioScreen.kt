package cv.app

import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.unit.dp
import cv.core.assist.FreeAiEngine
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import kotlinx.serialization.json.*
import java.net.HttpURLConnection
import java.net.URL
import java.net.URLEncoder

private const val FREE_WORKER_URL = "https://cvlineo-ai-free.ahmedgamalhq.workers.dev/v1/ai/assist"
private const val GEMINI_FREE_MODEL = "gemini-2.5-flash"
private const val AI_PREFS_NAME = "cvlineo_ai_prefs"
private const val KEY_BYOK_GEMINI = "byok_gemini_key"

@Composable
internal fun FreeAiStudioScreen(vm: AppViewModel, back: () -> Unit) {
    val env = LocalEnv.current
    val ar = env.lang == "ar"
    val ctx = LocalContext.current
    val scope = rememberCoroutineScope()
    val prefs = remember(ctx) { ctx.getSharedPreferences(AI_PREFS_NAME, Context.MODE_PRIVATE) }
    fun say(arabic: String, en: String) = if (ar) arabic else en

    val actions = listOf(
        "improve_bullet" to say("تحسين نقطة خبرة", "Improve bullet"),
        "generate_summary" to say("توليد الملخص", "Generate summary"),
        "tailor_job" to say("مطابقة إعلان وظيفة", "Tailor to job"),
        "translate" to say("ترجمة AR ↔ EN", "Translate AR ↔ EN"),
        "cover_letter" to say("خطاب تقديم", "Cover letter"),
    )

    var selectedAction by remember { mutableStateOf("improve_bullet") }
    var inputText by remember { mutableStateOf("") }
    var jobText by remember { mutableStateOf("") }
    var busy by remember { mutableStateOf(false) }
    var resultSuggestion by remember { mutableStateOf<String?>(null) }
    var resultOriginal by remember { mutableStateOf<String?>(null) }
    var resultTier by remember { mutableStateOf("") }
    var factGuardOk by remember { mutableStateOf(true) }
    var notice by remember { mutableStateOf<String?>(null) }
    var showSettings by remember { mutableStateOf(false) }
    var geminiKeyInput by remember { mutableStateOf(prefs.getString(KEY_BYOK_GEMINI, "") ?: "") }
    var savedGeminiKey by remember { mutableStateOf((prefs.getString(KEY_BYOK_GEMINI, "") ?: "").trim()) }

    fun toEnum(id: String) = when (id) {
        "generate_summary" -> FreeAiEngine.Action.GENERATE_SUMMARY
        "tailor_job" -> FreeAiEngine.Action.TAILOR_JOB
        "translate" -> FreeAiEngine.Action.TRANSLATE
        "cover_letter" -> FreeAiEngine.Action.COVER_LETTER
        else -> FreeAiEngine.Action.IMPROVE_BULLET
    }

    fun loadFactsFromProfile(): String {
        val doc = vm.doc.value
        val loc = if (ar) "ar" else "en"
        val p = doc.profile
        val parts = mutableListOf<String>()
        p.personal.headline?.get(loc)?.takeIf { it.isNotBlank() }?.let { parts.add(it.trim()) }
        p.summary?.get(loc)?.takeIf { it.isNotBlank() }?.let { parts.add(it.trim()) }
        p.experience.take(3).forEach { exp ->
            val title = exp.title?.get(loc)?.trim().orEmpty()
            val bullets = exp.bullets.take(2).mapNotNull { it.text?.get(loc)?.trim()?.takeIf { t -> t.isNotBlank() } }
            if (title.isNotEmpty() || bullets.isNotEmpty()) {
                parts.add(listOfNotNull(title.takeIf { it.isNotEmpty() }, bullets.joinToString("; ").takeIf { it.isNotEmpty() }).joinToString(": "))
            }
        }
        val skills = p.skills.mapNotNull { it.name?.get(loc)?.trim()?.takeIf { s -> s.isNotEmpty() } }.take(12)
        if (skills.isNotEmpty()) parts.add((if (ar) "المهارات: " else "Skills: ") + skills.joinToString(", "))
        return parts.joinToString("\n")
    }

    Page(say("مساعد CVLineo الذكي (مجاني)", "CVLineo AI Studio (Free)"), back) { pad ->
        ListPage(pad) {
            item {
                SectionCard {
                    RowTitle(say("مساعد ذكي مجاني 100% مع Fact-Guard", "100% Free AI Studio with Fact-Guard"))
                    Muted(
                        if (savedGeminiKey.isNotEmpty())
                            say("المستوى النشط: مفتاح Gemini المجاني الخاص بك ($0) + محرك محلي غير محدود.", "Active tier: Your Free Gemini BYOK key ($0) + unlimited offline fallback.")
                        else
                            say("يعمل سحابياً مجاناً ($0) مع تحوّل تلقائي فوري للمحرك المحلي بدون إنترنت — لا يختلق أي أرقام أو خبرات، ولا يطبّق أي تعديل إلا بموافقتك.", "Uses the free cloud AI pool ($0) with instant unlimited offline fallback. Never invents metrics or experience, and never auto-applies.")
                    )
                    ChipRow(actions, selectedAction) {
                        selectedAction = it
                        resultSuggestion = null
                        notice = null
                    }
                    SecondaryButton(
                        text = if (showSettings) say("إخفاء إعدادات Gemini المجاني", "Hide Free Gemini Setup") else say("إعدادات مفتاح Gemini المجاني (اختياري)", "Free Gemini Key Setup (optional)"),
                        onClick = { showSettings = !showSettings },
                        modifier = Modifier.fillMaxWidth()
                    )
                }
            }

            if (showSettings) {
                item {
                    SectionCard {
                        Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                            RowTitle(say("مفتاح Gemini المجاني (BYOK)", "Free Gemini API Key (BYOK)"))
                            Muted(
                                say(
                                    "يُحفظ محلياً على جهازك فقط ويُرسل مباشرة لـ Google مع إخفاء البيانات الشخصية و Fact-Guard.",
                                    "Stored locally on your device only; calls Google directly with PII redaction and Fact-Guard."
                                )
                            )
                            OutlinedTextField(
                                value = geminiKeyInput,
                                onValueChange = { geminiKeyInput = it },
                                label = { Text("AIza... (Google AI Studio Free Key)") },
                                visualTransformation = PasswordVisualTransformation(),
                                singleLine = true,
                                modifier = Modifier.fillMaxWidth()
                            )
                            PrimaryButton(
                                text = say("حفظ محلياً", "Save locally"),
                                onClick = {
                                    val clean = geminiKeyInput.trim()
                                    prefs.edit().putString(KEY_BYOK_GEMINI, clean).apply()
                                    savedGeminiKey = clean
                                    showSettings = false
                                    notice = if (clean.isNotEmpty()) say("تم حفظ مفتاح Gemini محلياً على جهازك.", "Gemini key saved locally on your device.")
                                    else say("تم مسح المفتاح والعودة للسحابة المجانية والمحرك المحلي.", "Key cleared; using shared free cloud + local engine.")
                                },
                                modifier = Modifier.fillMaxWidth()
                            )
                        }
                    }
                }
            }

            item {
                SectionCard {
                    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                        SecondaryButton(
                            text = say("استيراد حقائق سيرتي تلقائياً", "Load facts from my CV"),
                            onClick = {
                                val loaded = loadFactsFromProfile()
                                if (loaded.isNotBlank()) {
                                    inputText = loaded
                                    notice = null
                                } else {
                                    notice = say("أضف بياناتك في ملفك الشخصي أولاً.", "Add details to your profile first.")
                                }
                            },
                            modifier = Modifier.fillMaxWidth()
                        )
                        OutlinedTextField(
                            value = inputText,
                            onValueChange = { inputText = it },
                            label = { Text(say("النص الأصلي من سيرتك الذاتية", "Your CV text / facts")) },
                            modifier = Modifier.fillMaxWidth(),
                            minLines = 3,
                            maxLines = 6,
                        )
                        if (selectedAction == "tailor_job" || selectedAction == "cover_letter") {
                            OutlinedTextField(
                                value = jobText,
                                onValueChange = { jobText = it },
                                label = { Text(say("وصف الوظيفة (Job Description)", "Job Description")) },
                                modifier = Modifier.fillMaxWidth(),
                                minLines = 2,
                                maxLines = 5,
                            )
                        }
                        PrimaryButton(
                            text = if (busy) say("جاري التحليل…", "Analyzing…") else say("تشغيل المساعد الذكي", "Run Free AI Assist"),
                            onClick = {
                                if (busy || inputText.isBlank()) return@PrimaryButton
                                busy = true
                                notice = null
                                val src = inputText.trim()
                                val job = jobText.trim()
                                val actionId = selectedAction
                                val locale = if (ar) "ar" else "en"
                                val targetLocale = if (ar) "en" else "ar"
                                val byokKey = savedGeminiKey
                                scope.launch {
                                    val cloud = if (byokKey.isNotEmpty()) {
                                        callDirectGeminiSafe(byokKey, actionId, locale, targetLocale, src, job)
                                            ?: callFreeWorkerSafe(actionId, locale, targetLocale, src, job)
                                    } else {
                                        callFreeWorkerSafe(actionId, locale, targetLocale, src, job)
                                    }
                                    if (cloud != null) {
                                        val fg = FreeAiEngine.verifyFacts(src, cloud.first, allowTranslation = actionId == "translate")
                                        if (fg.passed) {
                                            resultOriginal = src
                                            resultSuggestion = cloud.first
                                            resultTier = cloud.second
                                            factGuardOk = true
                                            busy = false
                                            return@launch
                                        }
                                    }
                                    val local = FreeAiEngine.runLocalAssist(
                                        action = toEnum(actionId),
                                        locale = locale,
                                        text = src,
                                        jobText = job
                                    )
                                    if (local.ok) {
                                        resultOriginal = local.original
                                        resultSuggestion = local.suggestion
                                        resultTier = say("محرك محلي مجاني", "Local Free Engine")
                                        factGuardOk = local.factGuard.passed
                                    } else {
                                        notice = say("تعذّر معالجة النص. تأكد من عدم وجود أوامر غير صالحة.", "Could not process input. Please check the text.")
                                    }
                                    busy = false
                                }
                            },
                            modifier = Modifier.fillMaxWidth()
                        )
                    }
                }
            }

            notice?.let { msg -> item { StatusText(msg) } }

            val suggestion = resultSuggestion
            if (suggestion != null) {
                item {
                    SectionCard {
                        RowTitle(
                            if (factGuardOk) say("✓ Fact-Guard: اقتراح موثق ($resultTier)", "✓ Fact-Guard Verified ($resultTier)")
                            else say("! تنبيه Fact-Guard ($resultTier)", "! Fact-Guard Notice ($resultTier)")
                        )
                        resultOriginal?.let { orig ->
                            Muted(say("قبل: $orig", "Before: $orig"))
                        }
                        Text(suggestion)
                        SecondaryButton(
                            text = say("نسخ الاقتراح", "Copy suggestion"),
                            onClick = {
                                val cm = ctx.getSystemService(Context.CLIPBOARD_SERVICE) as? ClipboardManager
                                cm?.setPrimaryClip(ClipData.newPlainText("CVLineo AI", suggestion))
                                notice = say("تم نسخ النص — يمكنك لصقه في سيرتك الآن.", "Copied — paste it into your CV.")
                            },
                            modifier = Modifier.fillMaxWidth()
                        )
                    }
                }
            }
        }
    }
}

private suspend fun callDirectGeminiSafe(
    apiKey: String,
    action: String,
    locale: String,
    targetLocale: String,
    text: String,
    jobText: String
): Pair<String, String>? = withContext(Dispatchers.IO) {
    if (BuildConfig.CV_OFFLINE_LAB) return@withContext null
    if (FreeAiEngine.hasPromptInjection(text) || FreeAiEngine.hasPromptInjection(jobText)) return@withContext null
    val red = FreeAiEngine.redactPII(text)
    val redJob = FreeAiEngine.redactPII(jobText)
    val langName = if (locale == "ar") "Modern Standard Arabic" else "concise professional English"
    val sys = "You are CVLineo, a strict factual resume editor. NEVER invent numbers, percentages, employers, degrees, dates, or leadership authority. Return ONLY the final text in $langName for action=$action (targetLocale=$targetLocale)."
    val usr = buildString {
        append("CV Facts:\n").append(red.redacted)
        if (redJob.redacted.isNotBlank()) append("\n\nJob Description:\n").append(redJob.redacted)
    }
    var conn: HttpURLConnection? = null
    try {
        val url = "https://generativelanguage.googleapis.com/v1beta/models/$GEMINI_FREE_MODEL:generateContent?key=${URLEncoder.encode(apiKey, "UTF-8")}"
        conn = (URL(url).openConnection() as HttpURLConnection).apply {
            requestMethod = "POST"
            connectTimeout = 7000
            readTimeout = 12000
            doOutput = true
            setRequestProperty("Content-Type", "application/json")
        }
        val payload = buildJsonObject {
            putJsonObject("systemInstruction") { putJsonArray("parts") { addJsonObject { put("text", sys) } } }
            putJsonArray("contents") { addJsonObject { put("role", "user"); putJsonArray("parts") { addJsonObject { put("text", usr) } } } }
            putJsonObject("generationConfig") { put("temperature", 0.25); put("maxOutputTokens", 400) }
        }.toString()
        conn.outputStream.use { it.write(payload.toByteArray(Charsets.UTF_8)) }
        if (conn.responseCode != 200) return@withContext null
        val body = conn.inputStream.bufferedReader().use { it.readText() }
        val json = Json.parseToJsonElement(body).jsonObject
        val out = json["candidates"]?.jsonArray?.firstOrNull()?.jsonObject
            ?.get("content")?.jsonObject?.get("parts")?.jsonArray
            ?.mapNotNull { it.jsonObject["text"]?.jsonPrimitive?.contentOrNull }
            ?.joinToString("")?.trim().orEmpty()
        if (out.isEmpty()) return@withContext null
        FreeAiEngine.restorePII(out, red.tokens) to "Gemini Free (BYOK)"
    } catch (_: Throwable) {
        null
    } finally {
        conn?.disconnect()
    }
}

private suspend fun callFreeWorkerSafe(
    action: String,
    locale: String,
    targetLocale: String,
    text: String,
    jobText: String
): Pair<String, String>? = withContext(Dispatchers.IO) {
    if (BuildConfig.CV_OFFLINE_LAB) return@withContext null
    if (FreeAiEngine.hasPromptInjection(text) || FreeAiEngine.hasPromptInjection(jobText)) return@withContext null
    val red = FreeAiEngine.redactPII(text)
    val redJob = FreeAiEngine.redactPII(jobText)
    var conn: HttpURLConnection? = null
    try {
        conn = (URL(FREE_WORKER_URL).openConnection() as HttpURLConnection).apply {
            requestMethod = "POST"
            connectTimeout = 7000
            readTimeout = 10000
            doOutput = true
            setRequestProperty("Content-Type", "application/json")
            setRequestProperty("X-Client-Id", "android-app")
        }
        val payload = buildJsonObject {
            put("action", action)
            put("locale", locale)
            put("targetLocale", targetLocale)
            put("text", red.redacted)
            if (redJob.redacted.isNotBlank()) put("jobText", redJob.redacted)
        }.toString()
        conn.outputStream.use { it.write(payload.toByteArray(Charsets.UTF_8)) }
        if (conn.responseCode != 200) return@withContext null
        val body = conn.inputStream.bufferedReader().use { it.readText() }
        val json = Json.parseToJsonElement(body).jsonObject
        if (json["ok"]?.jsonPrimitive?.booleanOrNull != true) return@withContext null
        val sug = json["suggestion"]?.jsonPrimitive?.contentOrNull?.trim() ?: return@withContext null
        if (sug.isEmpty()) return@withContext null
        val tier = json["tier"]?.jsonPrimitive?.contentOrNull ?: "cloud_free"
        FreeAiEngine.restorePII(sug, red.tokens) to if (tier == "cloud_free") "Cloud Free AI" else "Local Free"
    } catch (_: Throwable) {
        null
    } finally {
        conn?.disconnect()
    }
}
