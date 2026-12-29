package cv.core

import kotlinx.serialization.Serializable
import kotlinx.serialization.json.JsonObject

/** Backup file: one JSON document, plain text, readable on any device. No account, no network. */
object Backup {
    const val FORMAT = "cv-backup"
    const val VERSION = 1

    @Serializable
    data class VersionEntry(val id: Long, val cvId: String, val savedAtMillis: Long, val cv: CvView, val reason: String? = null)

    @Serializable
    data class File(val format: String, val backupVersion: Int, val createdAtMillis: Long, val document: CvDocument, val versions: List<VersionEntry> = emptyList())

    class BackupException(message: String) : Exception(message)

    fun export(doc: CvDocument, versions: List<CvVersion>, nowMillis: Long): String {
        val f = File(FORMAT, VERSION, nowMillis, doc, versions.map { VersionEntry(it.id, it.cvId, it.savedAtMillis, it.cv) })
        return Codec.stringify(Codec.json.encodeToJsonElement(File.serializer(), f), 1)
    }

    /** Throws [BackupException] with a catalog-friendly code ("not_a_backup", "newer_version", "corrupt"). */
    fun import(text: String): Pair<CvDocument, List<CvVersion>> {
        val f = try { Codec.json.decodeFromString(File.serializer(), text) } catch (e: Exception) {
            throw BackupException(if (text.contains(FORMAT)) "corrupt" else "not_a_backup")
        }
        if (f.format != FORMAT) throw BackupException("not_a_backup")
        if (f.backupVersion > VERSION) throw BackupException("newer_version")
        if (f.document.schemaVersion != 1) throw BackupException("newer_version")
        val ids = f.document.cvs.map { it.id }
        if (ids.toSet().size != ids.size) throw BackupException("corrupt")
        return f.document to f.versions.map { CvVersion(it.id, it.cvId, it.savedAtMillis, it.cv) }
    }
}

/** Options for [PdfEngine.renderPdf]. fit: "none" renders the base level; "auto" tries fit levels 1..3 until pageCount <= target. */
data class PdfOptions(val fit: String = "none", val target: Int = 1)

/** Result of a render. fitLevel: 0 base; 1 spacing 1.0..0.6 and leading 0.58..0.5em; 2 side margins 15..12mm; 3 body 10.5..10pt (cumulative, never below floors, never cuts content). fitReached is false when target was not met. */
class PdfResult(val pdf: ByteArray, val pageCount: Int, val fitLevel: Int, val fitReached: Boolean, val naturalPages: Int = pageCount, val uncoveredChars: List<String> = emptyList(), val photoSizeMm: Double? = null, val photoDropped: Boolean = false, val photoDroppedReason: String? = null)

/** Frozen seam (architect, v1.0.9+): identical on web and Android. [render] is the low-level primitive. */
interface PdfEngine {
    fun render(resolved: ResolvedCv, template: String): ByteArray
    fun renderPdf(resolved: ResolvedCv, opts: PdfOptions = PdfOptions()): PdfResult
    /** Each language is fitted on its own. Keys are locale codes ("ar", "en"). */
    fun renderPair(pair: Map<String, ResolvedCv>, opts: PdfOptions = PdfOptions()): Map<String, PdfResult> =
        pair.mapValues { renderPdf(it.value, opts) }
}

/** Placeholder: tiny stub PDF with ASCII-only text, one page, level 0. Not a real renderer. */
class FakePdfEngine : PdfEngine {
    override fun render(resolved: ResolvedCv, template: String): ByteArray {
        val body = Resolver.expectedLines(resolved).joinToString("\n")
        val s = "%PDF-1.4\n% FAKE ENGINE (lane A not delivered) template=$template\n" +
            "1 0 obj<</Type/Catalog>>endobj\n% $body\ntrailer<</Root 1 0 R>>\n%%EOF\n"
        return s.toByteArray(Charsets.UTF_8)
    }
    override fun renderPdf(resolved: ResolvedCv, opts: PdfOptions) =
        PdfResult(render(resolved, "clean-1"), 1, 0, true)
}
