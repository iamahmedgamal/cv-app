package cv.core

import kotlinx.serialization.Serializable
import kotlinx.serialization.json.JsonObject

/** Localized text. Keys are language codes plus "und". Never auto-filled by translation. */
typealias LText = Map<String, String>

/** Common read access used by the resolver so each section kind is handled generically. */
interface ProfileItem {
    val id: String
    fun lt(name: String): LText?
    fun date(name: String): String?
}

@Serializable data class Link(val id: String, val label: LText? = null, val url: String)
@Serializable data class Bullet(val id: String, val text: LText)

@Serializable data class Experience(
    override val id: String, val title: LText, val company: LText, val location: LText? = null,
    val start: String? = null, val end: String? = null, val bullets: List<Bullet> = emptyList(),
) : ProfileItem {
    override fun lt(name: String) = when (name) { "title" -> title; "company" -> company; "location" -> location; else -> null }
    override fun date(name: String) = when (name) { "start" -> start; "end" -> end; else -> null }
}

@Serializable data class Education(
    override val id: String, val degree: LText? = null, val field: LText? = null, val school: LText, val location: LText? = null,
    val start: String? = null, val end: String? = null, val grade: LText? = null, val details: LText? = null,
) : ProfileItem {
    override fun lt(name: String) = when (name) {
        "degree" -> degree; "field" -> field; "school" -> school; "location" -> location; "grade" -> grade; "details" -> details; else -> null
    }
    override fun date(name: String) = when (name) { "start" -> start; "end" -> end; else -> null }
}

@Serializable data class Skill(override val id: String, val name: LText, val level: String? = null, val group: LText? = null) : ProfileItem {
    override fun lt(name: String) = when (name) { "name" -> this.name; "group" -> this.group; else -> null }
    override fun date(name: String): String? = null
}

@Serializable data class Language(override val id: String, val name: LText, val level: String? = null, val cefr: String? = null) : ProfileItem {
    override fun lt(name: String) = if (name == "name") this.name else null
    override fun date(name: String): String? = null
}

@Serializable data class Certification(override val id: String, val name: LText, val issuer: LText? = null, val date: String? = null, val url: String? = null) : ProfileItem {
    override fun lt(name: String) = when (name) { "name" -> this.name; "issuer" -> issuer; else -> null }
    override fun date(name: String) = if (name == "date") date else null
}

@Serializable data class Project(
    override val id: String, val name: LText, val description: LText? = null, val url: String? = null,
    val start: String? = null, val end: String? = null,
) : ProfileItem {
    override fun lt(name: String) = when (name) { "name" -> this.name; "description" -> description; else -> null }
    override fun date(name: String): String? = null
}

@Serializable data class Course(override val id: String, val name: LText, val provider: LText? = null, val date: String? = null) : ProfileItem {
    override fun lt(name: String) = when (name) { "name" -> this.name; "provider" -> provider; else -> null }
    override fun date(name: String) = if (name == "date") date else null
}

@Serializable data class Award(override val id: String, val name: LText, val issuer: LText? = null, val date: String? = null, val details: LText? = null) : ProfileItem {
    override fun lt(name: String) = when (name) { "name" -> this.name; "issuer" -> issuer; "details" -> details; else -> null }
    override fun date(name: String) = if (name == "date") date else null
}

@Serializable data class Reference(override val id: String, val name: LText, val role: LText? = null, val contact: String? = null) : ProfileItem {
    override fun lt(name: String) = if (name == "name") this.name else null
    override fun date(name: String): String? = null
}

@Serializable data class CustomItem(override val id: String, val heading: LText? = null, val body: LText? = null) : ProfileItem {
    override fun lt(name: String) = when (name) { "heading" -> heading; "body" -> body; else -> null }
    override fun date(name: String): String? = null
}

@Serializable data class Personal(
    val fullName: LText, val headline: LText? = null, val email: String? = null, val phone: String? = null,
    val city: LText? = null, val country: LText? = null, val address: LText? = null, val links: List<Link> = emptyList(),
    val photo: String? = null, val birthDate: String? = null, val nationality: LText? = null,
    val maritalStatus: String? = null, val militaryStatus: String? = null, val drivingLicense: LText? = null,
)

