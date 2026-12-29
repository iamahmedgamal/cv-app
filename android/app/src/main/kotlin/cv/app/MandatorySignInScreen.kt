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
internal fun MandatorySignInScreen(
    vm: AppViewModel,
    accounts: AccountController,
    state: AccountState,
    onContinueOffline: (() -> Unit)? = null,
) {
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
            item { Muted(copy("Sign in to sync across devices, or start immediately for free on this device.", "سجّل الدخول للمزامنة بين أجهزتك، أو ابدأ مجانًا فوراً على هذا الجهاز بدون حساب.")) }
            item {
                if (state == AccountState.Unknown) StatusText(env.t("ui.account.checking"))
                else PrimaryButton(if(BuildConfig.CV_ONBOARDING_LAB) copy("Simulate sign-in (QA only)", "محاكاة الدخول (اختبار فقط)") else copy("Continue with Google", "المتابعة باستخدام Google"), { accounts.signIn() }, Modifier.fillMaxWidth())
            }
            if (onContinueOffline != null) {
                item {
                    SecondaryButton(copy("Start free without an account", "ابدأ مجانًا بدون حساب"), onContinueOffline, Modifier.fillMaxWidth())
                }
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

/** One-time per-account sync consent inside first-run, before the normal workspace. */
@Composable
internal fun SyncConsentScreen(
    accounts: AccountController,
    consented: Boolean,
    cloud: CloudSyncState,
    onConsent: () -> Boolean,
    onRetry: () -> Unit,
    onOffline: () -> Unit,
) {
    val env = LocalEnv.current
    val ar = env.lang == "ar"
    fun copy(en: String, arabic: String) = if (ar) arabic else en
    var failed by remember { mutableStateOf(false) }
    Page(copy("Your CVs on every device", "سيرك على كل أجهزتك"), null) { pad ->
        ListPage(pad) {
            item {
                RowTitle(copy("Save to your Google account", "احفظ سيرك على حساب Google"))
                Muted(copy(
                    "Your CV text and account profile sync between this app and the website. Photos stay on your device. Previous guest drafts are not uploaded automatically.",
                    "سيرك وبيانات ملفك الشخصي بتتزامن بين التطبيق والموقع. الصور بتفضل على جهازك. مسودات الضيف القديمة مش هتترفع تلقائيًا."
                ))
            }
            if (!consented) {
                item {
                    PrimaryButton(copy("Continue and sync", "كمّل وفعّل المزامنة"), {
                        failed = !onConsent()
                    }, Modifier.fillMaxWidth())
                }
                if (failed) item { StatusText(env.t("ui.account.syncEnableFailed")) }
            } else {
                when (cloud) {
                    CloudSyncState.RETRY, CloudSyncState.CONFLICT -> {
                        item { StatusText(copy(
                            "Your account has not finished syncing. Local work is safe; we will not silently replace a competing copy.",
                            "المزامنة مع حسابك لسه ما اكتملتش. شغلك على الجهاز محفوظ، ومش هنستبدل نسخة مختلفة تلقائيًا."
                        )) }
                        item { PrimaryButton(copy("Try sync again", "جرّب المزامنة تاني"), onRetry, Modifier.fillMaxWidth()) }
                        item { SecondaryButton(copy("Continue with local data for now", "كمّل بالبيانات المحلية مؤقتًا"), onOffline, Modifier.fillMaxWidth()) }
                    }
                    else -> item { StatusText(copy("Getting your saved CVs…", "بنحمّل سيرك المحفوظة…")) }
                }
            }
            item { SecondaryButton(env.t("ui.account.signOut"), { accounts.signOut() }, Modifier.fillMaxWidth()) }
        }
    }
}
