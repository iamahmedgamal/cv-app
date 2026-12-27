package cv.app

import kotlin.test.*

class VoiceDraftRulesTest {
    @Test fun explicitReviewIsRequiredAndMissingFactsAreNotInvented(){
        val partial=mapOf("title" to "Engineer")
        assertEquals(setOf("company"),VoiceDraftRules.issues("experience","en",partial))
        assertNull(VoiceDraftRules.approved("experience","en",partial,true))
        val facts=partial+mapOf("company" to "Example", "start" to "", "end" to "", "bullets" to "")
        assertNull(VoiceDraftRules.approved("experience","en",facts,false))
        assertEquals(mapOf("title" to "Engineer","company" to "Example"),VoiceDraftRules.approved("experience","en",facts,true))
    }
    @Test fun exactDatesOnlyArabicDigitsAndPresentWithoutGuessing(){
        assertEquals("2024-03",VoiceDraftRules.normalizeMonth("٢٠٢٤-٠٣",false))
        assertEquals("present",VoiceDraftRules.normalizeMonth("حاليًا",true))
        assertNull(VoiceDraftRules.normalizeMonth("من سنة",false));assertNull(VoiceDraftRules.normalizeMonth("2024-13",false));assertNull(VoiceDraftRules.normalizeMonth("2024",false));assertNull(VoiceDraftRules.normalizeMonth("present",false))
        val base=mapOf("company" to "X","title" to "Y","start" to "2024-04","end" to "2024-03")
        assertTrue("end" in VoiceDraftRules.issues("experience","en",base))
    }
    @Test fun educationAndLanguageValidationAndExplicitBulletLines(){
        assertNull(VoiceDraftRules.approved("education","ar",mapOf("degree" to "بكالوريوس"),true))
        assertEquals(mapOf("school" to "جامعة نموذجية"),VoiceDraftRules.approved("education","ar",mapOf("school" to "جامعة نموذجية"),true))
        assertNull(VoiceDraftRules.approved("education","fr",mapOf("school" to "X"),true))
        assertEquals(listOf("A","B"),VoiceDraftRules.bullets(" A \n\n B "))
        assertTrue("bullets" in VoiceDraftRules.issues("experience","en",mapOf("company" to "X","title" to "Y","bullets" to (1..13).joinToString("\n"))))
        assertNull(VoiceDraftRules.approved("experience","en",mapOf("company" to "X","title" to "Y","unknown" to "invented"),true))
    }
}
