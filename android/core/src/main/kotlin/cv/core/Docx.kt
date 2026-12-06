package cv.core

import java.io.ByteArrayOutputStream
import java.util.zip.ZipEntry
import java.util.zip.ZipOutputStream
import kotlin.math.roundToInt
import kotlinx.serialization.json.doubleOrNull
import kotlinx.serialization.json.jsonPrimitive

/**
 * A CV as a .docx: one linear column of real paragraphs, no look, no page.
 *
 * This is the export an applicant tracking system can read, because the file carries the text as text instead of
 * drawing it on a page: a PDF's text layer can lose an Arabic word (the lam-alef ligature reaches it as separate runs,
 * see delivery/ARABIC-PDF-FINDING.md), and nothing downstream can put it back. A .docx has no such layer.
 *
 * The content is [CvOutline], so the words are the page's words in the page's order, including the tag join. The
 * package is a few small XML parts written by hand and zipped with `java.util.zip`, the same library the importer uses
 * to read one back, so there is no dependency and nothing to download on a phone.
 *
 * The package is the OOXML minimum Word accepts: `[Content_Types].xml`, `_rels/.rels` and `word/document.xml`, with
 * formatting carried on each run rather than through a style part, so there is no `pStyle` that could point at a style
 * that does not exist. Zip entry times are fixed, so the same CV produces the same bytes.
 *
 * The photo, when the CV has one, is an image part the body points at: a picture, never text, so no screening system
 * reads a face as a word. It is cropped square by percentage rather than squashed, the same crop the page makes.
 */
object Docx {
    private val ARABIC = Regex("[\u0600-\u06FF\u0750-\u077F\uFB50-\uFDFF\uFE70-\uFEFF]")

    // Unicode bidi isolates: the same guarantee the page's renderer gives a Latin term or a number in a line of another
    // direction, so a neutral at the end of it (the percent sign of 25%) cannot be moved to the other end.
    private const val LRI = "\u2066"
    private const val RLI = "\u2067"
    private const val PDI = "\u2069"

    /** Half-points, so a reader gets a hierarchy without a style part to resolve. */
    private fun size(k: CvOutline.Kind): Int = when (k) {
        CvOutline.Kind.NAME -> 36
        CvOutline.Kind.SECTION -> 26
        CvOutline.Kind.HEADLINE, CvOutline.Kind.TITLE -> 22
        CvOutline.Kind.SUBTITLE -> 20
        CvOutline.Kind.CONTACT, CvOutline.Kind.DATE, CvOutline.Kind.META -> 18
        else -> 20
    }

    /**
     * The page's own emphasis, carried by weight. These are the four places the page sets a line bold: the name, a
     * section heading, an entry's title, and a skill group's label. Nothing inside a line is emphasised, because the
     * document model has no per-run bold to export; the rest of the page's emphasis is colour and size, and this export
     * keeps the size and leaves the colour out, because a screening system reads neither and a CV that arrives flat is
     * the one thing that cannot look wrong.
     */
    private fun bold(k: CvOutline.Kind) =
        k == CvOutline.Kind.NAME || k == CvOutline.Kind.SECTION || k == CvOutline.Kind.TITLE ||
            k == CvOutline.Kind.GROUPLABEL

    fun write(r: ResolvedCv, photo: ByteArray? = null): ByteArray {
        val rtlDoc = r.dir == "rtl"
        val img = photo?.let { Image.of(it) }
        val body = StringBuilder()
        // The photo sits in its own paragraph at the top, which is the start edge in either direction: an Arabic CV gets
        // it on the right and an English one on the left with no alignment rule to get wrong.
        if (img != null) body.append(picture(img, sizeMm(r), rtlDoc))
        for (l in CvOutline.of(r)) {
            if (l.text.isEmpty()) continue
            body.append(paragraph(l, rtlDoc))
        }
        val document = """<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>$body<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1134" w:header="708" w:footer="708" w:gutter="0"/></w:sectPr></w:body></w:document>"""
        // The content-type of a picture part is declared once per extension, so a package without one declares nothing
        // it does not use.
        val types = """<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>""" +
            (img?.let { """<Default Extension="${it.ext}" ContentType="${it.mime}"/>""" } ?: "") +
            """<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>"""
        val parts = mutableListOf(
            "[Content_Types].xml" to types,
            "_rels/.rels" to """<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>""",
        )
        // A picture the body points at is a part of its own, reached through the document's relationship part.
        if (img != null) parts.add("word/_rels/document.xml.rels" to """<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/image1.${img.ext}"/></Relationships>""")
        parts.add("word/document.xml" to document)
        val out = ByteArrayOutputStream()
        ZipOutputStream(out).use { z ->
            for ((name, text) in parts) put(z, name, text.toByteArray(Charsets.UTF_8))
            if (img != null) put(z, "word/media/image1.${img.ext}", img.bytes)
        }
        return out.toByteArray()
    }

