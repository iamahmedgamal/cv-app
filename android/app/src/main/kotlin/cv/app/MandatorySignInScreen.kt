package cv.app

import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import cv.core.AccountController
import cv.core.AccountState

@Composable
internal fun MandatorySignInScreen(vm: AppViewModel, accounts: AccountController, state: AccountState) {
    val env = LocalEnv.current
    val ar = env.lang == "ar"
    val ctx = LocalContext.current
    fun copy(en: String, arabic: String) = if (ar) arabic else en
    var message by remember { mutableStateOf<String?>(null) }
    var recovery by remember { mutableStateOf<String?>(null) }
    var confirm by remember { mutableStateOf(false) }
    val export = rememberLauncherForActivityResult(ActivityResultContracts.CreateDocument("application/json")) { uri ->
        val captured = recovery
        recovery = null
        if (uri != null && captured != null) {
            message = try {
                DocumentOutput.write(ctx.contentResolver.openOutputStream(uri), captured.toByteArray(Charsets.UTF_8))
                env.t("ui.backup.exported")
            } catch (c: kotlinx.coroutines.CancellationException) { throw c }
              catch (_: Throwable) { env.t("ui.export.failed") }
        }
    }
    Page(copy("Welcome to CVLineo", "أهلاً بك في CVLineo"), null) { pad ->
        ListPage(pad) {
            item { RowTitle(copy("Your own CV workspace", "مساحة سيرتك الذاتية")) }
            item { Muted(copy("Sign in once to start Free or Pro. After sign-in, you can keep editing and exporting saved CVs offline.", "سجّل الدخول مرة واحدة للبدء، سواء مجانًا أو Pro. بعد تسجيل الدخول تقدر تعدّل وتصدّر سيرك المحفوظة من غير إنترنت.")) }
            item {
                if (state == AccountState.Unknown) StatusText(env.t("ui.account.checking"))
                else PrimaryButton(if(BuildConfig.CV_ONBOARDING_LAB) copy("Simulate sign-in (QA only)", "محاكاة الدخول (اختبار فقط)") else copy("Continue with Google", "المتابعة باستخدام Google"), { accounts.signIn() }, Modifier.fillMaxWidth())
            }
            if (state is AccountState.Failed) item { StatusText(copy("Sign-in did not finish. Your local drafts are unchanged. Check your connection and try again.", "تسجيل الدخول ما اكتملش. مسوداتك المحلية زي ما هي. راجع الاتصال وحاول تاني.")) }
            if (state != AccountState.Unknown && vm.hasGuestRecovery()) item {
                SectionCard {
                    RowTitle(copy("Previous local drafts", "مسوداتك المحلية السابقة"))
                    Muted(copy("Export a private recovery backup before signing in. Nothing is uploaded; restore it later only by choice.", "نزّل نسخة احتياطية خاصة قبل تسجيل الدخول. مش هنرفع أي بيانات؛ تقدر تسترجعها بعدين باختيارك."))
                    SecondaryButton(copy("Export recovery backup", "تصدير نسخة للاسترجاع"), { confirm = true }, Modifier.fillMaxWidth())
                }
            }
            message?.let { item { StatusText(it) } }
            item { SecondaryButton(if (ar) "English" else "العربية", { vm.setUiLang(if(ar) "en" else "ar") }, Modifier.fillMaxWidth()) }
        }
    }
    if (confirm) AlertDialog(onDismissRequest = { confirm = false }, title = { Text(env.t("ui.backup.title")) },
        text = { Text(env.t("ui.studio.backupPrivacy")) },
        confirmButton = { TextButton(onClick = {
            confirm = false
            recovery = vm.guestRecoveryBackup()
            if (recovery != null) export.launch("CVLineo-recovery.json")
            else message = copy("No previous draft is available.", "مفيش مسودة سابقة متاحة.")
        }) { Text(env.t("ui.backup.export")) } },
        dismissButton = { TextButton(onClick = { confirm = false }) { Text(env.t("ui.account.cancel")) } })
}
