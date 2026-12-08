package cv.app

import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import cv.core.AccountController
import cv.core.AccountState

/**
 * The account screen, built against the seam: it renders whatever [AccountController] says and does nothing else.
 *
 * Not in the navigation yet, on purpose. With no provider wired, a sign-in button in the app would be a control that
 * does nothing, which is worse than a screen nobody can reach; it joins the navigation in the same commit that brings
 * the client. The harness shoots it with a fake controller so the states are proven before the provider exists.
 */
@Composable
fun AccountScreen(vm: AppViewModel, controller: AccountController, back: () -> Unit) {
    val env = LocalEnv.current
    // The controller is the source of truth. This only re-reads it after an action, so the screen never invents a state
    // it was not told, and Unknown stays on screen while the app is still asking.
    var state by remember(controller) { mutableStateOf(controller.state()) }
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
                    item {
                        SectionCard {
                            RowTitle(s.account.displayName ?: s.account.email ?: env.t("ui.account.title"))
                            s.account.email?.let { Muted(it) }
                        }
                    }
                    // A claimed collection may be uploaded; until the person says yes here, nothing leaves the phone.
                    val uid = s.account.id
                    val claimed = vm.maySync(uid)
                    item { Muted(env.t(if (claimed) "ui.account.syncOn" else "ui.account.syncNote")) }
                    if (!claimed) {
                        item {
                            PrimaryButton(env.t("ui.account.syncEnable"), { vm.enableSync(uid) }, Modifier.fillMaxWidth())
                        }
                    }
                    item {
                        SecondaryButton(env.t("ui.account.signOut"), { controller.signOut(); state = controller.state() }, Modifier.fillMaxWidth())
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
}
