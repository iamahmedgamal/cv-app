package cv.app

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive

/** Explicit isolated lab only. No auth launch, IO to server, ads, billing, provider or local credit mutation. */
@Composable
fun AiPolicyPreviewScreen(back: () -> Unit) {
    val env = LocalEnv.current
    val ctx = LocalContext.current
    val strings = remember { runCatching { Json.parseToJsonElement(ctx.assets.open("ai-policy/strings.json").bufferedReader().use { it.readText() }).jsonObject }.getOrNull() }
    val source = remember { runCatching { AiPolicyStatus.parse(ctx.assets.open("ai-policy/status.json").bufferedReader().use { it.readText() }) }.getOrNull() }
    fun t(k: String) = strings?.get(env.lang)?.jsonObject?.get(k)?.jsonPrimitive?.content
        ?: strings?.get("en")?.jsonObject?.get(k)?.jsonPrimitive?.content ?: k
    val states = listOf("sign_in", "loading", "offline", "ready", "low", "off", "legacy")
    var state by rememberSaveable { mutableStateOf("off") }
    var note by rememberSaveable { mutableStateOf("") }
    val verified = state !in listOf("sign_in", "legacy", "loading")
    val fresh = state !in listOf("offline", "loading")
    val model = source?.let { s -> when (state) {
        "ready" -> s.copy(balance = 8, provider = AiProvider(true))
        "low" -> s.copy(balance = 1, provider = AiProvider(true))
        else -> s
    } }
    fun cost(n: Int) = "$n ${t(if (n == 1) "credit_one" else "credit_many")}"
    Page(t("title"), back) { pad ->
        ListPage(pad) {
            item {
                Muted(t("preview"))
                RowTitle(t("scenario"))
                ChipRow(states.map { it to t(it) }, state) { state = it; note = "" }
            }
            if (!verified) {
                item {
                    SectionCard {
                        RowTitle(t(state))
                        if (state == "loading") {
                            StatusText(t("loading"))
                            SecondaryButton(t("retry"), { note = "loading" }, Modifier.fillMaxWidth())
                        } else {
                            Muted(t(if (state == "legacy") "legacy_hint" else "sign_in_hint"))
                            SecondaryButton(t("google"), {}, Modifier.fillMaxWidth(), enabled = false)
                            SecondaryButton(t("linkedin"), {}, Modifier.fillMaxWidth(), enabled = false)
                            Muted(t("not_configured"))
                            if (state == "legacy") Muted(t("migration"))
                        }
                    }
                }
            } else {
                item {
                    SectionCard {
                        Muted(t("balance"))
                        Text(if (fresh && model != null) model.balance.toString() else "—",
                            style = MaterialTheme.typography.displaySmall, color = env.colors.ink)
                        Muted(t(if (state == "offline") "offline_hint" else "mock"))
                        if (!fresh || model == null) StatusText(t("no_data"))
                        else if (!model.provider.available) StatusText(t("off"))
                        Muted(t("free"))
                    }
                }
                item { RowTitle(t("actions")); Muted(t("same_quality")) }
                items(AiPolicyStatus.ACTIONS.size) { idx ->
                    val id = AiPolicyStatus.ACTIONS[idx]
                    val action = model?.actions?.get(id)
                    val eligibility = model?.displayEligibility(id, verified, fresh) ?: AiEligibility.STALE
                    SectionBlock {
                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            Text(t(id), Modifier.weight(1f), style = MaterialTheme.typography.titleMedium)
                            Text(if (action == null || !fresh) "—" else cost(action.cost), color = env.colors.ink)
                        }
                        val hint = when (eligibility) {
                            AiEligibility.ELIGIBLE -> "eligible"
                            AiEligibility.LOW_BALANCE -> "low"
                            AiEligibility.STALE -> "stale"
                            AiEligibility.SIGN_IN -> "sign_in"
                            else -> "disabled"
                        }
                        Muted(t(hint))
                        if (eligibility == AiEligibility.ELIGIBLE) SecondaryButton(t(id), { note = "eligible" }, Modifier.fillMaxWidth())
                    }
                    Hairline()
                }
                if (model != null) {
                    item {
                        SectionCard {
                            RowTitle(t("trial"))
                            Muted(t(if (model.trialClaimed) "trial_claimed" else "trial_available"))
                            Hairline()
                            RowTitle(t("reward"))
                            Muted(t("reward_hint_android"))
                            if (fresh) Muted("${model.reward.remainingToday} · ${t("reset")} ${model.reward.resetAt}")
                            SecondaryButton(t("reward"), {}, Modifier.fillMaxWidth(), enabled = false)
                            RowTitle(t("offers"))
                            Muted(t("price_note"))
                            Text("${t("pack")} · ${cost(model.offers.pack.credits)} · ${model.offers.pack.price} ${t("currency")}")
                            Text("${t("pass")} · ${cost(model.offers.pass.credits)} · ${model.offers.pass.price} ${t("currency")}")
                        }
                    }
                }
            }
            item { Muted(t("working")); if (note.isNotBlank()) StatusText(t(note)) }
        }
    }
}
