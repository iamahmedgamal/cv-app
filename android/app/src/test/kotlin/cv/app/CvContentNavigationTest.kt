package cv.app

import cv.core.Edit
import cv.core.SchemaInfo
import cv.core.SectionView
import org.junit.Assert.*
import org.junit.Test

class CvContentNavigationTest {
    @Test fun everySupportedSectionOpensExistingEditorInCvLanguage() {
        val d = Edit.emptyDocument("ar", "QA Arabic CV")
        val sections = SchemaInfo.sectionKinds.mapIndexed { i, kind -> SectionView("section-$i", kind, true, i) }
        val cv = d.cvs.single().copy(sections = sections)
        sections.forEach { section ->
            val key = if (section.kind == "custom") "custom/${section.id}" else section.kind
            assertEquals(Screen.ProfileList(key, "ar"), cvSectionDestination(cv, section))
        }
        assertNull(cvSectionDestination(cv, SectionView("foreign", "experience", true, 1)))
    }

    @Test fun unknownSectionHasNoInventedEditor() {
        val d = Edit.emptyDocument("en", "QA English CV")
        val section = SectionView("future", "unsupported", true, 0)
        val cv = d.cvs.single().copy(sections = listOf(section))
        assertNull(cvSectionDestination(cv, section))
        assertNull(cvFindingDestination(d, cv, "profile.unsupported"))
    }

    @Test fun personalAndSummaryMissingPathsOpenSharedEditorsNotVisibilityTab() {
        val d = Edit.emptyDocument("ar", "QA CV")
        val cv = d.cvs.single()
        for (p in listOf("profile.personal.fullName", "profile.personal.links", "personal.phone")) {
            assertEquals(Screen.ProfilePersonalFromCv("ar"), cvFindingDestination(d, cv, p))
        }
        assertEquals(Screen.ProfileList("summary", "ar"), cvFindingDestination(d, cv, "profile.summary"))
    }

    @Test fun exactExistingItemOpensItemAndDeletedIdFallsBackToSection() {
        val original = Edit.emptyDocument("en", "QA CV")
        val (d, itemId) = Edit.addItem(original, "experience")
        val cv = d.cvs.single()
        for (p in listOf("cvs[0].experience.$itemId.bullets.b3", "profile.experience.$itemId.title")) {
            assertEquals(Screen.ProfileItem("experience", itemId, "en"), cvFindingDestination(d, cv, p))
        }
        for (p in listOf("profile.experience.bullets", "cvs[0].experience.deleted.title", "profile.experience")) {
            assertEquals(Screen.ProfileList("experience", "en"), cvFindingDestination(d, cv, p))
        }
    }

    @Test fun itemPrefixAndUnknownCustomAreSafe() {
        val original = Edit.emptyDocument("ar", "QA CV")
        val (d, itemId) = Edit.addItem(original, "skills")
        val cv = d.cvs.single()
        assertEquals(Screen.ProfileItem("skills", itemId, "ar"), cvFindingDestination(d, cv, "skills.items.$itemId"))
        assertNull(cvFindingDestination(d, cv, "sections.skills"))
        assertNull(cvFindingDestination(d, cv, "custom.unknown"))
        assertNull(cvFindingDestination(d, cv, ""))
        assertEquals(original.cvs, d.cvs) // route selection never writes visibility, CV metadata or engine state
    }
}
