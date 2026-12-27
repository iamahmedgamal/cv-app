package cv.app

import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.foundation.layout.Column
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.ui.Modifier
import kotlinx.coroutines.launch
import cv.core.AccountController
import cv.core.AccountState

/**
 * The account screen, built against the seam: it renders whatever [AccountController] says and does nothing else.
 *
 * Reached from the app's own navigation (`Screen.Account` in MainActivity), with the Google controller as the
 * provider. The screenshot harness and the Robolectric tests drive it with a fake controller, so its states stay
 * provable without a project or a signed-in device.
 */
@Composable
fun AccountScreen(vm: AppViewModel, controller: AccountController, back: (() -> Unit)?) {
    val env = LocalEnv.current
    if (controller === OfflineLabAccountController) {
        Page(env.t("ui.account.title"), back) { pad ->
            ListPage(pad) { item { Muted(env.t("ui.account.offlineLab")) } }
        }
        return
    }
    // The controller is the source of truth. This only re-reads it after an action, so the screen never invents a state
    // it was not told, and Unknown stays on screen while the app is still asking.
    var state by remember(controller) { mutableStateOf(controller.state()) }
    var confirmDelete by remember { mutableStateOf(false) }
    var deletionUid by remember { mutableStateOf<String?>(null) }
    var busy by remember { mutableStateOf(false) }
    var deleteError by remember { mutableStateOf<String?>(null) }
    val scope = rememberCoroutineScope()
    val currentUid = (state as? AccountState.SignedIn)?.account?.id
    val cloud by vm.cloudSync.collectAsState()
    var syncClaimedNow by remember(currentUid) { mutableStateOf(false) }
    var syncEnableFailed by remember(currentUid) { mutableStateOf(false) }
    LaunchedEffect(currentUid, deletionUid) {
        if (deletionUid != null && currentUid != deletionUid) confirmDelete = false
    }
    DisposableEffect(controller) {
        val unsubscribe = controller.observe { state = it }
        onDispose { unsubscribe() }
    }
    Page(env.t("ui.account.title"), back) { pad ->
        ListPage(pad) {
            when (val s = state) {
                is AccountState.Unknown -> item { Muted(env.t("ui.account.checking")) }

                is AccountState.SignedOut -> {
                    item { Muted(env.t("ui.account.why")) }
                    item {
                        PrimaryButton(env.t("ui.account.signIn"), { controller.signIn(); state = controller.state() }, Modifier.fillMaxWidth())
                    }
                    item { Muted(env.t("ui.account.localFirst")) }
                }

                is AccountState.SignedIn -> {
                    // A failed deletion says so on the page, not only inside the dialog that raised it: the dialog can
                    // be dismissed, and a wipe that failed after it started is the one thing nobody should have to
                    // guess about from a screen that looks unchanged.
                    deleteError?.let { item { Muted(env.t(it)) } }
                    item {
                        SectionCard {
                            RowTitle(s.account.displayName ?: s.account.email ?: env.t("ui.account.title"))
                            s.account.email?.let { Muted(it) }
                        }
                    }
                    // A claimed collection may be uploaded; until the person says yes here, nothing leaves the phone.
                    val uid = s.account.id
                    val pendingAuthDeletion = vm.deletionPending(uid)
                    val claimed = !pendingAuthDeletion && (syncClaimedNow || vm.maySync(uid))
                    item { Muted(env.t(if (pendingAuthDeletion) "ui.account.deleteAuthPending" else if (claimed) "ui.account.syncOn" else "ui.account.syncNote")) }
                    if (!claimed && !pendingAuthDeletion) {
                        item {
                            PrimaryButton(env.t("ui.account.syncEnable"), {
                                syncClaimedNow = vm.enableSync(uid)
                                syncEnableFailed = !syncClaimedNow
                            }, Modifier.fillMaxWidth())
                        }
                    }
                    if (syncEnableFailed) item { Muted(env.t("ui.account.syncEnableFailed")) }
                    if (claimed) {
                        val status = when (cloud) {
                            CloudSyncState.IDLE -> if(env.lang=="ar") "المزامنة لسه ما اتأكدتش." else "Sync has not been confirmed yet."
                            CloudSyncState.PENDING, CloudSyncState.SYNCING -> if(env.lang=="ar") "التغييرات محفوظة على الجهاز؛ بنزامنها." else "Changes are local; syncing."
                            CloudSyncState.SYNCED -> if(env.lang=="ar") "آخر مزامنة اكتملت." else "Last sync completed."
                            CloudSyncState.RETRY -> if(env.lang=="ar") "المزامنة لسه ما اكتملتش. بياناتك على الجهاز محفوظة." else "Sync is pending. Your local data is safe."
                            CloudSyncState.CONFLICT -> if(env.lang=="ar") "فيه تعارض في المزامنة. النسخ محفوظة ومش هنستبدلها تلقائيًا." else "Sync conflict. Copies are retained; nothing is silently overwritten."
                        }
                        item { Muted(status) }
                        if (cloud == CloudSyncState.RETRY || cloud == CloudSyncState.CONFLICT) item {
                            SecondaryButton(if(env.lang=="ar") "جرّب المزامنة تاني" else "Try sync again", {
                                vm.syncInBackground(uid, userRetry = true)
                            }, Modifier.fillMaxWidth())
                        }
                    }
                    item {
                        SecondaryButton(env.t("ui.account.signOut"), { controller.signOut(); state = controller.state() }, Modifier.fillMaxWidth())
                    }
                    // Deleting the account lives here and nowhere else: the screen lists what goes before the button,
                    // and the deletion itself is the wipe, then the device, then the account.
                    item {
                        SecondaryButton(env.t(if (pendingAuthDeletion) "ui.account.deleteAuthRetry" else "ui.account.delete"), { if (!busy) { deleteError = null; deletionUid = uid; confirmDelete = true } }, Modifier.fillMaxWidth())
                    }
                }

                is AccountState.Failed -> {
                    item { Muted(env.t("ui.account.failed")) }
                    item {
                        PrimaryButton(env.t("ui.account.retry"), { controller.signIn(); state = controller.state() }, Modifier.fillMaxWidth())
                    }
                }
            }
        }
    }
    if (confirmDelete && deletionUid == currentUid && deletionUid != null) {
        val pendingAuth = vm.deletionPending(checkNotNull(deletionUid))
        val inventory = if (pendingAuth) null else remember(deletionUid) { vm.deletionInventory() }
        AlertDialog(
            onDismissRequest = { if (!busy) confirmDelete = false },
            title = { Text(env.t("ui.account.deleteTitle")) },
            text = {
                Column {
                    if (inventory == null) {
                        Text(env.t("ui.account.deleteAuthPending"))
                    } else {
                        Text(env.t("ui.account.deleteBody"))
                        Text(env.t("ui.account.deleteList", "cvs" to inventory.cvTitles.size, "versions" to inventory.versionCount))
                        if (inventory.cvTitles.isNotEmpty()) Text(inventory.cvTitles.joinToString(" · "))
                    }
                    if (busy) Text(env.t("ui.account.deleting"))
                    deleteError?.let { Text(env.t(it)) }
                }
            },
            confirmButton = {
                TextButton(enabled = !busy, onClick = {
                    busy = true; deleteError = null
                    val uid = deletionUid
                    if (uid == null || (controller.state() as? AccountState.SignedIn)?.account?.id != uid) { busy = false; confirmDelete = false } else scope.launch {
                        val wiped = runCatching { vm.deleteAccount(uid) }
                        if (wiped.isFailure) { busy = false; deleteError = "ui.account.deleteFailed"; return@launch }
                        val ctl = controller as? GoogleAccountController
                        if (ctl == null) { busy = false; confirmDelete = false; state = controller.state(); return@launch }
                        ctl.deleteAccount(uid) { err ->
                            vm.finishAuthDeletion(uid, err == null)
                            busy = false; deleteError = if (err == null) null else "ui.account.deleteAuthPending"
                            // The dialog closes on success only. On failure it stays open with the reason, and the
                            // same reason is already on the page behind it for when it is dismissed.
                            if (err == null) confirmDelete = false
                            state = controller.state()
                        }
                    }
                }) { Text(env.t(if (pendingAuth) "ui.account.deleteAuthRetry" else "ui.account.deleteConfirm")) }
            },
            dismissButton = {
                TextButton(enabled = !busy, onClick = { confirmDelete = false }) { Text(env.t("ui.account.cancel")) }
            },
        )
    }

}
