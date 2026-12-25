package cv.app

import androidx.activity.ComponentActivity
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.isDialog
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import cv.core.Account
import cv.core.AccountController
import cv.core.AccountState
import cv.core.Codec
import kotlinx.coroutines.runBlocking
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.annotation.Config
import java.io.File

/**
 * The delete-account path on the account screen: what the confirm dialog says, that it opens only from the delete
 * button, and that cancelling leaves the account exactly as it was.
 *
 * These are assertions, not frames: the pictures are shot by ScreenHarnessTest, and what is proven here is behaviour.
 * The wipe itself is proven in `:core` (AccountDeletionTest); what this file covers is the screen that decides whether
 * anyone ever reaches it.
 */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [33], qualifiers = "w320dp-h1400dp-xhdpi")
class DeleteAccountScreenTest {
    @get:Rule val rule = createAndroidComposeRule<ComponentActivity>()

    private fun seeded(): Pair<AppViewModel, cv.core.CvDocument> {
        val app = RuntimeEnvironment.getApplication()
        Settings.of(app).uiLang = "ar"
        val doc = Codec.parseDocument(File("../../contracts/corpus/cases/01-ar-experienced.json").readText())
        val store = FileCvStore(File(app.filesDir, "cv"))
        store.save(doc, doc.cvs.first().id)
        val vm = AppViewModel(app)
        runBlocking { vm.measure(doc.cvs.first().id) }
        return vm to doc
    }

    /** The controller is the screen's only source of truth, so the test drives it rather than the screen's state. */
    private class ShownAccount(private var shown: AccountState) : AccountController {
        private var listener: ((AccountState) -> Unit)? = null
        override fun observe(listener: (AccountState) -> Unit): () -> Unit {
            this.listener = listener; listener(shown);return { this.listener = null }
        }
        fun change(next: AccountState) { shown = next; listener?.invoke(next) }
        override fun state() = shown
        override fun signIn() {}
        override fun signOut() {}
    }

    private fun show(vm: AppViewModel, state: AccountState = AccountState.SignedIn(Account("u1", "ahmed@example.com", "أحمد جمال"))): ShownAccount {
        val controller = ShownAccount(state)
        val app = RuntimeEnvironment.getApplication()
        rule.setContent {
            AppTheme(vm, AppFonts(app), "ar", "light") {
                AccountScreen(vm, controller, {})
            }
        }
        rule.waitForIdle()
        return controller
    }

    @Test fun theDialogIsNotThereUntilTheButtonIsPressed() {
        val (vm, _) = seeded()
        show(vm)
        rule.onNode(isDialog()).assertDoesNotExist()
        rule.onNode(hasText(vm.t("ui.account.deleteTitle"))).assertDoesNotExist()
    }

    @Test fun theButtonOpensTheConfirmAndItNamesTheCvThatGoes() {
        val (vm, doc) = seeded()
        show(vm)
        rule.onNode(hasText(vm.t("ui.account.delete"))).performClick()
        rule.waitForIdle()
        rule.onNode(isDialog()).assertIsDisplayed()
        rule.onNodeWithText(vm.t("ui.account.deleteTitle")).assertIsDisplayed()
        // The name, not only the count: a count cannot tell anyone which CV they are about to lose.
        rule.onNodeWithText(doc.cvs.first().name, substring = true).assertIsDisplayed()
        // Both ways out are on the dialog, and the destructive one is the labelled confirm, not the dismiss.
        rule.onNodeWithText(vm.t("ui.account.deleteConfirm")).assertIsDisplayed()
        rule.onNodeWithText(vm.t("ui.account.cancel")).assertIsDisplayed()
    }

    @Test fun cancelClosesTheDialogAndLeavesTheAccountSignedIn() {
        val (vm, _) = seeded()
        show(vm)
        rule.onNode(hasText(vm.t("ui.account.delete"))).performClick()
        rule.waitForIdle()
        rule.onNodeWithText(vm.t("ui.account.cancel")).performClick()
        rule.waitForIdle()
        rule.onNode(isDialog()).assertDoesNotExist()
        rule.onNode(hasText(vm.t("ui.account.delete"))).assertIsDisplayed()
        rule.onNodeWithText("ahmed@example.com").assertIsDisplayed()
    }

    @Test fun accountSwitchInvalidatesTheOldDestructiveConfirmation() {
        val (vm, _) = seeded()
        val controller = show(vm)
        rule.onNode(hasText(vm.t("ui.account.delete"))).performClick()
        rule.waitForIdle()
        rule.onNode(isDialog()).assertIsDisplayed()
        rule.runOnIdle { controller.change(AccountState.SignedIn(Account("u2","other@example.com","Other"))) }
        rule.waitForIdle()
        rule.onNode(isDialog()).assertDoesNotExist()
        rule.onNodeWithText("other@example.com").assertIsDisplayed()
        rule.onNodeWithText(vm.t("ui.account.deleteConfirm")).assertDoesNotExist()
    }

    @Test fun invalidOwnerMetadataCannotCrashEnableAndShowsARecoverableFailure() {
        val (vm, _) = seeded()
        val app = RuntimeEnvironment.getApplication()
        val collection = LocalCollectionRouter(app.filesDir).account("u1")
        LocalOwnershipStore(collection).claim("wrong-owner", true)
        vm.onSession("u1")
        show(vm)
        rule.onNodeWithText(vm.t("ui.account.syncEnable")).performClick()
        rule.waitForIdle()
        rule.onNodeWithText(vm.t("ui.account.syncEnableFailed")).assertIsDisplayed()
        rule.onNodeWithText(vm.t("ui.account.syncEnable")).assertIsDisplayed()
    }
}
