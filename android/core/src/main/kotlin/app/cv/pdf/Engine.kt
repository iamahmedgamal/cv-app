package app.cv.pdf

import cv.core.Codec
import cv.core.PdfEngine
import cv.core.chooseFit
import cv.core.PdfPatch
import cv.core.PdfOptions
import cv.core.PdfResult
import cv.core.ResolvedCv
import java.security.MessageDigest
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive

/**
 * Low-level renderer seam so JVM tests and the device share the same fit logic. Returns (pdf, pageCount).
 *
 * [foot] is the footer strip: 0 typesets without it, 1 reserves it for the page footer. It is a render-time argument and
 * never a document property, because the decision depends on the page count the document has not produced yet: the
 * engine typesets with 0, counts, and typesets again with 1 only for two pages or more (engine-pdf/web/engine.mjs
 * `compile`). A backend that cannot reserve the strip throws [FooterStripUnsupported] when asked for 1, and the engine
 * then renders as it always did instead of failing the export.
 */
fun interface TypstBackend {
    fun render(template: String, data: String, level: Int, fonts: List<ByteArray>, foot: Int): Pair<ByteArray, Int>
}

/** Optional photo-aware seam; old binaries and all text-only tests retain their original ABI. */
fun interface PhotoTypstBackend {
    fun renderPhoto(template: String, data: String, level: Int, fonts: List<ByteArray>, foot: Int, photo: PhotoCandidate): Pair<ByteArray, Int>
}

/** Fonts from lane G, each file checked against fonts.lock.json sha256 before use. */
object FontPack {
    val REQUIRED = listOf("NotoSans-Regular.ttf", "NotoSans-Bold.ttf", "NotoNaskhArabic-Regular.ttf", "NotoNaskhArabic-Bold.ttf", "NotoEmoji-Regular.ttf")
    fun sha256(b: ByteArray) = MessageDigest.getInstance("SHA-256").digest(b).joinToString("") { "%02x".format(it) }
    /** [read] returns the bytes of a bundled font file by name. Throws if the hash differs from the lock. */
    fun verified(lockJson: String, read: (String) -> ByteArray, names: List<String> = REQUIRED): List<ByteArray> {
        val lock = Codec.json.parseToJsonElement(lockJson).jsonObject["fonts"]!!.jsonArray.associate {
            val o = it.jsonObject; o["file"]!!.jsonPrimitive.content to o["sha256"]!!.jsonPrimitive.content
        }
        return names.map { n ->
            val b = try { read(n) } catch (e: Exception) { error("font $n missing from the bundle") }; val want = lock[n] ?: error("font $n not in fonts.lock.json")
            check(sha256(b) == want) { "font $n sha256 mismatch" }
            b
        }
    }
}

/** The render projection: combining marks dropped from every string in the resolved model. Model untouched. */
fun projectForRender(e: kotlinx.serialization.json.JsonElement): kotlinx.serialization.json.JsonElement = when (e) {
    is kotlinx.serialization.json.JsonPrimitive -> if (e.isString) kotlinx.serialization.json.JsonPrimitive(cv.core.Resolver.stripMarks(e.content)) else e
    is kotlinx.serialization.json.JsonArray -> kotlinx.serialization.json.JsonArray(e.map { projectForRender(it) })
    is kotlinx.serialization.json.JsonObject -> kotlinx.serialization.json.JsonObject(e.mapValues { projectForRender(it.value) })
}

/** Android PdfEngine: Typst compiled to a native library. [template] is lane A's template.typ (all templates, chosen by resolved.templateId). */
class TypstPdfEngine(private val template: String, private val fonts: List<ByteArray>, private val backend: TypstBackend, private val photoBackend: PhotoTypstBackend? = null) : PdfEngine {
    private val coverage by lazy { cv.core.FontCoverage(fonts) }
    /** Characters no bundled PDF font covers (engine v26 definition). A warning only; never blocks an export. */
    fun uncovered(r: ResolvedCv): List<String> = cv.core.Uncovered.find(Codec.resolvedToElement(r) as kotlinx.serialization.json.JsonObject, coverage)
    /**
     * contracts 1.0.63 render projection (engine-pdf/web/project.mjs): every string in the resolved model is stripped of
     * combining marks (U+064B..U+065F, U+0670) before typesetting. This compiler draws a base+mark cluster as two glyphs
     * that each carry the cluster's text, so a marked word reaches every extractor broken and duplicated. The model is
     * not touched - the editor, the JSON Resume export and the stored data keep every mark; only the typeset page and its
     * text layer carry the unmarked form, and the export screen discloses it (ui.export.marks).
     */
    private fun data(r: ResolvedCv): String {
        // A block that is present must be complete: the contract refuses a partial block rather than filling a missing
        // value with a default (contracts/resolved-cv.schema.json, $defs/Render). Refused here, before any compile, so the
        // screen shows a reason instead of a document rendered from half a snapshot.
        r.render?.let { b ->
            val missing = cv.core.RenderSnapshot.problems(b)
            if (missing.isNotEmpty()) throw PdfUnavailableException("render block incomplete: " + missing.joinToString())
        }
        return Codec.json.encodeToString(
            kotlinx.serialization.json.JsonElement.serializer(),
            if ((r.style["layoutVersion"] as? kotlinx.serialization.json.JsonPrimitive)?.content=="web-legacy") Codec.resolvedToElement(r) else projectForRender(Codec.resolvedToElement(r)),
        )
    }

