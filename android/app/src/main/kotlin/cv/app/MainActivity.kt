package cv.app

import android.os.Bundle
import android.os.Build
import androidx.core.view.WindowCompat
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.safeDrawing
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.material3.MaterialTheme
import androidx.compose.runtime.SideEffect
import androidx.compose.ui.Modifier
import androidx.activity.result.contract.ActivityResultContracts
import cv.core.AccountController
import cv.core.AccountState
import androidx.activity.ComponentActivity
import androidx.activity.compose.BackHandler
import androidx.activity.compose.setContent
import androidx.activity.viewModels
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.key
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue

class MainActivity : ComponentActivity() {
    private val vm: AppViewModel by viewModels()
    private var accounts: GoogleAccountController? = null
    private val accountResult = registerForActivityResult(ActivityResultContracts.StartActivityForResult()) { result ->
        accounts?.result(result.data)
    }
    override fun onDestroy() { accounts?.close(); super.onDestroy() }
    override fun onStart() { super.onStart(); vm.resumeSync() }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        // API 35+ draws edge-to-edge. Opt in on earlier devices too, and consume safe drawing
        // insets exactly once at the Root wrapper so tappable UI is not under system bars/IME.
        WindowCompat.setDecorFitsSystemWindows(window, false)
        if (Build.VERSION.SDK_INT < 35) {
            @Suppress("DEPRECATION")
            window.statusBarColor = android.graphics.Color.TRANSPARENT
            @Suppress("DEPRECATION")
            window.navigationBarColor = if (Build.VERSION.SDK_INT >= 26) android.graphics.Color.TRANSPARENT else android.graphics.Color.BLACK
        }
        // The engine is loaded once here. If the native library cannot load on this device, the app must still open:
        // every engine call site reads the placeholder as "engine unavailable" and says so, instead of dying at launch.
        Engines.pdf = try {
            app.cv.pdf.PdfBootstrap.create(this)
        } catch (c: kotlinx.coroutines.CancellationException) { throw c } catch (t: Throwable) {
            app.cv.pdf.UnavailablePdfEngine("engine load failed: " + (t.message ?: t.javaClass.simpleName))
        }
        // Offline lab uses a separate Android application sandbox and cannot initialize cloud auth.
        val accountController: AccountController = if (BuildConfig.CV_OFFLINE_LAB) {
            vm.remoteFor = null
            val controller = if (BuildConfig.CV_ONBOARDING_LAB) SyntheticOnboardingController(this) else OfflineLabAccountController
            vm.observeSessions(controller)
            controller
        } else {
            val controller = GoogleAccountController(this) { intent -> accountResult.launch(intent) }
            accounts = controller
            vm.remoteFor = { uid ->
                cv.core.DocumentRemoteStore(uid, FirestoreTransport(com.google.firebase.firestore.FirebaseFirestore.getInstance()))
            }
            vm.observeSessions(controller)
            controller.observe { state ->
                val uid = (state as? AccountState.SignedIn)?.account?.id
                if (uid != null && vm.maySync(uid)) vm.syncInBackground(uid)
            }
            controller
        }
        val fonts = AppFonts(this)
        setContent {
            val lang by vm.uiLang.collectAsState()
            val theme by vm.theme.collectAsState()
            AppTheme(vm, fonts, lang, theme) {
                val dark = LocalEnv.current.dark
                SideEffect {
                    WindowCompat.getInsetsController(window, window.decorView).apply {
                        isAppearanceLightStatusBars = !dark
                        if (Build.VERSION.SDK_INT >= 26) isAppearanceLightNavigationBars = !dark
                    }
                }
                // windowInsetsPadding consumes the insets for nested Material3 Scaffold/TopAppBar;
                // no extra status/nav padding on individual screen roots.
                Box(Modifier.fillMaxSize().background(MaterialTheme.colorScheme.background)
                    .windowInsetsPadding(WindowInsets.safeDrawing)) {
                    Root(vm, accountController)
                }
            }
        }
    }
}