    private fun put(z: ZipOutputStream, name: String, bytes: ByteArray) {
        val e = ZipEntry(name)
        e.time = 315532800000L // 1980-01-01: a fixed stamp, so the same CV writes the same bytes
        z.putNextEntry(e); z.write(bytes); z.closeEntry()
    }

    /**
     * The page's photo box in millimetres: the document's own `photoSizeMm` when it sets one, else the engine's 24 mm
     * default, held between 14 and 40 so a stray number cannot make a page-sized face or a dot.
     */
    private fun sizeMm(r: ResolvedCv): Double =
        (r.style["photoSizeMm"]?.jsonPrimitive?.doubleOrNull ?: 24.0).coerceIn(14.0, 40.0)

    /** A picture the package can carry: its bytes, the extension and type Word expects, and its pixel size. */
    private class Image(val bytes: ByteArray, val ext: String, val mime: String, val w: Int, val h: Int) {
        companion object {
            /** Null for anything that is not a PNG or a JPEG, so a stray file never becomes a broken picture part. */
            fun of(b: ByteArray): Image? {
                if (b.size < 24) return null
                if (b[0] == 0x89.toByte() && b[1] == 0x50.toByte() && b[2] == 0x4E.toByte() && b[3] == 0x47.toByte()) {
                    val w = be32(b, 16)
                    val h = be32(b, 20)
                    return if (w > 0 && h > 0) Image(b, "png", "image/png", w, h) else null
                }
                // JPEG: walk the markers to the first start-of-frame, which is where the size is.
                if (b[0] == 0xFF.toByte() && b[1] == 0xD8.toByte()) {
                    var i = 2
                    while (i + 9 < b.size) {
                        if (b[i] != 0xFF.toByte()) { i++; continue }
                        val m = b[i + 1].toInt() and 0xFF
                        if (m == 0xD8 || m == 0x01 || m in 0xD0..0xD7) { i += 2; continue }
                        val len = ((b[i + 2].toInt() and 0xFF) shl 8) or (b[i + 3].toInt() and 0xFF)
                        if (len < 2) return null
                        if (m in 0xC0..0xCF && m != 0xC4 && m != 0xC8 && m != 0xCC) {
                            val h = ((b[i + 5].toInt() and 0xFF) shl 8) or (b[i + 6].toInt() and 0xFF)
                            val w = ((b[i + 7].toInt() and 0xFF) shl 8) or (b[i + 8].toInt() and 0xFF)
                            return if (w > 0 && h > 0) Image(b, "jpg", "image/jpeg", w, h) else null
                        }
                        i += 2 + len
                    }
                }
                return null
            }

            private fun be32(b: ByteArray, o: Int): Int =
                ((b[o].toInt() and 0xFF) shl 24) or ((b[o + 1].toInt() and 0xFF) shl 16) or
                    ((b[o + 2].toInt() and 0xFF) shl 8) or (b[o + 3].toInt() and 0xFF)
        }
    }

    /**
     * The photo paragraph: `w:drawing`, so the picture stays a picture. The square box is [mm] in EMU (1 mm = 36000),
     * and `a:srcRect` keeps the middle of the long side, which is the crop the page makes rather than a squash.
     */
    private fun picture(img: Image, mm: Double, rtlDoc: Boolean): String {
        val emu = (mm * 36000).roundToInt()
        val lr = if (img.w > img.h) (100000.0 * (img.w - img.h) / 2 / img.w).roundToInt() else 0
        val tb = if (img.h > img.w) (100000.0 * (img.h - img.w) / 2 / img.h).roundToInt() else 0
        val p = StringBuilder("<w:p><w:pPr>")
        if (rtlDoc) p.append("<w:bidi/>")
        p.append("<w:spacing w:after=\"80\"/></w:pPr><w:r><w:drawing")
        p.append(" xmlns:wp=\"http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing\"")
        p.append(" xmlns:a=\"http://schemas.openxmlformats.org/drawingml/2006/main\"")
        p.append(" xmlns:pic=\"http://schemas.openxmlformats.org/drawingml/2006/picture\"")
        p.append(" xmlns:r=\"http://schemas.openxmlformats.org/officeDocument/2006/relationships\">")
        p.append("<wp:inline distT=\"0\" distB=\"0\" distL=\"0\" distR=\"0\">")
        p.append("<wp:extent cx=\"").append(emu).append("\" cy=\"").append(emu).append("\"/><wp:docPr id=\"1\" name=\"photo\"/>")
        p.append("<a:graphic><a:graphicData uri=\"http://schemas.openxmlformats.org/drawingml/2006/picture\"><pic:pic>")
        p.append("<pic:nvPicPr><pic:cNvPr id=\"1\" name=\"image1.").append(img.ext).append("\"/><pic:cNvPicPr/></pic:nvPicPr>")
        p.append("<pic:blipFill><a:blip r:embed=\"rId2\"/><a:srcRect l=\"").append(lr).append("\" t=\"").append(tb)
        p.append("\" r=\"").append(lr).append("\" b=\"").append(tb)
        p.append("\"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill>")
        p.append("<pic:spPr><a:xfrm><a:off x=\"0\" y=\"0\"/><a:ext cx=\"").append(emu).append("\" cy=\"").append(emu)
        p.append("\"/></a:xfrm><a:prstGeom prst=\"rect\"><a:avLst/></a:prstGeom></pic:spPr>")
        p.append("</pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p>")
        return p.toString()
    }

