package cv.core

/**
 * The fit rule, ported from engine-pdf/web/engine.mjs `chooseFit` and kept as the only copy of it in the Android tree.
 *
 * There used to be a second implementation next to this one, `FitPolicy.render`, which rendered natural and auto
 * separately and chose between them with its own branches. It was unused by the app, and it disagreed with the engine on
 * a document that carries a render block: its "natural" render happened at the stored level, and it then reported that
 * PDF as level 0. It is gone. `TypstPdfEngine.renderPdf` runs the sweep and calls [chooseFit], exactly as `renderCore`
 * does, so there is one rule and nothing to drift.
 *
 * pagesByLevel[0] is natural. The first level 1..3 at or below target wins; otherwise the level with the fewest pages
 * strictly below natural (lowest level on ties); otherwise level 0.
 */
class FitChoice(val level: Int, val reached: Boolean)

fun chooseFit(pagesByLevel: List<Int>, target: Int): FitChoice {
    val natural = pagesByLevel[0]
    if (natural <= target) return FitChoice(0, true)
    for (l in 1 until pagesByLevel.size) if (pagesByLevel[l] <= target) return FitChoice(l, true)
    var best = 0
    for (l in 1 until pagesByLevel.size) if (pagesByLevel[l] < natural && (best == 0 || pagesByLevel[l] < pagesByLevel[best])) best = l
    return FitChoice(best, false)
}
