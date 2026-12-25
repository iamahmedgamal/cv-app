package cv.app

import android.content.Intent
import android.net.Uri
import com.google.zxing.BarcodeFormat
import com.google.zxing.common.BitMatrix
import com.google.zxing.qrcode.QRCodeWriter

object WebsiteLink {
    const val DEFAULT = "https://cv-studio-0i4.pages.dev/"
    /** Migrate only the retired bootstrap URL; preserve a user's explicitly configured address. */
    fun effective(stored: String?): String = if (stored.isNullOrBlank() || stored == "https://example.invalid/cv") DEFAULT else stored
    fun matrix(url: String): BitMatrix = QRCodeWriter().encode(url, BarcodeFormat.QR_CODE, 256, 256)
    fun share(url: String): Intent = Intent(Intent.ACTION_SEND).apply {
        type = "text/plain"
        putExtra(Intent.EXTRA_TEXT, url)
    }
    fun open(url: String): Intent {
        val uri=Uri.parse(url)
        require(uri.scheme in listOf("http","https")) { "Invalid website URL" }
        return Intent(Intent.ACTION_VIEW,uri)
    }
}
