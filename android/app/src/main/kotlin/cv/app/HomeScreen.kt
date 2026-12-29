package cv.app

import androidx.compose.foundation.clickable
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.ui.res.painterResource
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.lazy.items
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.MoreVert
import androidx.compose.material.icons.filled.Settings
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Icon
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.unit.dp
import cv.core.Edit

/**
 * Home.
 *
 * The CV list is the screen's main thing, so it is unboxed and separated by a hairline instead of sitting in a card next
 * to four other cards of equal weight. The profile block stays a card: it is the grouped secondary content, and the two
 * things that belong to it (cover letters, the website) live inside it rather than competing with the main action.
 *
 * The row per CV carries one primary action and an overflow. Duplicate and delete are both rare, and a permanent delete
 * button beside a permanent duplicate button made the row shift whenever there was only one CV, so both moved into the
 * overflow, which is always in the same place.
 */
@Composable
fun HomeScreen(vm: AppViewModel, go: (Screen) -> Unit) {
    val env = LocalEnv.current
    val doc by vm.doc.collectAsState()
    val save by vm.saveState.collectAsState()
    val visual = homeVisualPlan(doc.cvs.size, LocalConfiguration.current.screenWidthDp, LocalDensity.current.fontScale)
    var confirmDelete by remember { mutableStateOf<String?>(null) }
    var newName by remember { mutableStateOf<Boolean>(false) }
    Page(env.t("ui.home.title"), null, actions = {
        SaveBadge(save)
        AppIconButton(Icons.Default.Settings, env.t("ui.settings.title"), { go(Screen.Settings) })
    }) { pad ->
        ListPage(pad) {
            item {
                WorkspaceHomeHeader(visual, doc.cvs.size, { newName = true }, { go(Screen.ImportCv) })
            }
            // With no CV the profile is the next step.
            if (doc.cvs.isEmpty()) {
                item {
                    SectionCard {
                        RowTitle(env.t("ui.home.profileCard"))
                        Muted(env.t("ui.home.profileHint"))
                        PlainButton(env.t("ui.home.editProfile"), { go(Screen.Profile) }, Modifier.fillMaxWidth())
                        Hairline()
                        ClickRow({ go(Screen.CoverList) }) {
                            Text(env.t("ui.home.coverLetters"), Modifier.weight(1f))
                            Chevron()
                        }
                        Hairline()
                        ClickRow({ go(Screen.FreeAiStudio) }) {
                            Text(if (env.lang == "ar") "مساعد CVLineo الذكي (مجاني)" else "CVLineo AI Studio (Free)", Modifier.weight(1f))
                            Chevron()
                        }
                        Hairline()
                        ClickRow({ go(Screen.Website) }) {
                            Text(env.t("ui.home.website"), Modifier.weight(1f))
                            Chevron()
                        }
                    }
                }
            }
            items(doc.cvs, key = { it.id }) { cv ->
                Column {
                    // The row is the target. A separate Open button put the loudest thing on the card beside the least
                    // information: the CV's own name was quieter than a filled button that only repeated what tapping
                    // the row does. The chevron says the row opens; the overflow keeps duplicate and delete.
                    SectionBlock(Modifier.clip(RoundedCornerShape(6.dp)).clickable(role = Role.Button) { go(Screen.CvEditor(cv.id)) }
                        .testTag("home.version.${cv.id}")) {
                        val langName = vm.strings.locales.firstOrNull { it.code == cv.locale }?.name ?: cv.locale
                        val lookName = vm.strings.find(env.lang, "ui.template.${cv.templateId}")
                        val meta = if (lookName != null) env.t("ui.home.cvMeta", langName, lookName) else langName
                        val rowTitle = cvDisplayTitle(cv.name, langName, doc.profile.personal.headline?.get(cv.locale))
                        Row(Modifier.fillMaxWidth().heightIn(min = 64.dp), verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(if (visual.showFileGlyph) 10.dp else 0.dp)) {
                            if (visual.showFileGlyph) {
                                // A decorative file marker, not a fake CV thumbnail or a document status.
                                Box(Modifier.width(36.dp).height(46.dp)
                                    .clip(RoundedCornerShape(4.dp)).background(env.colors.surface)
                                    .border(1.dp, MaterialTheme.colorScheme.outline, RoundedCornerShape(4.dp)),
                                    contentAlignment = Alignment.Center) {
                                    Icon(AppIcons.Doc, contentDescription = null, tint = env.colors.primary, modifier = Modifier.size(22.dp))
                                }
                            }
                            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                                RowTitle(rowTitle)
                                if (visual.showFileGlyph) Muted(meta)
                            }
                            CvMenu(
                                canDelete = doc.cvs.size > 1,
                                onDuplicate = {
                                    vm.edit(null) { d -> Edit.duplicateCv(d, cv.id, env.t("ui.home.copyName", cv.name)).first }
                                },
                                onDelete = { confirmDelete = cv.id },
                            )
                            Chevron()
                        }
                        // At narrow/large-font sizes give the metadata the whole width rather than competing with menu controls.
                        if (!visual.showFileGlyph) Muted(meta)
                    }
                    Hairline()
                }
            }
            // With a CV in the list the CVs own the top of the screen and these three are rows underneath them: the
            // profile is one more thing to edit, not the hero, and the rarest job on the screen had the daily one's
            // place. Same list, same shape, moved below the thing the screen is for.
            if (doc.cvs.isNotEmpty()) {
                item {
                    SectionBlock {
                        ClickRow({ go(Screen.Profile) }) {
                            Text(env.t("ui.home.profileCard"), Modifier.weight(1f))
                            Chevron()
                        }
                        Hairline()
                        ClickRow({ go(Screen.CoverList) }) {
                            Text(env.t("ui.home.coverLetters"), Modifier.weight(1f))
                            Chevron()
                        }
                        Hairline()
                        ClickRow({ go(Screen.FreeAiStudio) }) {
                            Text(if (env.lang == "ar") "مساعد CVLineo الذكي (مجاني)" else "CVLineo AI Studio (Free)", Modifier.weight(1f))
                            Chevron()
                        }
                        Hairline()
                        ClickRow({ go(Screen.Website) }) {
                            Text(env.t("ui.home.website"), Modifier.weight(1f))
                            Chevron()
                        }
                    }
                    Hairline()
                }
            }
        }
    }
    if (newName) {
        var name by remember { mutableStateOf("") }
        var loc by remember { mutableStateOf(vm.uiLang.value) }
        AlertDialog(
            onDismissRequest = { newName = false },
            title = { Text(env.t("ui.home.newCv")) },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    LabeledField(env.t("ui.home.cvName"), name, { name = it })
                    Muted(env.t("ui.home.cvLanguage"))
                    ChipRow(vm.strings.locales.filter { it.tier <= 2 }.map { it.code to it.name!! }, loc) { loc = it }
                }
            },
            confirmButton = {
                TextButton({
                    var id = ""
                    vm.edit(null) { d -> val (nd, i) = Edit.addCv(d, name.ifBlank { env.t("ui.home.firstCvName") }, loc); id = i; vm.pinNewNativeLayout(nd,i) }
                    newName = false; go(Screen.CvEditor(id))
                }, Modifier.defaultMinSizeTouch()) { Text(env.t("ui.common.create")) }
            },
            dismissButton = { TextButton({ newName = false }) { Text(env.t("ui.common.cancel")) } },
        )
    }
    confirmDelete?.let { id ->
        AlertDialog(
            onDismissRequest = { confirmDelete = null },
            title = { Text(env.t("ui.home.deleteTitle")) }, text = { Text(env.t("ui.home.deleteBody")) },
            confirmButton = { TextButton({ vm.deleteCv(id); confirmDelete = null }) { Text(env.t("ui.home.delete"), color = MaterialTheme.colorScheme.error) } },
            dismissButton = { TextButton({ confirmDelete = null }) { Text(env.t("ui.common.cancel")) } },
        )
    }
}

