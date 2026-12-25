package cv.core

import java.io.ByteArrayInputStream
import java.io.File
import java.util.zip.ZipInputStream
import kotlin.test.*

class ExportPrivacyTest {
    private val dir = File(System.getProperty("contractsDir")!!)
    private val locales = Codec.parseLocales(File(dir,"locales.json").readText())
    private val catalogs = Catalogs(File(dir,"i18n").listFiles { f -> f.extension=="json" && !f.name.startsWith("ui") }!!
        .associate { it.nameWithoutExtension to Codec.parseCatalog(it.readText()) })

    @Test fun allSelectedCvExportsExcludeMarkedPrivateFields() {
        val base = Edit.emptyDocument("en","Fictional CV")
        val id = base.cvs.single().id
        val profile = Profile(
            personal = Personal(fullName=mapOf("en" to "Fictional Candidate"),headline=mapOf("en" to "Analyst"),
                email="PRIVATE_EMAIL_SENTINEL@example.com",phone="+999123456789",
                address=mapOf("en" to "PRIVATE_ADDRESS_SENTINEL"),city=mapOf("en" to "Safe City"),
                links=listOf(Link("private",url="https://example.invalid/PRIVATE_LINK_SENTINEL"))),
            summary=mapOf("en" to "Visible summary"),
            experience=listOf(Experience("e1",mapOf("en" to "Analyst"),mapOf("en" to "Visible Company"),start="2098-01",end="2099-01",
                bullets=listOf(Bullet("b1",mapOf("en" to "PRIVATE_BULLET_SENTINEL")),Bullet("b2",mapOf("en" to "Visible work"))))),
            skills=listOf(Skill("s1",mapOf("en" to "Excel"),group=mapOf("en" to "PRIVATE_GROUP_SENTINEL"))),
            references=listOf(Reference("r1",mapOf("en" to "PRIVATE_ABSENT_SECTION_SENTINEL"))),
        )
        val flags=listOf("personal.email","personal.phone","personal.address","personal.links.private","experience.e1.bullets.b1",
            "experience.e1.start","experience.e1.end","skills.s1.group")
        val cv=base.cvs.single().copy(sections=listOf("summary","experience","skills").mapIndexed { i,k -> SectionView(k,k,true,i) },
            fields=flags.associateWith { FieldView(visible=false) })
        val doc=base.copy(profile=profile,cvs=listOf(cv))
        val resolved=Resolver.resolve(doc,id,locales,catalogs)
        val logical=Codec.stringify(Codec.resolvedToElement(resolved),1)
        val docx=ZipInputStream(ByteArrayInputStream(Docx.write(resolved,null))).use { zip ->
            var result=""
            while(true){val entry=zip.nextEntry?:break;if(entry.name=="word/document.xml")result=zip.readBytes().toString(Charsets.UTF_8)}
            result
        }
        val exports=listOf(logical,AtsView.text(resolved),MarkdownExport.fromResolved(resolved),docx,JsonResumeExport.export(doc,id,"en"))
        for (content in exports) {
            assertTrue(content.contains("Fictional Candidate"),content)
            assertTrue(content.contains("Visible work"),content)
            for (sentinel in listOf("PRIVATE_","123456789","2098","2099")) assertFalse(content.contains(sentinel),content)
        }
        assertTrue(docx.contains("w:document"))
        // Address entered in the shared profile is not a public-CV default, even if no explicit visibility exists.
        val withoutAddressChoice=doc.copy(cvs=listOf(cv.copy(fields=cv.fields-"personal.address")))
        assertFalse(JsonResumeExport.export(withoutAddressChoice,id,"en").contains("PRIVATE_ADDRESS_SENTINEL"))
        val explicitAddress=doc.copy(cvs=listOf(cv.copy(fields=cv.fields+("personal.address" to FieldView(true)))))
        assertTrue(JsonResumeExport.export(explicitAddress,id,"en").contains("PRIVATE_ADDRESS_SENTINEL"))
    }
}
