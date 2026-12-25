package cv.core

/** Candidate renderer routing. Legacy saved hashes are authoritative; unknown import origin is never guessed. */
object LayoutVersion {
    val hashes = linkedMapOf(
        "native-legacy" to "b6ae604db388392ae4aad469f8b329d24d69fd47111158310d9b3213115ec3bf",
        "web-legacy" to "d09dba13702bb322fd0ee5460d183d8b977d408ca94d75b79ae42a496f8e989d",
        "ats-v2" to "d3421c1264433fc07cb0398acd00b8a06e7e7dfdb54a346b64bd80c8ab8f114b",
        "ats-v3" to "d22b68353c23af9b7783f5c6b3bd914bbabf19d53c2466440094d1281a83c790",
    )
    val templateIds = setOf("clean-1","classic-1","compact-1","minimal-1","executive-1","boldheaders-1","magazine-1","cards-1","marker-1","organised-1","creative-1","twotone-1","band-1","bandcolour-1","sidebar-1","sidebarcolour-1","timeline-1","tabular-1","framed-1","institutional-1")
    val nativeA = mapOf("organised-1" to "#14494A","bandcolour-1" to "#1F3A5F","sidebarcolour-1" to "#1F4D3A","boldheaders-1" to "#2E3A45","twotone-1" to "#5B2333","magazine-1" to "#2B3A67","cards-1" to "#7A3B2E","tabular-1" to "#232323","marker-1" to "#4A2545","framed-1" to "#3F2E56")
    val webA = mapOf("creative-1" to "#5B2333","organised-1" to "#14494A","bandcolour-1" to "#1F3A5F","sidebarcolour-1" to "#1F4D3A","boldheaders-1" to "#2E3A45","twotone-1" to "#5B2333","magazine-1" to "#2B3A67","cards-1" to "#7A3B2E","tabular-1" to "#232323","marker-1" to "#4A2545","framed-1" to "#3F2E56")
    val webB = mapOf("clean-1" to "#1F3A5F","minimal-1" to "#2F5D50","executive-1" to "#8A6D3B","creative-1" to "#5B2333","classic-1" to "#6E1F2A","organised-1" to "#14494A")
    fun colours(route: Route.Selected): Map<String,String> = if(route.version=="native-legacy")nativeA else if(route.variant=="b")webA+webB else webA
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
        if(templateId !in templateIds) return blocked("unsupported-template")
        if (version == "choice-required" && !hasSnapshot) return Route.ChoiceRequired
        if (version != null && version !in hashes) return blocked("unsupported-layout")
        if (variant != null && variant !in setOf("a", "b")) return blocked("unsupported-variant")
        if (hasSnapshot) {
            val v = hashes.entries.firstOrNull { snapshotHash == it.value || snapshotHash == it.value.take(12) }?.key
                ?: return blocked("unknown-snapshot-hash")
            if (snapshotTemplateId != templateId) return blocked("snapshot-template-conflict")
            if (version != null && version != v) return blocked("snapshot-version-conflict")
            if (v == "native-legacy" && variant == "b") return blocked("snapshot-variant-conflict")
            if (v.startsWith("ats-v") && variant == null) return blocked("snapshot-variant-required")
            return selected(v)
        }
        if (version != null) {
            if (version == "native-legacy" && variant == "b") return blocked("unsupported-variant")
            if (version.startsWith("ats-v") && variant == null) return blocked("variant-required")
            return selected(version)
        }
        return when {
            variant != null || origin == Origin.WEB_LOCAL -> selected("web-legacy")
            origin == Origin.NATIVE_LOCAL -> selected("native-legacy")
            else -> Route.ChoiceRequired
        }
    }
}
