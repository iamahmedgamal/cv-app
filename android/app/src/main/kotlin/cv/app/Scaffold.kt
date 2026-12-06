package cv.app

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyListScope
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.TopAppBarDefaults
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.unit.dp
import androidx.compose.foundation.layout.RowScope

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun Page(
    title: String, onBack: (() -> Unit)?, actions: @Composable RowScope.() -> Unit = {},
    bottomBar: @Composable () -> Unit = {}, content: @Composable (PaddingValues) -> Unit,
) {
    val env = LocalEnv.current
    Scaffold(
        containerColor = MaterialTheme.colorScheme.background,
        topBar = {
            TopAppBar(
                title = { FitTitle(title) },
                navigationIcon = { if (onBack != null) AppIconButton(AppIcons.Back.autoMirror(env.isRtl), env.t("ui.common.back"), onBack) },
                actions = actions,
                colors = TopAppBarDefaults.topAppBarColors(containerColor = MaterialTheme.colorScheme.surface, titleContentColor = MaterialTheme.colorScheme.onSurface),
            )
        },
        bottomBar = bottomBar, content = content,
    )
}

/**
 * A bar title that shrinks before it gives up: at the largest system font it steps down to 70% of the bar's own size
 * and only then ellipsizes, so a normal CV name still reads as a name instead of "En...".
 */
@Composable
fun FitTitle(
    text: String,
    modifier: Modifier = Modifier,
    style: TextStyle = MaterialTheme.typography.titleLarge,
    maxLines: Int = 1,
    heading: Boolean = true,
) {
    val base = style
    val scale = androidx.compose.runtime.remember(text) { androidx.compose.runtime.mutableStateOf(1f) }
    val lines = androidx.compose.runtime.remember(text) { androidx.compose.runtime.mutableStateOf(maxLines) }
    Text(
        text,
        style = base.copy(fontSize = base.fontSize * scale.value),
        maxLines = lines.value,
        overflow = TextOverflow.Ellipsis,
        modifier = if (heading) modifier.semantics { heading() } else modifier,
        onTextLayout = { r ->
            if (r.hasVisualOverflow) {
                // shrink first, and only at the 0.7 floor allow a second line: a word must never break mid-word
                if (scale.value > 0.7f) scale.value = (scale.value - 0.1f).coerceAtLeast(0.7f)
                else if (lines.value < 2) lines.value = 2
            }
        },
    )
}

/** Back arrow points toward the end side in RTL. */
fun androidx.compose.ui.graphics.vector.ImageVector.autoMirror(rtl: Boolean) = this

@Composable
fun ListPage(pad: PaddingValues, content: LazyListScope.() -> Unit) {
    val tk = LocalEnv.current.tokens
    LazyColumn(
        Modifier.fillMaxSize().padding(pad),
        contentPadding = PaddingValues(tk.space("s4").dp), verticalArrangement = Arrangement.spacedBy(tk.space("s3").dp), content = content,
    )
}

@Composable
fun SaveBadge(state: SaveState, modifier: Modifier = Modifier, dense: Boolean = false) {
    val env = LocalEnv.current
    val key = when (state) { SaveState.SAVING -> "ui.save.saving"; SaveState.SAVED -> "ui.save.saved"; SaveState.FAILED -> "ui.save.failed"; SaveState.IDLE -> null }
    // One line, always: at the largest system font this text used to wrap to a second line and spill out of the app bar,
    // over the bar's own edge. It is the only item in the row that can give up width, so the caller weights it and it
    // ellipsises there, while the page count and the buttons keep their place.
    if (key != null) Text(env.t(key), style = MaterialTheme.typography.labelSmall,
        color = if (state == SaveState.FAILED) MaterialTheme.colorScheme.error else MaterialTheme.colorScheme.onSurfaceVariant,
        maxLines = 1, overflow = TextOverflow.Ellipsis,
        // At the largest font the bar has no width to spare, and 8dp of padding on each side of the status is what
        // pushed «جارٍ الحفظ...» into «جارٍ الحف...» - the one scale where a half-read status matters most.
        modifier = modifier.padding(horizontal = if (dense) 2.dp else 8.dp).semantics { liveRegion = LiveRegionMode.Polite })
}
