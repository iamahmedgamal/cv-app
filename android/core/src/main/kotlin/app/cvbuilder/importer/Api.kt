package app.cvbuilder.importer

// Public entry points for the app (lane B). Mirrors src/index.ts. All functions are pure and
// synchronous: call them off the main thread (Dispatchers.Default). Nothing here touches the
// network, disk, or Android APIs; the only dependency is kxml2 (DOCX).

/** One extracted PDF line, as produced by the platform PDF layer. */
data class LineIn(val text: String, val wrap: Boolean, val page: Int = 0, val col: Int = 0)

/** What the platform PDF extractor returns. Lines must be logical (already layout-rebuilt). */
data class PdfExtractIn(val lines: List<LineIn>, val pages: Int, val columns: Int, val reversedRepaired: Boolean)

/** Platform hook: Android implements this with PdfBox-Android; the JVM probe shows how. */
fun interface PdfExtractor { fun extract(data: ByteArray): PdfExtractIn }

object CvImporter {
    /** Plain text CV, one line per entry. */
    fun importText(text: String, locale: String? = null): Any? =
        parseCvLines(text.split(Regex("\r?\n")), ParseOptions(source = "text", locale = locale))

    /** Word document (.docx bytes). Throws ImportError(bad_docx | empty_docx). */
    fun importDocx(data: ByteArray, locale: String? = null): Any? =
        parseCvLines(Docx.extract(data), ParseOptions(source = "docx", locale = locale))

    /** PDF bytes via the platform extractor. The extractor throws the ImportError codes
     *  scanned_pdf / no_text_layer / pdf_encrypted / pdf_corrupt as the TS pdf.ts does. */
    fun importPdf(data: ByteArray, extractor: PdfExtractor, locale: String? = null): Any? {
        val x = extractor.extract(data)
        val lines = x.lines.map { l -> val m = JObj(); m["text"] = l.text; m["wrap"] = l.wrap; m }
        val r = parseCvLines(lines, ParseOptions(source = "pdf", locale = locale)) as JObj
        val summary = (r["summary"] as? JObj) ?: JObj().also { r["summary"] = it }
        summary["pages"] = x.pages.toDouble()
        summary["columns"] = x.columns.toDouble()
        if (x.reversedRepaired) summary["arabicReversedRepaired"] = 1.0
        return r
    }

    /** LinkedIn "Get a copy of your data" ZIP: file name -> CSV text. */
    fun importLinkedInCsv(files: Map<String, String>): Any? = app.cvbuilder.importer.importLinkedInCsv(files)

    /** JSON Resume (already-parsed map or JSON text). */
    fun importJsonResume(doc: Any?, locale: String? = null): Any? = app.cvbuilder.importer.importJsonResume(doc, locale)

    /** App backup JSON text -> profile. Throws ImportError(bad_backup) on shape errors. */
    fun importBackup(docText: Any?): Any? = app.cvbuilder.importer.importBackup(docText)
}