@Serializable data class Profile(
    val personal: Personal, val summary: LText? = null,
    val experience: List<Experience> = emptyList(), val education: List<Education> = emptyList(),
    val skills: List<Skill> = emptyList(), val languages: List<Language> = emptyList(),
    val certifications: List<Certification> = emptyList(), val projects: List<Project> = emptyList(),
    val courses: List<Course> = emptyList(), val awards: List<Award> = emptyList(),
    val references: List<Reference> = emptyList(), val custom: Map<String, List<CustomItem>> = emptyMap(),
) {
    /** Items of a section kind (not custom). */
    fun items(kind: String): List<ProfileItem> = when (kind) {
        "experience" -> experience; "education" -> education; "skills" -> skills; "languages" -> languages
        "certifications" -> certifications; "projects" -> projects; "courses" -> courses; "awards" -> awards
        "references" -> references; else -> emptyList()
    }
}

@Serializable data class SectionView(
    val id: String, val kind: String, val visible: Boolean, val order: Int,
    val titleOverride: LText? = null, val itemIds: List<String>? = null,
)

@Serializable data class FieldView(val visible: Boolean? = null, val display: String? = null)

@Serializable data class CvView(
    val id: String, val name: String, val locale: String, val templateId: String,
    val preset: String? = null, val page: String? = null,
    /** Kept as a raw object: key order is part of the resolved output. */
    val style: JsonObject? = null,
    /**
     * The render-parameter snapshot (STYLE-SURFACE-SPEC 6a): every value this document rendered with, stored as literal
     * values so a template change can never move a saved CV. Absent on documents written before it existed; unknown keys
     * inside it are preserved on save. See [RenderSnapshot].
     */
    val render: JsonObject? = null,
    val sections: List<SectionView>,
    val fields: Map<String, FieldView> = emptyMap(),
    val overrides: Map<String, LText> = emptyMap(),
    val translationOf: String? = null, val jobId: String? = null,
    /**
     * When this CV last changed, in millis. The one timestamp cross-device sync stands on: a CV without it (written
     * before it existed) reads as 0 and loses to any dated copy. Absent from the JSON until the CV is saved.
     */
    val updatedAtMillis: Long? = null,
)

@Serializable data class CvDocument(val schemaVersion: Int, val profile: Profile, val cvs: List<CvView>)

// ---- resolved output (declaration order = key order of the reference output)
@Serializable data class Run(val text: String, val dir: String, val kind: String, val isolate: Boolean? = null)
@Serializable data class Line(val role: String, val runs: List<Run>, val group: List<Run>? = null) // v1.0.44: skill group label
@Serializable data class ResolvedItem(val id: String, val lines: List<Line>)
@Serializable data class ResolvedSection(val id: String, val kind: String, val title: Run, val items: List<ResolvedItem>)
@Serializable data class Contact(val runs: List<Run>)
@Serializable data class Header(val name: List<Run>, val contacts: List<Contact>, val photo: String?, val headline: List<Run>? = null)
@Serializable data class Warning(val code: String, val path: String)
@Serializable data class ResolvedCv(
    val schemaVersion: Int, val locale: String, val dir: String, val page: String, val templateId: String,
    val style: JsonObject, val header: Header, val sections: List<ResolvedSection>, val footer: Footer, val warnings: List<Warning>,
    /**
     * The document's render-parameter block, carried through unchanged under its one name, `render` (STYLE-SURFACE-SPEC 6a,
     * contracts 1.0.65). This model is the engine input, so the block reaches the renderer as the top-level `render` the
     * contract declares, and nowhere else: there is no second name for it in the resolved output or in the engine input.
     * Null on a document written before the block existed; the renderer then falls back to the template, as it always did.
     */
    val render: JsonObject? = null,
)
/** v1.0.43: words for "Page N of M", printed by the template only on CVs of 2 or more pages. */
@Serializable data class Footer(val page: String, val of: String, val digitChars: String)
