package cv.app

import android.content.Context
import android.graphics.Typeface
import android.util.Log
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.material3.ColorScheme
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Typography
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.Font
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.font.Typeface as ComposeTypeface
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.sp

/**
 * The UI face and the document-preview faces.
 *
 * UI: IBM Plex Sans Arabic, Regular and Bold, from res/font, one family for both languages and every role, headings
 * included (ruling of 2026-12-05). Cairo is gone; the Latin UI uses the same file, whose Latin letters are part of it.
 * The licence travels with it in assets/fonts/licenses/OFL-IBMPlexSansArabic.txt, and the files are unmodified: the OFL
 * reserves the name "Plex", so an edited copy could not carry it.
 *
 * Document preview: the same four faces the PDF engine renders with, read from assets/pdf, so the preview cannot show
 * a document the PDF would not produce. The engine verifies those exact bytes against fonts.lock.json; this class only
 * opens them, and cv.app.PreviewFontsTest fails if one is missing from the tree or no longer hashes to the lock.
 *
 * A face that cannot be loaded logs a warning and falls back to the platform default rather than crashing the screen,
 * because a wrong-looking preview beats no preview; the log and the test are what make that fallback visible.
 */
class AppFonts(private val ctx: Context) {
    private fun fam(name: String): FontFamily = try {
        FontFamily(ComposeTypeface(Typeface.createFromAsset(ctx.assets, "$PREVIEW_DIR/$name")))
    } catch (e: Exception) {
        Log.w(TAG, "preview face $PREVIEW_DIR/$name could not be loaded: the preview will not match the PDF", e)
        FontFamily.Default
    }
    /** The UI face: two real weights, so a bold heading is the Bold file and not a synthesised one. */
    val ui = FontFamily(
        Font(R.font.ibm_plex_sans_arabic_regular, FontWeight.Normal),
        Font(R.font.ibm_plex_sans_arabic_bold, FontWeight.Bold),
    )
    val docLatn = fam(PREVIEW_LATIN)
    val docLatnBold = fam(PREVIEW_LATIN_BOLD)
    val docArab = fam(PREVIEW_ARABIC)
    val docArabBold = fam(PREVIEW_ARABIC_BOLD)

    companion object {
        private const val TAG = "AppFonts"
        /** Where the engine's font pack lives in the bundle. The preview reads the same directory, never a copy. */
        const val PREVIEW_DIR = "pdf"
        const val PREVIEW_LATIN = "NotoSans-Regular.ttf"
        const val PREVIEW_LATIN_BOLD = "NotoSans-Bold.ttf"
        const val PREVIEW_ARABIC = "NotoNaskhArabic-Regular.ttf"
        const val PREVIEW_ARABIC_BOLD = "NotoNaskhArabic-Bold.ttf"
        val PREVIEW_FACES = listOf(PREVIEW_LATIN, PREVIEW_LATIN_BOLD, PREVIEW_ARABIC, PREVIEW_ARABIC_BOLD)
    }
}

class Env(val vm: AppViewModel, val fonts: AppFonts, val lang: String, val tokens: Tokens, val colors: ThemeColors, val dark: Boolean) {
    fun t(key: String, vararg a: Any) = vm.strings.get(lang, key, *a)
    val isRtl get() = vm.dirOf(lang) == "rtl"
}
val LocalEnv = staticCompositionLocalOf<Env> { error("no env") }

/** Editorial forest/ivory chrome matching the website. Document and PDF tokens remain frozen. */
fun studioChrome(base: ThemeColors, dark: Boolean): ThemeColors = if (dark) base.copy(
    ink = hex("#F3F5ED"), muted = hex("#B2C5BA"), rule = hex("#496258"),
    surface = hex("#1C332B"), surfaceDim = hex("#14271F"), surfaceRaised = hex("#294236"),
    primary = hex("#A7DCC1"), onPrimary = hex("#153A2B"), danger = hex("#FFABAE"), focusRing = hex("#A7DCC1"),
) else base.copy(
    ink = hex("#203A32"), muted = hex("#496159"), rule = hex("#C9D3C8"),
    surface = hex("#FFFFFF"), surfaceDim = hex("#F3F3EB"), surfaceRaised = hex("#E5EDE4"),
    primary = hex("#17483E"), onPrimary = hex("#FFFFFF"), danger = hex("#AB282D"), focusRing = hex("#17483E"),
)

@Composable
fun AppTheme(vm: AppViewModel, fonts: AppFonts, lang: String, themeMode: String, content: @Composable () -> Unit) {
    val dark = when (themeMode) { "dark" -> true; "light" -> false; else -> isSystemInDarkTheme() }
    val tk = vm.tokens
    val c = studioChrome(if (dark) tk.dark else tk.light, dark)
    val scheme: ColorScheme = (if (dark) darkColorScheme() else lightColorScheme()).copy(
        primary = c.primary, onPrimary = c.onPrimary, background = c.surfaceDim, onBackground = c.ink,
        surface = c.surface, onSurface = c.ink, surfaceVariant = c.surfaceDim, onSurfaceVariant = c.muted,
        outline = c.rule, outlineVariant = c.rule, error = c.danger,
        primaryContainer = c.surfaceDim, onPrimaryContainer = c.primary,
        secondaryContainer = c.surfaceDim, onSecondaryContainer = c.ink, surfaceTint = c.primary,
    )
    val family = fonts.ui
    fun st(role: String): TextStyle { val r = tk.role(role); return TextStyle(fontFamily = family, fontSize = r.sizeSp.sp, lineHeight = r.lineSp.sp, fontWeight = FontWeight(r.weight)) }
    val typo = Typography(
        displayLarge = st("display"), displayMedium = st("display"), displaySmall = st("title1"),
        headlineLarge = st("title1"), headlineMedium = st("title1"), headlineSmall = st("title2"),
        titleLarge = st("title2"), titleMedium = st("title3"), titleSmall = st("bodyStrong"),
        bodyLarge = st("body"), bodyMedium = st("body"), bodySmall = st("bodySmall"),
        labelLarge = st("label"), labelMedium = st("label"), labelSmall = st("caption"),
    )
    val env = Env(vm, fonts, lang, tk, c, dark)
    val dir = if (vm.dirOf(lang) == "rtl") LayoutDirection.Rtl else LayoutDirection.Ltr
    CompositionLocalProvider(LocalEnv provides env, LocalLayoutDirection provides dir) {
        MaterialTheme(colorScheme = scheme, typography = typo, content = content)
    }
}
