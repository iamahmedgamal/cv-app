package cv.app

/** Presentation only. No CV state, recency, completion score, or document content is inferred here. */
internal data class HomeVisualPlan(val showWelcome: Boolean, val stackActions: Boolean, val showFileGlyph: Boolean)

internal fun homeVisualPlan(cvCount: Int, widthDp: Int, fontScale: Float): HomeVisualPlan {
    val compactActions = widthDp < 360 || fontScale >= 1.3f
    return HomeVisualPlan(showWelcome = cvCount == 0, stackActions = compactActions,
        showFileGlyph = cvCount > 0 && widthDp >= 390 && !compactActions)
}
