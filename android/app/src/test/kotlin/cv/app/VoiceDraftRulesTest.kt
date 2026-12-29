package cv.app

import kotlin.test.*
import cv.core.*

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

    @Test fun transcriptCannotOverwriteAnAlreadyFilledSingleField() {
        val original=mapOf("title" to "Original analyst", "company" to "Example")
        val rejected=VoiceDraftRules.transfer("experience","title",original,"Engineer")
        assertEquals(VoiceDraftRules.TransferState.ALREADY_FILLED,rejected.state)
        assertNull(rejected.value);assertEquals("Original analyst",original["title"])
        val added=VoiceDraftRules.transfer("experience","location",original," القاهرة ")
        assertEquals(VoiceDraftRules.TransferState.ASSIGN,added.state)
        assertEquals("القاهرة",added.value)
    }
    @Test fun multilineTranscriptAppendPreservesEarlierDraftAndRequiresValidCombinedLimits() {
        val original=mapOf("bullets" to "Prepared 3 reports")
        val appended=VoiceDraftRules.transfer("experience","bullets",original,"راجعت 12 طلب")
        assertEquals(VoiceDraftRules.TransferState.APPEND,appended.state)
        assertEquals("Prepared 3 reports\nراجعت 12 طلب",appended.value)
        assertEquals("Prepared 3 reports",original["bullets"])
        assertEquals("Existing\nNext",VoiceDraftRules.transfer("education","details",mapOf("details" to "Existing\n"),"Next").value)
        assertEquals(VoiceDraftRules.TransferState.TOO_LONG,VoiceDraftRules.transfer("education","details",mapOf("details" to "a".repeat(1999)),"bb").state)
        assertEquals(VoiceDraftRules.TransferState.TOO_MANY_BULLETS,VoiceDraftRules.transfer("experience","bullets",mapOf("bullets" to (1..12).joinToString("\n")),"extra").state)
    }
    @Test fun transcriptTransferRejectsUnknownFieldDatesAndInvalidLengthWithoutGuessing() {
        assertNull(VoiceDraftRules.transfer("experience","unknown",emptyMap(),"text").value)
        assertNull(VoiceDraftRules.transfer("experience","title",emptyMap()," ").value)
        assertEquals(VoiceDraftRules.TransferState.INVALID_DATE,VoiceDraftRules.transfer("experience","start",emptyMap(),"من زمان").state)
        assertEquals(VoiceDraftRules.TransferState.INVALID_DATE,VoiceDraftRules.transfer("experience","start",emptyMap(),"present").state)
        assertEquals("٢٠٢٤-٠٣",VoiceDraftRules.transfer("experience","start",emptyMap(),"٢٠٢٤-٠٣").value)
        assertEquals("حاليًا",VoiceDraftRules.transfer("experience","end",emptyMap(),"حاليًا").value)
        assertNull(VoiceDraftRules.transfer("experience","company",emptyMap(),"x".repeat(201)).value)
    }

    private fun doc():CvDocument {
        val e=Experience("existing",mapOf("en" to "Original analyst"),mapOf("en" to "Example Studio"),bullets=listOf(Bullet("b1",mapOf("en" to "Original achievement"))))
        fun cv(id:String,sel:List<String>?=null,visible:Boolean=true)=CvView(id,id,"en","clean-1",sections=listOf(SectionView("exp","experience",visible,0,itemIds=sel)))
        return CvDocument(1,Profile(Personal(mapOf("en" to "Nour Example")),experience=listOf(e)),listOf(cv("chosen"),cv("other"),cv("explicit",emptyList()),cv("hidden",visible=false)))
    }
    @Test fun selectedCvOnlyAndExistingFactsPreserved(){
        val original=doc()
        val facts=mapOf("title" to "Engineer","company" to "Example Lab","bullets" to "Wrote reports\nImproved checks")
        val next=assertNotNull(VoiceDraftRules.addReviewed(original,"experience","en",facts,true,"chosen","exp"))
        assertEquals(original.profile.experience.single(),next.profile.experience.first())
        assertEquals(1,original.profile.experience.size)
        val added=next.profile.experience.last()
        assertEquals(mapOf("en" to "Engineer"),added.title)
        assertEquals(listOf("Wrote reports","Improved checks"),added.bullets.map{it.text["en"]})
        assertNull(added.start);assertNull(added.end)
        assertEquals(listOf("existing",added.id),next.cvs[0].sections.single().itemIds)
        assertEquals(listOf("existing"),next.cvs[1].sections.single().itemIds)
        assertEquals(emptyList(),next.cvs[2].sections.single().itemIds)
        assertEquals(listOf("existing"),next.cvs[3].sections.single().itemIds)
        assertFalse(next.cvs[3].sections.single().visible)
        assertTrue(original.cvs[0].sections.single().itemIds==null)
    }
    @Test fun profileOnlyNeverAutomaticallyAddsExistingCvAndInvalidTargetAbstains(){
        val original=doc();val facts=mapOf("title" to "Engineer","company" to "Example")
        val next=assertNotNull(VoiceDraftRules.addReviewed(original,"experience","en",facts,true,null,null))
        assertTrue(next.cvs.all{c->c.sections.single().itemIds?.contains(next.profile.experience.last().id)==false})
        assertNull(VoiceDraftRules.addReviewed(original,"experience","en",facts,false,"chosen","exp"))
        assertNull(VoiceDraftRules.addReviewed(original,"experience","en",facts,true,"chosen","other"))
        assertNull(VoiceDraftRules.addReviewed(original,"experience","ar",facts,true,"chosen","exp"))
        assertNull(VoiceDraftRules.addReviewed(original,"experience","en",facts,true,null,"exp"))
    }
}
