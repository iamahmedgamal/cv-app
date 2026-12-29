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
import androidx.compose.ui.unit.dp
import cv.core.assist.FreeAiEngine
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import kotlinx.serialization.json.*
import java.net.HttpURLConnection
import java.net.URL

private const val FREE_WORKER_URL = "https://cvlineo-ai-free.ahmedgamalhq.workers.dev/v1/ai/assist"

@Composable
internal fun FreeAiStudioScreen(vm: AppViewModel, back: () -> Unit) {
    val env = LocalEnv.current
    val ar = env.lang == "ar"
    val ctx = LocalContext.current
    val scope = rememberCoroutineScope()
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

    fun toEnum(id: String) = when (id) {
        "generate_summary" -> FreeAiEngine.Action.GENERATE_SUMMARY
        "tailor_job" -> FreeAiEngine.Action.TAILOR_JOB
        "translate" -> FreeAiEngine.Action.TRANSLATE
        "cover_letter" -> FreeAiEngine.Action.COVER_LETTER
        else -> FreeAiEngine.Action.IMPROVE_BULLET
    }

    Page(say("مساعد CVLineo الذكي (مجاني)", "CVLineo AI Studio (Free)"), back) { pad ->
        ListPage(pad) {
            item {
                SectionCard {
                    RowTitle(say("مساعد ذكي مجاني 100% مع Fact-Guard", "100% Free AI Studio with Fact-Guard"))
                    Muted(
                        say(
                            "يعمل سحابياً مجاناً مع تحوّل تلقائي فوري للمحرك المحلي بدون إنترنت — لا يختلق أي أرقام أو خبرات، ولا يطبّق أي تعديل إلا بموافقتك.",
                            "Uses the free cloud AI pool with instant unlimited offline fallback. Never invents metrics or experience, and never auto-applies."
                        )
                    )
                    ChipRow(actions, selectedAction) {
                        selectedAction = it
                        resultSuggestion = null
                        notice = null
                    }
                }
            }

            item {
                SectionCard {
                    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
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
                                scope.launch {
                                    val cloud = callFreeWorkerSafe(actionId, locale, targetLocale, src, job)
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
