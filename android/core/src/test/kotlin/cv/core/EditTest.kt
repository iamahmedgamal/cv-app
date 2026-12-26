package cv.core

import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNotEquals
import kotlin.test.assertNull
import kotlin.test.assertTrue
import java.io.File

class EditTest {
    private val dir = File(System.getProperty("contractsDir") ?: "../../contracts")
    private val locales = Codec.parseLocales(File(dir, "locales.json").readText())
    private val catalogs = Catalogs(File(dir, "i18n").listFiles { f -> f.extension == "json" && !f.name.startsWith("ui") }!!.associate { it.nameWithoutExtension to Codec.parseCatalog(it.readText()) })

    @Test fun buildCvFromScratchAndResolve() {
        var d = Edit.emptyDocument("ar", "سيرتي")
        // ids are per-install now, so the test reads the one this document actually got
        val cid = d.cvs.first().id
        d = Edit.setPersonalText(d, "fullName", "ar", "سارة علي")
        d = Edit.setPersonalString(d, "email", "sara@example.com")
        val (d1, eid) = Edit.addItem(d, "experience")
        d = Edit.setItemText(d1, "experience", eid, "title", "ar", "محاسبة")
        d = Edit.setItemText(d, "experience", eid, "company", "ar", "Orange")
        d = Edit.setItemString(d, "experience", eid, "start", "2022-01")
        val (d2, bid) = Edit.addBullet(d, eid)
        d = Edit.setBulletText(d2, eid, bid, "ar", "زيادة 25% في المبيعات")
        val r = Resolver.resolve(d, cid, locales, catalogs)
        val lines = Resolver.expectedLines(r)
        assertEquals("سارة علي", lines[0])
        assertTrue("محاسبة" in lines && "01/2022 \u2013 الحالي".isNotEmpty())
        assertTrue(lines.any { it.contains("25%") })
        assertTrue(r.warnings.none { it.code == "missing_text" || it.code == "min_content" })
    }

    @Test fun personalLinksCanBeEditedWithoutChangingOtherFieldsOrVisibility() {
        var d = Edit.emptyDocument("en", "one")
        val first = d.cvs.single().id
        d = Edit.setPersonalString(d, "email", "qa@example.invalid")
        d = Edit.addPersonalLink(d, " https://example.invalid/original ")
        val link = d.profile.personal.links.last()
        assertEquals("https://example.invalid/original", link.url)
        val (two, second) = Edit.addCv(d, "two", "ar")
        d = Edit.setFieldVisible(two, second, "personal.links.${link.id}", false)
        d = Edit.setFieldVisible(d, second, "personal.email", false)
        // Preserve localized labels imported through the locked data model.
        d = d.copy(profile = d.profile.copy(personal = d.profile.personal.copy(links =
            d.profile.personal.links.map { if (it.id == link.id) it.copy(label = mapOf("ar" to "Portfolio", "en" to "Work")) else it })))
        val before = d
        assertEquals(before, Edit.setPersonalLink(before, link.id, " "))
        assertEquals(before, Edit.setPersonalLink(before, "absent", "https://example.invalid/"))
        assertEquals(before, Edit.addPersonalLink(before, " "))
        d = Edit.setPersonalLink(d, link.id, " https://example.invalid/edited ")
        assertEquals(before.cvs, d.cvs)
        assertEquals(before.profile.personal.email, d.profile.personal.email)
        assertEquals(link.id, d.profile.personal.links.last().id)
        assertEquals("https://example.invalid/edited", d.profile.personal.links.last().url)
        assertEquals(before.profile.personal.links.last().label, d.profile.personal.links.last().label)
        assertTrue(Resolver.expectedLines(Resolver.resolve(d, first, locales, catalogs)).any { it.contains("example.invalid/edited") })
        assertTrue(Resolver.expectedLines(Resolver.resolve(d, second, locales, catalogs)).none { it.contains("example.invalid/edited") })
        d = Edit.removePersonalLink(d, link.id)
        assertTrue(d.profile.personal.links.none { it.id == link.id })
        assertTrue(d.cvs.none { "personal.links.${link.id}" in it.fields })
        assertEquals(false, d.cvs.first { it.id == second }.fields["personal.email"]?.visible)
        assertEquals(d, Edit.removePersonalLink(d, link.id))
        d = Edit.addPersonalLink(d, "https://example.invalid/next")
        assertNotEquals(link.id, d.profile.personal.links.last().id)
    }

