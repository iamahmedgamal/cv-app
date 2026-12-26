package cv.app

import kotlinx.serialization.Serializable
import kotlinx.serialization.SerialName
import kotlinx.serialization.json.Json

/** Server read model only. This is never an authority to grant/spend credits, restore purchases or send a provider request. */
@Serializable
data class AiPolicyStatus(
    val version: Int, val balance: Int, @SerialName("trial_claimed") val trialClaimed: Boolean,
    val reward: AiReward, val actions: Map<String, AiAction>, val provider: AiProvider, val offers: AiOffers,
    @SerialName("local_core_free") val localCoreFree: Boolean, val lab: Boolean,
) {
    fun valid(): Boolean = version > 0 && balance >= 0 && localCoreFree && lab &&
        actions.keys.containsAll(ACTIONS) && actions.values.all { it.cost in 1..100 } &&
        reward.remainingToday in 0..100 && reward.creditAmount in 1..100 && reward.resetAt.isNotBlank() &&
        offers.pack.credits > 0 && offers.pass.credits > 0 && offers.pass.days > 0 &&
        offers.pack.price >= 0 && offers.pass.price >= 0
    /** A permissive UI state is not permission: server owns authorization and charge, always. */
    fun displayEligibility(action: String, verified: Boolean, fresh: Boolean): AiEligibility = when {
        !verified -> AiEligibility.SIGN_IN
        !fresh || !valid() -> AiEligibility.STALE
        !provider.available || actions[action]?.enabled != true -> AiEligibility.UNAVAILABLE
        balance < actions.getValue(action).cost -> AiEligibility.LOW_BALANCE
        else -> AiEligibility.ELIGIBLE
    }
    companion object {
        val ACTIONS = listOf("paragraph", "bullets", "draft", "tailor", "cover_letter", "interview")
        private val json = Json { ignoreUnknownKeys = true }
        fun parse(raw: String): AiPolicyStatus? = runCatching {
            json.decodeFromString<AiPolicyStatus>(raw).takeIf { it.valid() }
        }.getOrNull()
    }
}
@Serializable data class AiReward(val enabled: Boolean, @SerialName("remaining_today") val remainingToday: Int,
    @SerialName("reset_at") val resetAt: String, @SerialName("credit_amount") val creditAmount: Int,
    @SerialName("web_available") val webAvailable: Boolean)
@Serializable data class AiAction(val cost: Int, val enabled: Boolean)
@Serializable data class AiProvider(val available: Boolean, val reason: String? = null)
@Serializable data class AiOffers(val pack: AiPack, val pass: AiPass)
@Serializable data class AiPack(val credits: Int, val sku: String, @SerialName("price_hypothesis_egp") val price: Int)
@Serializable data class AiPass(val credits: Int, val days: Int, val sku: String, @SerialName("price_hypothesis_egp") val price: Int)
enum class AiEligibility { SIGN_IN, STALE, UNAVAILABLE, LOW_BALANCE, ELIGIBLE }
