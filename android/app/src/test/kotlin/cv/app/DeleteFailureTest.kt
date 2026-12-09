package cv.app

import androidx.activity.ComponentActivity
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.isDialog
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import androidx.compose.ui.test.onAllNodesWithText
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
import kotlin.test.assertEquals

/**
 * The delete that does not finish.
 *
 * There is no Firebase in this test, so `AppViewModel.deleteAccount` fails the way it fails on a phone with no network:
 * before anything is destroyed. What is proven is that the screen tells the truth about that - the dialog stays open
 * with the reason, the reason is also on the page behind it for when the dialog is dismissed, and the CVs are still
 * there. The outcome this guards against is the one nobody can undo: the local data gone while the screen looks like a
 * success.
 */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [33], qualifiers = "w320dp-h1400dp-xhdpi")
class DeleteFailureTest {
    @get:Rule val rule = createAndroidComposeRule<ComponentActivity>()

    private class ShownAccount(private val shown: AccountState) : AccountController {
        override fun state() = shown
        override fun signIn() {}
        override fun signOut() {}
    }

    @Test fun aWipeThatFailsKeepsTheDialogOpenAndSaysWhy() {
        val app = RuntimeEnvironment.getApplication()
        Settings.of(app).uiLang = "ar"
        val doc = Codec.parseDocument(File("../../contracts/corpus/cases/01-ar-experienced.json").readText())
        val store = FileCvStore(File(app.filesDir, "cv"))
        store.save(doc, doc.cvs.first().id)
        val vm = AppViewModel(app)
        runBlocking { vm.measure(doc.cvs.first().id) }
        val signedIn = AccountState.SignedIn(Account("u1", "ahmed@example.com", "أحمد جمال"))
        rule.setContent {
            AppTheme(vm, AppFonts(app), "ar", "light") {
                AccountScreen(vm, ShownAccount(signedIn), {})
            }
        }
        rule.waitForIdle()
        rule.onNode(hasText(vm.t("ui.account.delete"))).performClick()
        rule.waitForIdle()
        rule.onNodeWithText(vm.t("ui.account.deleteConfirm")).performClick()
        // The wipe runs off the main thread; the failure has to reach the screen, not only the log.
        rule.waitUntil(20_000) {
            rule.onAllNodesWithText(vm.t("ui.account.deleteFailed")).fetchSemanticsNodes().isNotEmpty()
        }
        rule.onNode(isDialog()).assertIsDisplayed()
        // Twice on purpose: once inside the dialog, once on the page behind it. One copy that vanishes with the
        // dialog is how a failed deletion comes to look like a finished one.
        assertEquals(
            2,
            rule.onAllNodesWithText(vm.t("ui.account.deleteFailed")).fetchSemanticsNodes().size,
            "the failure must be in the dialog and on the page, not only in the dialog",
        )
        // Nothing was destroyed: the CV is still in the document the app is holding.
        assertEquals(1, vm.doc.value.cvs.size, "a failed wipe took the CVs with it")
        // And the message survives dismissing the dialog, because it is on the page as well as in the dialog.
        rule.onNodeWithText(vm.t("ui.account.cancel")).performClick()
        rule.waitForIdle()
        rule.onNode(isDialog()).assertDoesNotExist()
        assertEquals(
            1,
            rule.onAllNodesWithText(vm.t("ui.account.deleteFailed")).fetchSemanticsNodes().size,
            "dismissing the dialog must leave the failure on the page",
        )
    }
}
