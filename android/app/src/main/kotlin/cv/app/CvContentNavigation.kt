package cv.app

import cv.core.CvDocument
import cv.core.CvView
import cv.core.SchemaInfo
import cv.core.SectionView

/** Routes from one CV to its existing shared profile editor. No document, visibility or version is changed. */
internal fun cvSectionDestination(cv: CvView, section: SectionView): Screen.ProfileList? = when {
    section !in cv.sections -> null
    section.kind == "summary" -> Screen.ProfileList("summary", cv.locale)
    section.kind == "custom" && section.id.isNotBlank() -> Screen.ProfileList("custom/${section.id}", cv.locale)
    section.kind in SchemaInfo.itemFields && section.kind != "custom" -> Screen.ProfileList(section.kind, cv.locale)
    else -> null
}

/** The Check panel reports paths, not routes. Match only supported, existing objects, never invent a missing item. */
internal fun cvFindingDestination(doc: CvDocument, cv: CvView, path: String): Screen? {
    val parts = path.substringAfterLast("].", path).removePrefix("profile.").split('.')
    val kind = parts.firstOrNull() ?: return null
    if (kind == "personal") return Screen.ProfilePersonalFromCv(cv.locale)
    if (kind == "summary") return Screen.ProfileList("summary", cv.locale)
    val section = cv.sections.firstOrNull { it.kind == kind } ?: return null
    if (kind == "custom") return null // a generic custom finding has no reliable section identity
    val list = cvSectionDestination(cv, section) ?: return null
    val maybeId = if (parts.getOrNull(1) == "items") parts.getOrNull(2) else parts.getOrNull(1)
    return if (maybeId != null && doc.profile.items(kind).any { it.id == maybeId }) {
        Screen.ProfileItem(list.key, maybeId, cv.locale)
    } else list
}