/** Editorial workspace: a welcome is for an empty collection; a returning person sees their documents first. */
@Composable
private fun WorkspaceHomeHeader(visual: HomeVisualPlan, cvCount: Int, onNew: () -> Unit, onImport: () -> Unit) {
    val env = LocalEnv.current
    val body: @Composable () -> Unit = {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            Icon(painterResource(R.drawable.cvlineo_mark), contentDescription = null,
                modifier = Modifier.size(26.dp), tint = env.colors.primary)
            Text(env.t("ui.studio.workspace"), color = env.colors.primary,
                style = MaterialTheme.typography.labelMedium, modifier = Modifier.weight(1f))
        }
        if (visual.showWelcome) {
            Text(env.t("ui.studio.intro"), style = MaterialTheme.typography.headlineSmall,
                color = env.colors.ink, modifier = Modifier.semantics { heading() })
            Muted(env.t("ui.home.profileHint"))
        }
        if (visual.stackActions) {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                PrimaryButton(env.t("ui.home.newCv"), onNew, Modifier.fillMaxWidth().testTag("home.new"))
                QuietButton(env.t("ui.home.importShort"), onImport, Modifier.fillMaxWidth().testTag("home.import"))
            }
        } else {
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                PrimaryButton(env.t("ui.home.newCv"), onNew, Modifier.weight(1f).testTag("home.new"))
                QuietButton(env.t("ui.home.importShort"), onImport, Modifier.weight(1f).testTag("home.import"))
            }
        }
        if (!visual.showWelcome) {
            Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                Text(env.t("ui.studio.versions"), style = MaterialTheme.typography.titleLarge,
                    modifier = Modifier.weight(1f).semantics { heading() })
                Text(cvCount.toString(), style = MaterialTheme.typography.labelLarge, color = env.colors.muted,
                    modifier = Modifier.semantics { contentDescription = env.t("ui.home.versionCount", cvCount) })
            }
            Hairline()
        }
    }
    if (visual.showWelcome) {
        Column(Modifier.fillMaxWidth().background(env.colors.surfaceRaised, RoundedCornerShape(8.dp))
            .padding(16.dp).testTag("home.welcome"), verticalArrangement = Arrangement.spacedBy(12.dp)) { body() }
    } else {
        Column(Modifier.fillMaxWidth().testTag("home.workspace"), verticalArrangement = Arrangement.spacedBy(12.dp)) { body() }
    }
}

/** The row's overflow: duplicate always, delete only when there is another CV to come back to. */
@Composable
private fun CvMenu(canDelete: Boolean, onDuplicate: () -> Unit, onDelete: () -> Unit) {
    val env = LocalEnv.current
    var open by remember { mutableStateOf(false) }
    Box {
        AppIconButton(Icons.Default.MoreVert, env.t("ui.home.more"), { open = true })
        DropdownMenu(expanded = open, onDismissRequest = { open = false }) {
            DropdownMenuItem(text = { Text(env.t("ui.home.duplicate")) }, onClick = { open = false; onDuplicate() })
            if (canDelete) {
                DropdownMenuItem(
                    text = { Text(env.t("ui.home.delete"), color = MaterialTheme.colorScheme.error) },
                    onClick = { open = false; onDelete() },
                )
            }
        }
    }
}

@Composable fun Modifier.defaultMinSizeTouch(): Modifier = this.then(minTouch())