@Composable
fun Root(vm: AppViewModel, accounts: AccountController) {
    val recovery by vm.recoveryRequired.collectAsState()
    if(recovery) {
        StorageRecoveryScreen(vm,accounts);return
    }
    if (BuildConfig.CV_OFFLINE_LAB && !BuildConfig.CV_ONBOARDING_LAB) {
        WorkspaceRoot(vm, accounts)
        return
    }
    var state by remember(accounts) { mutableStateOf(accounts.state()) }
    DisposableEffect(accounts) {
        val unsubscribe = accounts.observe { state = it }
        onDispose { unsubscribe() }
    }
    val uid = (state as? AccountState.SignedIn)?.account?.id
    when (onboardingDestination(state, uid?.let(vm::deletionPending) == true)) {
        OnboardingDestination.WORKSPACE -> key(uid) {
            // Only real transport enters the consent step. Synthetic lab accounts remain isolated.
            if (uid == null || vm.remoteFor == null) {
                WorkspaceRoot(vm, accounts)
            } else {
                val cloud by vm.cloudSync.collectAsState()
                var consented by remember(uid) { mutableStateOf(vm.maySync(uid)) }
                var firstPull by remember(uid) { mutableStateOf(false) }
                LaunchedEffect(cloud) { if (cloud == CloudSyncState.SYNCED) firstPull = false }
                if (!consented || firstPull) {
                    SyncConsentScreen(
                        accounts = accounts,
                        consented = consented,
                        cloud = cloud,
                        onConsent = {
                            vm.enableSync(uid).also { ok ->
                                if (ok) { consented = true; firstPull = true }
                            }
                        },
                        onRetry = { vm.syncInBackground(uid, userRetry = true) },
                        onOffline = { firstPull = false },
                    )
                } else {
                    WorkspaceRoot(vm, accounts)
                }
            }
        }
        OnboardingDestination.DELETION_RECOVERY -> AccountScreen(vm, accounts, null)
        OnboardingDestination.CHECKING, OnboardingDestination.SIGN_IN -> {
            var guestOffline by remember { mutableStateOf(false) }
            if (guestOffline) WorkspaceRoot(vm, accounts)
            else MandatorySignInScreen(vm, accounts, state, onContinueOffline = { guestOffline = true })
        }
    }
}

@Composable
private fun WorkspaceRoot(vm: AppViewModel, accounts: AccountController) {
    var stack by remember { mutableStateOf(listOf<Screen>(if (BuildConfig.CV_AI_CONNECTED_LAB) Screen.AiPolicyLab else Screen.Home)) }
    fun go(s: Screen) { stack = stack + s }
    fun back() { if (stack.size > 1) stack = stack.dropLast(1) }
    BackHandler(stack.size > 1) { back() }
    when (val s = stack.last()) {
        Screen.Account -> AccountScreen(vm, accounts, ::back)
        Screen.Home -> HomeScreen(vm, ::go)
        Screen.Profile -> ProfileHub(vm, ::go, ::back)
        Screen.ProfilePersonal -> PersonalEditor(vm, ::back)
        is Screen.ProfilePersonalFromCv -> PersonalEditor(vm, ::back, s.initialLocale)
        is Screen.ProfileList -> ProfileList(vm, s.key, ::go, ::back, s.initialLocale)
        is Screen.ProfileItem -> ItemEditor(vm, s.key, s.id, ::back, s.initialLocale)
        is Screen.VoiceDraft -> if (BuildConfig.DEBUG && BuildConfig.CV_VOICE_LAB) VoiceDraftScreen(vm,s.kind,s.initialLocale,s.targetCvId,s.sectionId,::back) else ProfileHub(vm,::go,::back)
        is Screen.CvEditor -> CvEditorScreen(vm, s.cvId, ::go, ::back)
        is Screen.Export -> ExportScreen(vm, s.cvId, ::back)
        is Screen.Versions -> VersionsScreen(vm, s.cvId, ::back)
        is Screen.Snapshots -> SnapshotsScreen(vm, s.cvId, ::back)
        Screen.Trash -> TrashScreen(vm, ::back)
        Screen.Settings -> SettingsScreen(vm, ::go, ::back)
        Screen.AiPolicyLab -> if (BuildConfig.CV_AI_POLICY_LAB) AiPolicyPreviewScreen(::back) { go(Screen.Home) } else SettingsScreen(vm, ::go, ::back)
        Screen.Privacy -> TextPage("ui.privacy.title", listOf("ui.privacy.p1", "ui.privacy.p2", "ui.privacy.p3", "ui.privacy.p4"), ::back)
        Screen.About -> TextPage("ui.about.title", listOf("ui.about.p1", "ui.about.p2"), ::back)
        Screen.Backup -> BackupScreen(vm, ::back)
        Screen.CoverList -> CoverListScreen(vm, ::go, ::back)
        is Screen.CoverEdit -> CoverEditScreen(vm, s.id, ::back)
        Screen.Website -> WebsiteScreen(vm, ::back)
        is Screen.Ats -> AtsScreen(vm, s.cvId, ::back)
        Screen.ImportCv -> ImportScreen(vm, ::go, ::back)
        Screen.FreeAiStudio -> FreeAiStudioScreen(vm, ::back)
    }
}