    private fun paragraph(l: CvOutline.Line, rtlDoc: Boolean): String {
        val rtl = rtlDoc || ARABIC.containsMatchIn(l.text)
        val bullet = l.kind == CvOutline.Kind.BULLET
        val p = StringBuilder("<w:p><w:pPr>")
        if (rtl) p.append("<w:bidi/>")
        if (l.kind == CvOutline.Kind.SECTION) p.append("<w:spacing w:before=\"200\" w:after=\"40\"/>") else p.append("<w:spacing w:after=\"40\"/>")
        if (bullet) p.append("<w:ind w:start=\"284\" w:hanging=\"284\"/>")
        // No `w:jc` on a bidi paragraph: in one, `right` means the end edge, which is the left, and it pushes the whole
        // page to the wrong side. The default start alignment already puts RTL text on the right, measured in LibreOffice
        // at x 458-533 of a 595pt page against 56 when `w:jc w:val="right"` was set.
        p.append("</w:pPr>")
        if (bullet) p.append(run("• ", if (rtl) "rtl" else "ltr", l.kind, false))
        // One run per model run, so the paragraph keeps the page's bidi instead of flattening a mixed line into one
        // string: a Latin term or a number stays a left-to-right island inside the Arabic line it sits in.
        val paraDir = if (rtl) "rtl" else "ltr"
        val runs = if (l.runs.isEmpty()) listOf(Run(l.text, paraDir, "text")) else l.runs
        // An isolate is only needed where a run's direction differs from the line's: a left-to-right number inside an
        // Arabic line. An English document, or an Arabic date in an Arabic line, gets none, so its text carries no
        // invisible character a screening system would have to strip.
        for (r in runs) p.append(run(r.text, r.dir, l.kind, r.isolate == true && r.dir != paraDir))
        p.append("</w:p>")
        return p.toString()
    }

    /**
     * One run of a paragraph.
     *
     * The run carries its own direction instead of inheriting the paragraph's: an English term or a number inside an
     * Arabic line is a left-to-right run, and marking it right-to-left is what lets bidi move the percent sign of `25%`
     * to the front of the number. A run the model isolates keeps its isolate here too, which is the guarantee the page
     * already has: measured in LibreOffice, the same paragraph prints `%25` without it and `25%` with it.
     */
    private fun run(text: String, dir: String, kind: CvOutline.Kind, isolate: Boolean): String {
        val rtl = dir == "rtl"
        val b = StringBuilder("<w:r><w:rPr>")
        if (bold(kind)) b.append("<w:b/>")
        val sz = size(kind)
        b.append("<w:sz w:val=\"").append(sz).append("\"/><w:szCs w:val=\"").append(sz).append("\"/>")
        b.append(if (rtl) "<w:rtl/>" else "<w:rtl w:val=\"0\"/>")
        b.append("</w:rPr><w:t xml:space=\"preserve\">")
        if (isolate) b.append(if (rtl) RLI else LRI).append(esc(text)).append(PDI) else b.append(esc(text))
        b.append("</w:t></w:r>")
        return b.toString()
    }

    /** XML 1.0: `&`, `<` and `>` are escaped, and the control characters XML cannot carry are dropped. */
    private fun esc(s: String): String {
        val b = StringBuilder(s.length + 8)
        for (ch in s) when {
            ch == '&' -> b.append("&amp;")
            ch == '<' -> b.append("&lt;")
            ch == '>' -> b.append("&gt;")
            ch.code < 0x20 && ch != '\t' && ch != '\n' && ch != '\r' -> Unit
            else -> b.append(ch)
        }
        return b.toString()
    }
}
