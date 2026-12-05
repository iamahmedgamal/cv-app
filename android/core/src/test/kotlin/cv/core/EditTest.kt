package cv.core

import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNull
import kotlin.test.assertTrue
import java.io.File

class EditTest {
    private val dir = File(System.getProperty("contractsDir") ?: "../../contracts")
    private val locales = Codec.parseLocales(File(dir, "locales.json").readText())
    private val catalogs = Catalogs(File(dir, "i18n").listFiles { f -> f.extension == "json" && !f.name.startsWith("ui") }!!.associate { it.nameWithoutExtension to Codec.parseCatalog(it.readText()) })

    @Test fun buildCvFromScratchAndResolve() {
        var d = Edit.emptyDocument("ar", "سيرتي")
        d = Edit.setPersonalText(d, "fullName", "ar", "سارة علي")
        d = Edit.setPersonalString(d, "email", "sara@example.com")
        val (d1, eid) = Edit.addItem(d, "experience")
        d = Edit.setItemText(d1, "experience", eid, "title", "ar", "محاسبة")
        d = Edit.setItemText(d, "experience", eid, "company", "ar", "Orange")
        d = Edit.setItemString(d, "experience", eid, "start", "2022-01")
        val (d2, bid) = Edit.addBullet(d, eid)
        d = Edit.setBulletText(d2, eid, bid, "ar", "زيادة 25% في المبيعات")
        val r = Resolver.resolve(d, "cv1", locales, catalogs)
        val lines = Resolver.expectedLines(r)
        assertEquals("سارة علي", lines[0])
        assertTrue("محاسبة" in lines && "01/2022 \u2013 الحالي".isNotEmpty())
        assertTrue(lines.any { it.contains("25%") })
        assertTrue(r.warnings.none { it.code == "missing_text" || it.code == "min_content" })
    }

    @Test fun moveAndToggleSections() {
        var d = Edit.emptyDocument("en", "x")
        d = Edit.moveSection(d, "cv1", "skills", -1)
        val order = d.cvs[0].sections.sortedBy { it.order }.map { it.id }
        assertEquals(listOf("summary", "experience", "skills", "education", "languages"), order.take(5))
        d = Edit.moveSectionTo(d, "cv1", 0, 4)
        assertEquals("summary", d.cvs[0].sections.sortedBy { it.order }[4].id)
        d = Edit.setSectionVisible(d, "cv1", "skills", false)
        assertEquals(false, d.cvs[0].sections.first { it.id == "skills" }.visible)
    }

    @Test fun presetChangeResetsSensitiveChoices() {
        var d = Edit.emptyDocument("ar", "x")
        d = Edit.setFieldVisible(d, "cv1", "personal.photo", true)
        d = Edit.setFieldVisible(d, "cv1", "personal.email", false)
        d = Edit.setPreset(d, "cv1", "international")
        assertNull(d.cvs[0].fields["personal.photo"])
        assertEquals(false, d.cvs[0].fields["personal.email"]?.visible)
    }

    @Test fun removeItemCleansSelections() {
        var d = Edit.emptyDocument("en", "x")
        val (d1, id) = Edit.addItem(d, "skills"); d = d1
        d = Edit.setSectionItems(d, "cv1", "skills", listOf(id))
        d = Edit.removeItem(d, "skills", id)
        assertEquals(emptyList(), d.cvs[0].sections.first { it.id == "skills" }.itemIds)
    }

    @Test fun customSectionItems() {
        var d = Edit.emptyDocument("en", "x")
        val (d1, sid) = Edit.addCustomSection(d, "cv1", "Hobbies", "en"); d = d1
        val (d2, iid) = Edit.addItem(d, "custom/$sid"); d = d2
        d = Edit.setItemText(d, "custom/$sid", iid, "heading", "en", "Chess")
        val r = Resolver.resolve(d, "cv1", locales, catalogs)
        assertTrue(r.sections.any { it.id == sid && it.title.text == "Hobbies" })
    }

    @Test fun duplicateAndDeleteCv() {
        var d = Edit.emptyDocument("en", "a")
        d = Edit.duplicateCv(d, "cv1", "b").first
        assertEquals(2, d.cvs.size)
        d = Edit.deleteCv(d, "cv1")
        assertEquals(listOf("b"), d.cvs.map { it.name })
    }
}