    /** False once the backend has said it cannot reserve the footer strip, so the second pass is not retried per render. */
    private var footerStrip = true

    /**
     * The engine's footer rule, mirrored from engine-pdf/web/engine.mjs `compile`: typeset with the strip unreserved,
     * count the pages, and typeset again with it reserved only when the document came out at two pages or more, because
     * reserving it can change the page count. Without the second pass a multi-page CV keeps the one-page bottom margin
     * and its footer draws into the body.
     *
     * UNEXECUTED, AND NOT YET IN EFFECT ON DEVICE: the Android backend passes [foot] to TypstNative.renderLevelFoot,
     * which the native library does not export yet, so today every render arrives with the library's own default and this
     * second pass is skipped after one [FooterStripUnsupported]. See docs/OPEN-FOOTER-TWO-PASS.md.
     */
    private fun compileWithFooter(d: String, level: Int): Pair<ByteArray, Int> {
        val plain = backend.render(this.template, d, level, fonts, 0)
        if (plain.second <= 1 || !footerStrip) return plain
        return try {
            backend.render(this.template, d, level, fonts, 1)
        } catch (e: FooterStripUnsupported) {
            footerStrip = false
            plain
        }
    }

    private fun withPhoto(r: ResolvedCv, d: String, level: Int, bare: Pair<ByteArray, Int>): Pair<Pair<ByteArray, Int>, Double?> {
        val p = photoBackend ?: return bare to null
        for (candidate in PhotoFit.candidates(r)) {
            val first = p.renderPhoto(template, d, level, fonts, 0, candidate)
            // Candidate mode requires a footer-aware backend; never hide a missing ABI.
            val measured = if (first.second > 1) p.renderPhoto(template, d, level, fonts, 1, candidate) else first
            if (measured.second <= bare.second) return measured to candidate.sizeMm
        }
        return bare to null
    }

    private fun photoReason(r: ResolvedCv, size: Double?): String? =
        if (photoBackend == null || r.header.photo == null || size != null) null else if (!PhotoFit.supports(r)) "legacy-layout" else "page-limit"

    /** Low-level: no fitting. A document with a block renders at the level the block was measured at; without one, level 0. */
    override fun render(resolved: ResolvedCv, template: String): ByteArray {
        val d = data(resolved)
        val level = cv.core.RenderSnapshot.levelOf(resolved.render) ?: 0
        return withPhoto(resolved, d, level, compileWithFooter(d, level)).first.first
    }

    override fun renderPdf(resolved: ResolvedCv, opts: PdfOptions): PdfResult {
        val d = data(resolved)
        val unc = uncovered(resolved)
        // A document that carries a block renders at the level it was measured at: its stored values are the ones for that
        // level, so an export never re-derives them at level 0. A fit sweep still probes 0..3 and the template uses the
        // stored values only at the level they were computed for, so the sweep can still find a level that fits.
        val stored = cv.core.RenderSnapshot.levelOf(resolved.render)
        if (opts.fit != "auto") {
            val at = compileWithFooter(d, stored ?: 0)
            val (out, size) = withPhoto(resolved, d, stored ?: 0, at)
            return PdfResult(out.first, out.second, stored ?: 0, out.second <= opts.target, at.second, unc, size, photoBackend != null && resolved.header.photo != null && size == null, photoReason(resolved,size))
        }
        // engine.mjs `renderCore`, as written: natural at level 0, then every level 1..3, then chooseFit over the four
        // counts. The probes used to be skipped when natural already met the target. The pick cannot differ, because
        // chooseFit answers level 0 as soon as natural <= target; what changed is that the sweep now costs three more
        // probes and the code no longer carries a branch the web does not have.
        // Every probe is a two-pass compile, so a sweep costs up to eight compiles. That is what the web pays for the same
        // rule (engine.mjs `renderCore` -> `compile`), and it is the only way a probe sees the page count the footer
        // strip would produce.
        val natural = compileWithFooter(d, 0)
        val runs = arrayListOf(natural)
        for (l in 1..3) runs.add(compileWithFooter(d, l))
        val pick = chooseFit(runs.map { it.second }, opts.target)
        val (r, size) = withPhoto(resolved, d, pick.level, runs[pick.level])
        return PdfResult(r.first, r.second, pick.level, pick.reached, natural.second, unc, size, photoBackend != null && resolved.header.photo != null && size == null, photoReason(resolved,size))
    }
}

