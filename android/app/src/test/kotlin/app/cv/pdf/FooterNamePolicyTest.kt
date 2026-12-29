package app.cv.pdf

import cv.core.LayoutVersion
import java.io.File
import kotlin.test.*

class FooterNamePolicyTest {
    private val contracts = File(System.getProperty("contractsDir") ?: "../../../contracts")
    private val asset = File("src/main/assets/pdf/template.typ")
    @Test fun exactFrozenSourcesProduceOnlyOneFooterCellChange() {
        val before = "#grid(columns: (1fr, auto), column-gutter: 8pt, nm, [#f.page #dg(here, f.digitChars) #f.of #dg(total, f.digitChars)])"
        val after = "#grid(columns: (1fr, auto), column-gutter: 8pt, [], [#f.page #dg(here, f.digitChars) #f.of #dg(total, f.digitChars)])"
        for ((version, hash) in LayoutVersion.hashes) {
            val source = File(contracts,"layout-versions/$version.typ").readText()
            val out = FooterNamePolicy.prepare(source)
            assertEquals(hash,out.sourceSha256)
            assertNotEquals(hash,out.renderSha256)
            assertEquals(FontPack.sha256(out.content.toByteArray()),out.renderSha256)
            assertEquals(source,out.content.replace(after,before))
            assertTrue(out.content.contains(after))
            assertTrue(out.content.contains("if f != none and total > 1"))
            assertTrue(out.content.contains("data.header.name.map")) // normal header/title unchanged
            assertFailsWith<IllegalStateException> { FooterNamePolicy.prepare(source + "\n") }
        }
        assertEquals(FooterNamePolicy.prepare(File(contracts,"layout-versions/native-legacy.typ").readText()),FooterNamePolicy.prepare(asset.readText()))
    }
}
