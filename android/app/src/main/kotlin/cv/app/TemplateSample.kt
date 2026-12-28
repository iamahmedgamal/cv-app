package cv.app

import cv.core.LayoutVersion

/** Exact render-route lookup; never substitute another layout or language. */
internal object TemplateSample {
    private val ids = listOf("clean-1", "classic-1", "minimal-1", "executive-1", "creative-1", "organised-1")
    fun tile(id: String): Int? = ids.indexOf(id).takeIf { it >= 0 }
    fun atlas(route: LayoutVersion.Route, locale: String): Int? {
        if (route !is LayoutVersion.Route.Selected || locale !in setOf("ar", "en")) return null
        if (LayoutVersion.hashes[route.version] != route.sha256) return null
        val ar = locale == "ar"
        return when (route.version to route.variant) {
            "native-legacy" to "a" -> if (ar) R.drawable.cv_sample_native_legacy_a_ar else R.drawable.cv_sample_native_legacy_a_en
            "web-legacy" to "a" -> if (ar) R.drawable.cv_sample_web_legacy_a_ar else R.drawable.cv_sample_web_legacy_a_en
            "web-legacy" to "b" -> if (ar) R.drawable.cv_sample_web_legacy_b_ar else R.drawable.cv_sample_web_legacy_b_en
            "ats-v2" to "a" -> if (ar) R.drawable.cv_sample_ats_v2_a_ar else R.drawable.cv_sample_ats_v2_a_en
            "ats-v2" to "b" -> if (ar) R.drawable.cv_sample_ats_v2_b_ar else R.drawable.cv_sample_ats_v2_b_en
            "ats-v3" to "a" -> if (ar) R.drawable.cv_sample_ats_v3_a_ar else R.drawable.cv_sample_ats_v3_a_en
            "ats-v3" to "b" -> if (ar) R.drawable.cv_sample_ats_v3_b_ar else R.drawable.cv_sample_ats_v3_b_en
            else -> null
        }
    }
}