/**
 * Thrown by a [TypstBackend] asked for a reserved footer strip it cannot produce. The engine catches it, renders without
 * the strip exactly as it always did, and does not ask again. It is never shown to the user: it is a capability gap, not
 * a failure.
 */
class FooterStripUnsupported(message: String) : RuntimeException(message)

/** Thrown by [UnavailablePdfEngine]. The export screen shows a visible error; there is never a stand-in PDF. */
class PdfUnavailableException(reason: String) : RuntimeException(reason)

/** Used when the template, native library or a font hash check failed. Every render fails loudly; the rest of the app keeps working. */
class UnavailablePdfEngine(val reason: String) : PdfEngine {
    override fun render(resolved: ResolvedCv, template: String): ByteArray = throw PdfUnavailableException(reason)
    override fun renderPdf(resolved: ResolvedCv, opts: PdfOptions): PdfResult = throw PdfUnavailableException(reason)
}


/** Post-processing every native render goes through: patch /Suspects, then refuse anything that is not a sane PDF carrying the template hash. */
object NativePost {
    fun finish(raw: ByteArray, templateHash: String = PdfBundle.TEMPLATE_SHA_PREFIX): ByteArray {
        val pdf = PdfPatch.stripSuspects(raw)
        val bad = PdfPatch.sanity(pdf)
        check(bad.isEmpty()) { "pdf sanity failed: " + bad.joinToString() }
        check(String(pdf, Charsets.ISO_8859_1).contains("/Keywords (tpl-" + templateHash + ")")) { "pdf does not carry the template hash" }
        return pdf
    }
}

/** Builds the Typst-backed engine from bundled assets, or an [UnavailablePdfEngine] carrying the reason. Never a fake PDF. */
object PdfBundle {
    /** Template of engine v22 to v26 (lane A). Changing the template asset requires a contract bump and a new prefix here. */
    const val TEMPLATE_SHA_PREFIX = "b6ae604db388" // contracts 1.0.65 template that reads the render block (STYLE-SURFACE-SPEC 6a)

    fun create(text: (String) -> String, bytes: (String) -> ByteArray, backend: TypstBackend, photoBackend: PhotoTypstBackend? = null): PdfEngine = try {
        val template = text("pdf/template.typ")
        check(FontPack.sha256(template.toByteArray(Charsets.UTF_8)).startsWith(TEMPLATE_SHA_PREFIX)) { "template hash mismatch" }
        val fonts = FontPack.verified(text("pdf/fonts.lock.json"), { n -> bytes("pdf/$n") })
        TypstPdfEngine(template, fonts, backend, photoBackend)
    } catch (e: Throwable) { UnavailablePdfEngine(e.message ?: e.javaClass.simpleName) }
    /** Candidate-only: exact independent templates. The primary bundle keeps its original fixed hash. */
    fun createVersioned(text: (String) -> String, bytes: (String) -> ByteArray, backend: TypstBackend, photos: PhotoTypstBackend): PdfEngine = try {
        val fonts = FontPack.verified(text("pdf/fonts.lock.json"), { n -> bytes("pdf/$n") })
        val families = cv.core.LayoutVersion.hashes.mapValues { (version, hash) ->
            val source = text("$version.typ")
            check(FontPack.sha256(source.toByteArray(Charsets.UTF_8)) == hash) { "layout template hash mismatch: $version" }
            TypstPdfEngine(source, fonts, backend, photos)
        }
        object : PdfEngine {
            fun selected(r: ResolvedCv): Pair<TypstPdfEngine,ResolvedCv> {
                fun field(k:String) = (r.style[k] as? kotlinx.serialization.json.JsonPrimitive)?.content
                val block=r.render
                fun blockField(k:String)=(block?.get(k) as? kotlinx.serialization.json.JsonPrimitive)?.content
                val route=cv.core.LayoutVersion.route(r.templateId,field("layoutVersion"),field("variant"),blockField("templateId"),blockField("templateHash"),block!=null,cv.core.LayoutVersion.Origin.NATIVE_LOCAL)
                return when(route) {
                    is cv.core.LayoutVersion.Route.Selected -> families.getValue(route.version) to r.copy(style=kotlinx.serialization.json.JsonObject(r.style+mapOf("layoutVersion" to kotlinx.serialization.json.JsonPrimitive(route.version),"variant" to kotlinx.serialization.json.JsonPrimitive(route.variant))))
                    is cv.core.LayoutVersion.Route.Blocked -> throw PdfUnavailableException(route.reason)
                    cv.core.LayoutVersion.Route.ChoiceRequired -> throw PdfUnavailableException("Choose the original CV layout before exporting")
                }
            }
            override fun render(resolved: ResolvedCv, template: String): ByteArray { val (engine,input)=selected(resolved);return engine.render(input,template) }
            override fun renderPdf(resolved: ResolvedCv, opts: PdfOptions): PdfResult { val (engine,input)=selected(resolved);return engine.renderPdf(input,opts) }
        }
    } catch(e:Throwable) { UnavailablePdfEngine(e.message ?: e.javaClass.simpleName) }

}
