package cv.app

import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier

/**
 * "Improve summary with AI" — the same flow as the web editor: press,
 * read the disclosure naming the free Pollinations service, consent to
 * sending only this summary text, then keep or discard the suggestion.
 * Nothing is sent before the consent press, and the document is written
 * only when the user keeps the suggestion ([onAccept]).
 */
@Composable
fun AiSummaryButton(text: String, onAccept: (String) -> Unit) {
    val env = LocalEnv.current
    var showDisclosure by remember { mutableStateOf(false) }
    var working by remember { mutableStateOf(false) }
    var suggestion by remember { mutableStateOf<String?>(null) }
    var status by remember { mutableStateOf<String?>(null) }

    SecondaryButton(
        env.t(if (working) "ui.ai.working" else "ui.ai.improveSummary"),
        {
            status = null
            if (text.isBlank()) status = env.t("ui.ai.emptyFirst") else showDisclosure = true
        },
        Modifier.fillMaxWidth(),
        enabled = !working,
    )
    status?.let { StatusText(it, error = true) }

    if (showDisclosure) {
        AlertDialog(
            onDismissRequest = { showDisclosure = false },
            title = { Text(env.t("ui.ai.improveSummary")) },
            text = { Text(env.t("ui.ai.disclosure")) },
            confirmButton = {
                TextButton({
                    showDisclosure = false
                    working = true
                    // Consent was just given for this exact text; the guard
                    // in Ai decides whether the answer may be shown at all.
                    Ai.improveSummaryAsync(text, consent = true) { r ->
                        working = false
                        when {
                            r.ok && r.changed -> suggestion = r.text
                            r.reason == "rate-limited" -> status = env.t("ui.ai.rateLimited")
                            r.reason == "guard-rejected" -> status = env.t("ui.ai.guardRejected")
                            else -> status = env.t("ui.ai.failed")
                        }
                    }
                }) { Text(env.t("ui.ai.send")) }
            },
            dismissButton = {
                TextButton({ showDisclosure = false }) { Text(env.t("ui.common.cancel")) }
            },
        )
    }

    suggestion?.let { proposed ->
        AlertDialog(
            onDismissRequest = { suggestion = null },
            title = { Text(env.t("ui.ai.suggestionTitle")) },
            text = {
                Column {
                    Text(proposed, style = MaterialTheme.typography.bodyMedium)
                    Muted(env.t("ui.ai.suggestionHint"))
                }
            },
            confirmButton = {
                TextButton({ suggestion = null; onAccept(proposed) }) {
                    Text(env.t("ui.ai.keep"))
                }
            },
            dismissButton = {
                TextButton({ suggestion = null }) { Text(env.t("ui.ai.discard")) }
            },
        )
    }
}
