package app.cvbuilder.importer

import org.kxml2.io.KXmlParser
import org.xmlpull.v1.XmlPullParser
import java.io.ByteArrayInputStream
import java.util.zip.ZipInputStream

// DOCX -> logical lines, replacing mammoth: ZipInputStream + XmlPullParser over word/document.xml.
// Paragraphs and list items become one line each (list items get a "• " prefix, as the TS HTML path
// maps <li>), table cells one line per paragraph, w:tab -> tab char, w:br -> line break.
object Docx {
    fun extract(data: ByteArray): List<String> {
        val xml = readDocumentXml(data)
            ?: throw ImportError("bad_docx", "This file could not be read as a Word (.docx) document.")
        val lines = try { parseLines(xml) } catch (e: ImportError) { throw e }
            catch (e: Exception) { throw ImportError("bad_docx", "This file could not be read as a Word (.docx) document.") }
        if (lines.joinToString("").trim().isEmpty())
            throw ImportError("empty_docx", "No readable text was found in this Word document.")
        return lines
    }

    private fun readDocumentXml(data: ByteArray): ByteArray? {
        try {
            ZipInputStream(ByteArrayInputStream(data)).use { z ->
                var e = z.nextEntry
                while (e != null) {
                    if (e.name == "word/document.xml") return z.readBytes()
                    e = z.nextEntry
                }
            }
        } catch (e: Exception) { return null }
        return null
    }

    private fun parseLines(xml: ByteArray): List<String> {
        val p = KXmlParser()
        p.setFeature(XmlPullParser.FEATURE_PROCESS_NAMESPACES, true)
        p.setInput(ByteArrayInputStream(xml).reader(Charsets.UTF_8))
        val W = "http://schemas.openxmlformats.org/wordprocessingml/2006/main"
        val lines = mutableListOf<String>()
        val buf = StringBuilder()
        var inP = false; var bullet = false; var skip = 0 // skip depth for instrText/delText subtrees
        var ev = p.eventType
        while (ev != XmlPullParser.END_DOCUMENT) {
            when (ev) {
                XmlPullParser.START_TAG -> {
                    val ns = p.namespace; val n = p.name
                    if (skip > 0) { skip++ }
                    else if (ns == W && (n == "instrText" || n == "delText")) skip = 1
                    else if (ns == W && n == "p") { inP = true; bullet = false; buf.setLength(0) }
                    else if (inP && ns == W && n == "numPr") bullet = true
                    else if (inP && ns == W && n == "tab") buf.append('\t')
                    else if (inP && ns == W && (n == "br" || n == "cr")) buf.append('\n')
                }
                XmlPullParser.TEXT -> if (inP && skip == 0) buf.append(p.text)
                XmlPullParser.END_TAG -> {
                    val ns = p.namespace; val n = p.name
                    if (skip > 0) skip--
                    else if (ns == W && n == "p" && inP) {
                        var t = buf.toString()
                        if (bullet) t = "• " + t
                        lines.add(t)
                        inP = false
                    }
                }
            }
            ev = p.next()
        }
        // TS trims every line and drops empties; internal newlines from w:br split into their own lines
        val ws = jsRe("^\\s+|\\s+$", "g")
        return lines.flatMap { it.split('\n') }.map { jsReplaceAll(it, ws, "") }.filter { it.isNotEmpty() }
    }
}