    @Test fun moveAndToggleSections() {
        var d = Edit.emptyDocument("en", "x")
        // ids are per-install now, so the test reads the one this document actually got
        val cid = d.cvs.first().id
        d = Edit.moveSection(d, cid, "skills", -1)
        val order = d.cvs[0].sections.sortedBy { it.order }.map { it.id }
        assertEquals(listOf("summary", "experience", "skills", "education", "languages"), order.take(5))
        d = Edit.moveSectionTo(d, cid, 0, 4)
        assertEquals("summary", d.cvs[0].sections.sortedBy { it.order }[4].id)
        d = Edit.setSectionVisible(d, cid, "skills", false)
        assertEquals(false, d.cvs[0].sections.first { it.id == "skills" }.visible)
    }

    @Test fun presetChangeResetsSensitiveChoices() {
        var d = Edit.emptyDocument("ar", "x")
        // ids are per-install now, so the test reads the one this document actually got
        val cid = d.cvs.first().id
        d = Edit.setFieldVisible(d, cid, "personal.photo", true)
        d = Edit.setFieldVisible(d, cid, "personal.email", false)
        d = Edit.setPreset(d, cid, "international")
        assertNull(d.cvs[0].fields["personal.photo"])
        assertEquals(false, d.cvs[0].fields["personal.email"]?.visible)
    }

    @Test fun removeItemCleansSelections() {
        var d = Edit.emptyDocument("en", "x")
        // ids are per-install now, so the test reads the one this document actually got
        val cid = d.cvs.first().id
        val (d1, id) = Edit.addItem(d, "skills"); d = d1
        d = Edit.setSectionItems(d, cid, "skills", listOf(id))
        d = Edit.removeItem(d, "skills", id)
        assertEquals(emptyList(), d.cvs[0].sections.first { it.id == "skills" }.itemIds)
    }

    @Test fun customSectionItems() {
        var d = Edit.emptyDocument("en", "x")
        // ids are per-install now, so the test reads the one this document actually got
        val cid = d.cvs.first().id
        val (d1, sid) = Edit.addCustomSection(d, cid, "Hobbies", "en"); d = d1
        val (d2, iid) = Edit.addItem(d, "custom/$sid"); d = d2
        d = Edit.setItemText(d, "custom/$sid", iid, "heading", "en", "Chess")
        val r = Resolver.resolve(d, cid, locales, catalogs)
        assertTrue(r.sections.any { it.id == sid && it.title.text == "Hobbies" })
    }

    @Test fun duplicateAndDeleteCv() {
        var d = Edit.emptyDocument("en", "a")
        // ids are per-install now, so the test reads the one this document actually got
        val cid = d.cvs.first().id
        d = Edit.duplicateCv(d, cid, "b").first
        assertEquals(2, d.cvs.size)
        d = Edit.deleteCv(d, cid)
        assertEquals(listOf("b"), d.cvs.map { it.name })
    }

    /**
     * Two installs each create a CV. Their ids must differ: an id derived from the position in each device's own list
     * made both of them cid, and sync keeps one CV per id, so one of the two CVs would be lost rather than a version.
     */
    @Test fun twoInstallsNameTheirCvsDifferently() {
        val first = Edit.emptyDocument("ar", "mine").cvs.single().id
        val second = Edit.emptyDocument("ar", "mine").cvs.single().id
        assertNotEquals(first, second, "every install named its first CV the same thing")
        assertTrue(first.startsWith("cv"), "an id should still read as a CV id: $first")

        // And a second CV on one device does not reuse the id of a CV that device already holds.
        val doc = Edit.emptyDocument("ar", "one")
        val (withTwo, secondId) = Edit.addCv(doc, "two", "ar")
        assertNotEquals(doc.cvs.single().id, secondId)
        assertEquals(2, withTwo.cvs.size)
        assertEquals(2, withTwo.cvs.map { it.id }.toSet().size)
    }
}
