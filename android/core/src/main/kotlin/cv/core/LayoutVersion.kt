package cv.core

/** Candidate renderer routing. Legacy saved hashes are authoritative; unknown import origin is never guessed. */
object LayoutVersion {
    val hashes = linkedMapOf(
        "native-legacy" to "b6ae604db388392ae4aad469f8b329d24d69fd47111158310d9b3213115ec3bf",
        "web-legacy" to "d09dba13702bb322fd0ee5460d183d8b977d408ca94d75b79ae42a496f8e989d",
        "ats-v2" to "d3421c1264433fc07cb0398acd00b8a06e7e7dfdb54a346b64bd80c8ab8f114b",
    )
    enum class Origin { NATIVE_LOCAL, WEB_LOCAL, UNKNOWN }
    sealed interface Route {
        data class Selected(val version: String, val variant: String, val sha256: String) : Route
        data class Blocked(val reason: String) : Route
        data object ChoiceRequired : Route
    }
    fun route(templateId: String, version: String? = null, variant: String? = null,
              snapshotTemplateId: String? = null, snapshotHash: String? = null, hasSnapshot: Boolean = false,
              origin: Origin = Origin.UNKNOWN): Route {
        fun blocked(reason: String) = Route.Blocked(reason)
        fun selected(v: String) = Route.Selected(v, variant ?: if (v == "native-legacy") "a" else "b", hashes.getValue(v))
        if (version != null && version !in hashes) return blocked("unsupported-layout")
        if (variant != null && variant !in setOf("a", "b")) return blocked("unsupported-variant")
        if (hasSnapshot) {
            val v = hashes.entries.firstOrNull { snapshotHash == it.value || snapshotHash == it.value.take(12) }?.key
                ?: return blocked("unknown-snapshot-hash")
            if (snapshotTemplateId != templateId) return blocked("snapshot-template-conflict")
            if (version != null && version != v) return blocked("snapshot-version-conflict")
            if (v == "native-legacy" && variant == "b") return blocked("snapshot-variant-conflict")
            if (v == "ats-v2" && variant == null) return blocked("snapshot-variant-required")
            return selected(v)
        }
        if (version != null) {
            if (version == "native-legacy" && variant == "b") return blocked("unsupported-variant")
            if (version == "ats-v2" && variant == null) return blocked("variant-required")
            return selected(version)
        }
        return when {
            variant != null || origin == Origin.WEB_LOCAL -> selected("web-legacy")
            origin == Origin.NATIVE_LOCAL -> selected("native-legacy")
            else -> Route.ChoiceRequired
        }
    }
}
