package cv.app

import cv.core.PdfResult

/** UI preflight only; it never chooses or changes a layout. */
internal object PdfExportPreflight {
    fun canLaunch(hasSections: Boolean, engineAvailable: Boolean, versionedExport: Boolean,
                  selectedLayout: Boolean, measured: Boolean, busy: Boolean): Boolean =
        hasSections && engineAvailable && !busy && (!versionedExport || (selectedLayout && measured))
}

internal data class PdfExportStamp(val cvId: String, val epoch: Long, val revision: Long, val fit: Boolean)

/** A one-shot, in-memory rendered file. No PDF renderer is called after the system creates a document URI. */
internal class PreparedPdfSlot {
    private var pending: Pair<PdfExportStamp, PdfResult>? = null
    fun stage(expected: PdfExportStamp, current: PdfExportStamp, rendered: PdfResult): Boolean {
        pending = null
        val b = rendered.pdf
        if (expected != current || rendered.pageCount <= 0 || b.size < 5 ||
            !b.copyOfRange(0, 5).contentEquals("%PDF-".toByteArray(Charsets.US_ASCII))) return false
        pending = expected to rendered
        return true
    }
    fun hasPending(current: PdfExportStamp): Boolean {
        if (pending?.first != current) pending = null
        return pending != null
    }
    fun take(current: PdfExportStamp): PdfResult? {
        val old = pending; pending = null
        return old?.takeIf { it.first == current }?.second
    }
    fun clear() { pending = null }
}
