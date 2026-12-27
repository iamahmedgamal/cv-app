package app.cv.pdf

import java.security.MessageDigest

/** Footer-only presentation policy over the four independently frozen source layouts.
 * Stored layout/snapshot hashes remain authoritative. The rendered bytes get their own
 * distinct verified template hash, including the PDF Keywords tag: never stamp a frozen
 * source hash on changed content. A source/derivative drift fails closed. */
internal object FooterNamePolicy {
    private const val BEFORE = "#grid(columns: (1fr, auto), column-gutter: 8pt, nm, [#f.page #dg(here, f.digitChars) #f.of #dg(total, f.digitChars)])"
    private const val AFTER = "#grid(columns: (1fr, auto), column-gutter: 8pt, [], [#f.page #dg(here, f.digitChars) #f.of #dg(total, f.digitChars)])"
    private val pins = mapOf(
        "b6ae604db388392ae4aad469f8b329d24d69fd47111158310d9b3213115ec3bf" to "2fa767364d9d9db463fd60c0e78bc7d10f9036963d224ba61f6fbe468a0837f2",
        "d09dba13702bb322fd0ee5460d183d8b977d408ca94d75b79ae42a496f8e989d" to "c701dcb6b0af2e873a106220db2c15894a00eb8371a6ea5b3c00e3bff878df56",
        "d3421c1264433fc07cb0398acd00b8a06e7e7dfdb54a346b64bd80c8ab8f114b" to "bca6b2dfaf644b4919de0fdd0ac2be571e6fa9f1b20a6adbb06fd4f14b2e718a",
        "d22b68353c23af9b7783f5c6b3bd914bbabf19d53c2466440094d1281a83c790" to "56697878606f6e897c3af3a122e23b3f3b9f6a168379a229f96bcefc4e56cf27",
    )
    internal data class RenderTemplate(val content: String, val sourceSha256: String, val renderSha256: String) {
        val prefix: String get() = renderSha256.take(12)
    }
    private fun sha256(s: String): String = MessageDigest.getInstance("SHA-256")
        .digest(s.toByteArray(Charsets.UTF_8)).joinToString("") { "%02x".format(it) }
    fun prepare(source: String): RenderTemplate {
        val original = sha256(source)
        val expected = checkNotNull(pins[original]) { "Unknown frozen layout template for footer presentation" }
        val start = source.indexOf(BEFORE)
        check(start >= 0 && source.indexOf(BEFORE, start + BEFORE.length) == -1) { "Footer name cell not unique" }
        val rendered = source.replaceRange(start, start + BEFORE.length, AFTER)
        val actual = sha256(rendered)
        check(actual == expected) { "Footer presentation hash mismatch" }
        return RenderTemplate(rendered, original, actual)
    }
}
