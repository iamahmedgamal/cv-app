package cv.app

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp

/**
 * Always-visible page counter plus the one-tap fit switch. Page count and level come only from the engine result.
 * The measurement itself lives in AppViewModel.measure: one compile per document change, shared with PageMeasure, and a
 * native failure (an OutOfMemoryError is an Error, not an Exception) becomes a message instead of closing the app.
 *
 * The product's promise is a page count, so the count is the largest thing in the card and it is written the way a person
 * says it: a big numeral and the word beside it. The fit level is three small steps rather than a log line, and the
 * millimetre arithmetic sits behind the question mark, because "margins 12 mm" is a detail nobody asked for while the
 * number they came for is on the same line.
 *
 * UNVERIFIED on a device: needs the real arm64 engine.
 */
@Composable
fun FitPanel(vm: AppViewModel, cvId: String) {
    val env = LocalEnv.current
    val fitOn by vm.fitOn.collectAsState()
    val on = cvId in fitOn
    val doc by vm.doc.collectAsState()
    val states by vm.measure.collectAsState()
    val m = states[cvId] ?: AppViewModel.MeasureState.Busy
    var detail by remember(cvId) { mutableStateOf(false) }
    LaunchedEffect(doc, on) {
        kotlinx.coroutines.delay(600) // debounce while typing
        vm.measure(cvId)
    }
    SectionCard {
        Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.SpaceBetween) {
            RowTitle(env.t("ui.fit.title"))
            Switch(on, { vm.setFit(cvId, it) }, Modifier.then(minTouch()).semantics { contentDescription = env.t("ui.fit.title") })
        }
        Muted(env.t("ui.fit.d"))
        when (m) {
            is AppViewModel.MeasureState.Busy -> Muted("\u2026")
            is AppViewModel.MeasureState.Unavailable -> Muted(unavailablePdfLabel(env,m.why))
            is AppViewModel.MeasureState.Failed -> Muted(env.t("ui.export.failed"))
            is AppViewModel.MeasureState.Done -> {
                val r = m
                Row(verticalAlignment = Alignment.Bottom) {
                    Text(
                        r.pageCount.toString(),
                        style = MaterialTheme.typography.displayMedium,
                        modifier = Modifier.semantics {
                            liveRegion = LiveRegionMode.Polite
                            // One sentence for a screen reader: "2 pages", not a bare digit followed by a bare word.
                            contentDescription = env.t("ui.prev.pages", r.pageCount)
                        },
                    )
                    Muted(pagesWord(env, r.pageCount), Modifier.padding(start = 8.dp, bottom = 6.dp))
                }
                // No bar under the number: one page is always a full bar, so it encodes nothing, and a bar that is
                // always full is decoration that competes with the figure. The sentence speaks only when the state is
                // not the obvious one - "fits on one page" under "1 page" says the same thing twice.
                Row(verticalAlignment = Alignment.CenterVertically) {
                    // The control comes first, in both states, and the same control closes what it opened: it used to
                    // appear only when the details were open, and then as a bare "×" at the end of the line where it
                    // read as punctuation rather than as the way out. The label says which way it goes.
                    TextButton({ detail = !detail }, Modifier.then(minTouch()).semantics { contentDescription = env.t("ui.fit.detail") }) {
                        Text(env.t(if (detail) "ui.fit.detailHide" else "ui.fit.detail"))
                    }
                    if (r.fitReached) {
                        androidx.compose.foundation.layout.Spacer(Modifier.weight(1f))
                    } else {
                        Text(env.t("ui.export.fitNotReached"), Modifier.weight(1f))
                    }
                }
                if (detail) {
                    Muted(env.t("ui.fit.level") + ": " + r.fitLevel + " / 3" + if (r.fitLevel >= 2) " \u00B7 " + env.t("ui.fit.margins") + " 12 " + env.t("ui.fit.mm") else "")
                    FitSteps(r.fitLevel)
                }
                if (r.photoDropped) Muted(if(r.photoDroppedReason=="legacy-layout") {
                    if(env.lang=="ar") "هذا التصميم السابق لا يدعم الصورة. اختر التصميم الجديد لإضافتها." else "This previous layout has no photo slot. Choose the new layout to include it."
                } else if (env.lang == "ar") "لم تُدرج الصورة حتى لا تزيد عدد الصفحات." else "Photo omitted to avoid adding a page.")
                UncoveredNote(r.uncovered)
            }
        }
    }
}

/** "page" / "pages" beside the numeral, in the language's own plural where it has one (Arabic has a dual). */
private fun pagesWord(env: Env, n: Int): String {
    val key = when {
        n == 1 -> "ui.fit.pages.one"
        n == 2 -> "ui.fit.pages.two"
        // Arabic: 3 to 10 takes the plural «صفحات», and 11 and up takes the singular «صفحة» again. Zero takes the
        // singular too («0 صفحة»), so it routes to many as well rather than falling through to the plural.
        env.lang == "ar" && (n == 0 || n >= 11) -> "ui.fit.pages.many"
        else -> "ui.fit.pages.other"
    }
    return env.vm.strings.find(env.lang, key) ?: env.t("ui.fit.pages.other")
}

/** The fit level as three steps, shown inside the details: filled up to the level the engine reported, "level N of 3". */
@Composable
private fun FitSteps(level: Int) {
    val env = LocalEnv.current
    val on = MaterialTheme.colorScheme.primary
    val off = MaterialTheme.colorScheme.outline
    Row(
        Modifier.fillMaxWidth().semantics { contentDescription = env.t("ui.fit.steps") + " " + level + " / 3" },
        horizontalArrangement = Arrangement.spacedBy(4.dp),
    ) {
        for (i in 1..3) {
            Box(
                Modifier.weight(1f).height(4.dp).clip(RoundedCornerShape(2.dp)).background(if (i <= level) on else off),
            )
        }
    }
}

/** Keeps the live page counter fresh while the preview pane is hidden (Write and Design). Same shared measurement. */
@Composable
fun PageMeasure(vm: AppViewModel, cvId: String) {
    val fitOn by vm.fitOn.collectAsState()
    val doc by vm.doc.collectAsState()
    LaunchedEffect(doc, cvId in fitOn) {
        kotlinx.coroutines.delay(900)
        vm.measure(cvId)
    }
}


/** User-actionable candidate failures, without exposing native parser text or internal paths. */
internal fun unavailablePdfLabel(env: Env, reason: String): String {
    val ar=env.lang=="ar"
    return if(BuildConfig.CV_VERSIONED_EXPORT && (reason.contains("layout",ignoreCase=true)||reason.contains("snapshot",ignoreCase=true)||reason.contains("variant",ignoreCase=true)||reason.contains("template",ignoreCase=true))) {
        if(ar)"اختر إصدار تصميم صالحًا من إعدادات السيرة قبل تصديرها." else "Choose a supported layout version in CV settings before exporting."
    } else if(BuildConfig.CV_VERSIONED_EXPORT && reason.contains("photo",ignoreCase=true)) {
        if(ar)"الصورة غير صالحة للتصدير. اختر صورة أخرى أو أخفها." else "The photo cannot be exported. Choose another photo or hide it."
    } else env.t("ui.export.engineUnavailable")
}
