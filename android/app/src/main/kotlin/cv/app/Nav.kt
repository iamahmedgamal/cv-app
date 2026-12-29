package cv.app

sealed class Screen {
    object Account : Screen()
    object Home : Screen()
    object Profile : Screen()
    data class ProfileList(val key: String, val initialLocale: String? = null) : Screen() // key: section kind or custom/<id>
    data class ProfileItem(val key: String, val id: String, val initialLocale: String? = null) : Screen()
    data class VoiceDraft(val kind: String, val initialLocale: String?, val targetCvId: String? = null, val sectionId: String? = null) : Screen()
    object ProfilePersonal : Screen()
    data class ProfilePersonalFromCv(val initialLocale: String) : Screen()
    data class CvEditor(val cvId: String, val tab: Int = 0) : Screen()
    data class Export(val cvId: String) : Screen()
    data class Ats(val cvId: String) : Screen()
    data class Versions(val cvId: String) : Screen()
    data class Snapshots(val cvId: String) : Screen()
    object Trash : Screen()
    object Settings : Screen()
    object AiPolicyLab : Screen()
    object Privacy : Screen()
    object About : Screen()
    object Backup : Screen()
    object CoverList : Screen()
    data class CoverEdit(val id: String) : Screen()
    object Website : Screen()
    object ImportCv : Screen()
    object FreeAiStudio : Screen()
}
