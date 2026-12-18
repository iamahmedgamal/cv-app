package cv.app

/**
 * The product name on Android, mirroring web/src/brand.js and app-name.json.
 *
 * Sira — سيرة: from «سيرة ذاتية» (curriculum vitae), the Arabic word for a
 * life story, pronounced SEE-rah. One script per surface, always: Arabic
 * surfaces print «سيرة», English surfaces print "Sira", never both side by
 * side. The launcher label follows the same rule through
 * res/values/strings.xml ("Sira") and res/values-ar/strings.xml («سيرة»).
 *
 * This is a proposed name. Trademark, domain, app-store and handle
 * availability have NOT been checked and are not claimed here; those checks
 * are owed before anything is published under it (see docs/BRAND.md).
 */
object Brand {
    const val NAME = "Sira"
    const val NAME_AR = "سيرة"
    const val PRONUNCIATION = "SEE-rah"

    /** The name for a UI language code: Arabic script only for Arabic. */
    fun nameFor(lang: String): String = if (lang == "ar") NAME_AR else NAME
}
