package cv.app

import android.graphics.BitmapFactory
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.TextUnit
import androidx.compose.ui.unit.dp
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.IntrinsicSize
import androidx.compose.material3.Text
import androidx.compose.runtime.CompositionLocalProvider
import cv.core.ResolvedCv
import cv.core.Run
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextDirection
import androidx.compose.ui.text.style.LineHeightStyle

private const val LRI = "\u2066"
private const val RLI = "\u2067"
private const val PDI = "\u2069"
private val ARABIC = Regex("[\\u0590-\\u08FF\\uFB1D-\\uFDFF\\uFE70-\\uFEFF]")

/**
 * Live preview: draws the resolved CV with Compose (not a PDF). All visibility, locale, digit and bidi-run decisions
 * were made by the resolver; this only draws runs. `isolate` runs whose dir differs from the line get Unicode isolates.
 */
@Composable
fun CvPreview(resolved: ResolvedCv, modifier: Modifier = Modifier) {
    val env = LocalEnv.current
    val tk = env.tokens
    val density = LocalDensity.current
    val (pwMm, phMm) = tk.pageMm(resolved.page)
    val marginKey = resolved.style["margins"]?.let { (it as kotlinx.serialization.json.JsonPrimitive).content } ?: "normal"
    val template = resolved.templateId
    val compact = template.startsWith("compact")
    val marginMm = if (compact) tk.marginsMm["compact"]!! else tk.marginsMm[marginKey] ?: tk.marginsMm["normal"]!!
    val accent = remember(resolved.style) { hex((resolved.style["accent"] as kotlinx.serialization.json.JsonPrimitive).content) }
    val fontScale = (resolved.style["fontSizeScale"] as? kotlinx.serialization.json.JsonPrimitive)?.content?.toFloatOrNull() ?: 1f
    val rtl = resolved.dir == "rtl"
    val dir = if (rtl) LayoutDirection.Rtl else LayoutDirection.Ltr

    BoxWithConstraints(modifier.fillMaxWidth()) {
        val widthDp = maxWidth
        val pageWidthPt = pwMm / 25.4f * 72f
        val k = widthDp.value / pageWidthPt                // dp per pt on screen
        fun pt(v: Float): TextUnit = with(density) { (v * k * (if (compact) 1.1f else 1f) * fontScale).dp.toSp() }
        fun gap(v: Float): Dp = (v * k).dp
        val lineMul = if (rtl) tk.arabicLineHeightMul else 1f
        val pageHeight = widthDp * (phMm / pwMm)

        fun family(text: String, rtlRun: Boolean, bold: Boolean): FontFamily {
            val ar = rtlRun || ARABIC.containsMatchIn(text)
            return if (ar) (if (bold) env.fonts.docArabBold else env.fonts.docArab) else (if (bold) env.fonts.docLatnBold else env.fonts.docLatn)
        }
        fun annotated(runs: List<Run>, lineDir: String, color: Color, bold: Boolean, sizePt: Float): AnnotatedString = buildAnnotatedString {
            for (r in runs) {
                val style = SpanStyle(fontFamily = family(r.text, r.dir == "rtl", bold), fontWeight = if (bold) FontWeight.Bold else FontWeight.Normal, color = color)
                val wrap = r.isolate == true && r.dir != lineDir
                withStyle(style) {
                    if (wrap) append(if (r.dir == "ltr") LRI else RLI)
                    append(r.text)
                    if (wrap) append(PDI)
                }
            }
        }
        @Composable fun Line(runs: List<Run>, sizePt: Float, color: Color = tk.docInk, bold: Boolean = false, modifier: Modifier = Modifier, align: TextAlign = TextAlign.Start) {
            Text(
                annotated(runs, resolved.dir, color, bold, sizePt),
                modifier = modifier,
                style = TextStyle(fontSize = pt(sizePt), lineHeight = pt(sizePt * tk.docLineHeight * lineMul), textAlign = align,
                    textDirection = if (rtl) TextDirection.Rtl else TextDirection.Ltr),
            )
        }

        CompositionLocalProvider(LocalLayoutDirection provides dir) {
            Column(
                Modifier.fillMaxWidth().heightIn(min = pageHeight).background(tk.docPaper).padding(gap(marginMm / 25.4f * 72f)),
                verticalArrangement = Arrangement.spacedBy(gap(tk.spacingPt("s3"))),
            ) {
                // header
                val photoBytes = resolved.header.photo?.let { env.vm.photos.bytes(it) }
                Row(horizontalArrangement = Arrangement.spacedBy(gap(tk.spacingPt("s4"))), verticalAlignment = Alignment.CenterVertically) {
                    if (photoBytes != null) {
                        val bmp = remember(photoBytes) { BitmapFactory.decodeByteArray(photoBytes, 0, photoBytes.size)?.asImageBitmap() }
                        if (bmp != null) Image(bmp, env.t("ui.profile.photo"), Modifier.size(gap(22f / 25.4f * 72f)).clip(if (resolved.style["photoShape"]?.toString()?.contains("square") == true) androidx.compose.foundation.shape.RoundedCornerShape(4.dp) else CircleShape), contentScale = ContentScale.Crop)
                    }
                    Column(verticalArrangement = Arrangement.spacedBy(gap(tk.spacingPt("s1")))) {
                        Line(resolved.header.name, tk.sizesPt["name"]!!, tk.docInk, true)
                        resolved.header.headline?.let { Line(it, tk.sizesPt["headline"]!!, accent) }
                        if (resolved.header.contacts.isNotEmpty()) {
                            val sep = Run("  |  ", resolved.dir, "text")
                            val all = resolved.header.contacts.flatMapIndexed { i, c -> if (i == 0) c.runs else listOf(sep) + c.runs }
                            Line(all, tk.sizesPt["meta"]!!, tk.docMuted)
                        }
                    }
                }
                for (s in resolved.sections) {
                    Column(verticalArrangement = Arrangement.spacedBy(gap(tk.spacingPt("s2")))) {
                        val title = if (template.startsWith("classic") && !ARABIC.containsMatchIn(s.title.text)) s.title.copy(text = s.title.text.uppercase()) else s.title
                        Line(listOf(title), tk.sizesPt["sectionTitle"]!!, accent, true)
                        Box(Modifier.fillMaxWidth().height(maxOf(0.5.dp, gap(if (template.startsWith("classic")) 1f else 0.6f))).background(if (template.startsWith("clean")) tk.docRule else accent))
                        // skills tags join inline with a middle dot; v1.0.44 group labels print once per run of same-group skills
                        val tags = s.items.filter { it.lines.firstOrNull()?.role == "tag" }
                        val others = s.items.filter { it.lines.firstOrNull()?.role != "tag" }
                        for (it in others) Column(Modifier.padding(bottom = gap(tk.spacingPt("s2")))) {
                            for (ln in it.lines) when (ln.role) {
                                "title" -> Line(ln.runs, tk.sizesPt["body"]!!, tk.docInk, true)
                                "subtitle" -> Line(ln.runs, tk.sizesPt["body"]!!, tk.docInk)
                                "date" -> Line(ln.runs, tk.sizesPt["meta"]!!, tk.docMuted)
                                "meta" -> Line(ln.runs, tk.sizesPt["meta"]!!, tk.docMuted)
                                "bullet" -> Row(horizontalArrangement = Arrangement.spacedBy(gap(tk.spacingPt("s2")))) {
                                    Line(listOf(Run("\u2022", resolved.dir, "text")), tk.sizesPt["body"]!!)
                                    Line(ln.runs, tk.sizesPt["body"]!!, modifier = Modifier.weight(1f))
                                }
                                else -> Line(ln.runs, tk.sizesPt["body"]!!)
                            }
                        }
                        if (tags.isNotEmpty()) {
                            val dot = Run("  \u00B7  ", resolved.dir, "text")
                            val segs = ArrayList<Pair<List<Run>?, MutableList<cv.core.ResolvedItem>>>()
                            for (tg in tags) {
                                val g = tg.lines[0].group
                                val k = g?.joinToString("") { it.text }
                                if (segs.isNotEmpty() && segs.last().first?.joinToString("") { it.text } == k) segs.last().second.add(tg)
                                else segs.add(g to mutableListOf(tg))
                            }
                            for ((g, its) in segs) {
                                // contracts v1.0.49: the PDF prints "Label:"; the colon is presentation, the model runs stay bare
                                if (g != null) Line(g + Run(":", g.lastOrNull()?.dir ?: resolved.dir, g.lastOrNull()?.kind ?: "label"), tk.sizesPt["meta"]!!, accent, true)
                                Line(its.flatMapIndexed { i, tg -> if (i == 0) tg.lines[0].runs else listOf(dot) + tg.lines[0].runs }, tk.sizesPt["body"]!!)
                            }
                        }
                    }
                }
            }
        }
    }
}
