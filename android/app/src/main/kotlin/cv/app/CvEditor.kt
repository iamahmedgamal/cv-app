package cv.app

import android.graphics.Bitmap
import android.graphics.BitmapFactory
import androidx.compose.foundation.Image
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.gestures.detectDragGesturesAfterLongPress
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Tab
import androidx.compose.material3.TabRow
import androidx.compose.material3.ScrollableTabRow
import androidx.compose.material3.Text
import androidx.compose.material3.Switch
import androidx.compose.material3.Slider
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.semantics
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.unit.Density
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import cv.core.CvDocument
import cv.core.CvView
import cv.core.Edit
import cv.core.LayoutVersion
import cv.core.VersionedResolver
import cv.core.FieldType
import cv.core.Experience
import cv.core.Certification
import cv.core.Project
import cv.core.SchemaInfo
import cv.core.Visibility
import kotlinx.serialization.json.JsonPrimitive

@Composable
fun CvEditorScreen(vm: AppViewModel, cvId: String, go: (Screen) -> Unit, back: () -> Unit) {
    val env = LocalEnv.current
    val doc by vm.doc.collectAsState()
    val save by vm.saveState.collectAsState()
    val pages by vm.pages.collectAsState()
    val cv = doc.cvs.firstOrNull { it.id == cvId }
    if (cv == null) { back(); return }
    var tab by remember(cvId) { mutableStateOf(0) }
    var showPreview by remember(cvId) { mutableStateOf(false) }
    var menu by remember(cvId) { mutableStateOf(false) }
    DisposableEffect(cvId) { onDispose { vm.snapshotNow(cvId) } }
    // The export action has one permanent home below the editor, including on narrow/large-font screens.
    // Keep the narrow top bar for the document name and save state; undo/redo remain available in More.
    val fontScale = LocalDensity.current.fontScale
    val screenWidth = androidx.compose.ui.platform.LocalConfiguration.current.screenWidthDp
    val denseBar = fontScale >= 1.3f || screenWidth < 400
    val scrollTabs = screenWidth < 320 || (screenWidth < 400 && fontScale >= 1.7f)
    // The bar carries the document's own name and nothing else, on one line. It used to compose the name with the CV's
    // headline, which put a role ("مدير حسابات") above the name in the bar and wrapped it onto a second line that was
    // clipped by the top edge. The headline is a fact about the CV, not its title: it lives at the top of the page tab.
    val barTitle = cv.name.takeIf { it.isNotBlank() }
        ?: doc.profile.personal.headline?.get(cv.locale)?.takeIf { it.isNotBlank() }
        ?: ""
    Page(barTitle, back, actions = {
        val canUndo by vm.canUndo.collectAsState(); val canRedo by vm.canRedo.collectAsState()
        if (!denseBar) {
            AppIconButton(AppIcons.Undo, env.t("ui.editor.undo"), { if (canUndo) vm.undoEdit() }, enabled = canUndo)
            AppIconButton(AppIcons.Redo, env.t("ui.editor.redo"), { if (canRedo) vm.redoEdit() }, enabled = canRedo)
        }
        // The page count is a fact about the document, not a mode: beside the preview chip it read as something the
        // user had chosen. It belongs in the bar with the document's other state.
        val pageCount = pages[cvId]
        // The count has never been seen to ellipsise at any width the app ships: at 240dp and fontScale 2.0, the narrowest
        // case the harness can draw, "999 pages" fits whole and the badge beside it is what gives up the width. This
        // Ellipsis is not a guard anything today reaches; it is here so a future longer label degrades to "..." rather
        // than to a clipped number, which would read as a wrong one.
        // The page count is a fact worth keeping, but not at the price of the title: on a narrow bar it moves into the
        // overflow menu, where it still reads, instead of pushing the CV's name off the bar.
        if (pageCount != null && !denseBar) Text(env.t("ui.prev.pages", pageCount), style = MaterialTheme.typography.labelLarge, maxLines = 1, overflow = TextOverflow.Ellipsis)
        if (!denseBar) SaveBadge(save, Modifier.weight(1f, fill = false))
        Box {
            AppIconButton(AppIcons.MoreVert, env.t("ui.common.more"), { menu = true })
            DropdownMenu(menu, { menu = false }) {
                if (denseBar && pageCount != null) DropdownMenuItem(text = { Text(env.t("ui.prev.pages", pageCount)) }, onClick = {}, enabled = false)
                if (denseBar) {
                    DropdownMenuItem(text = { Text(env.t("ui.editor.undo")) }, enabled = canUndo, onClick = { menu = false; vm.undoEdit() })
                    DropdownMenuItem(text = { Text(env.t("ui.editor.redo")) }, enabled = canRedo, onClick = { menu = false; vm.redoEdit() })
                }
                DropdownMenuItem(text = { Text(env.t("ui.versions.title")) }, onClick = { menu = false; go(Screen.Versions(cvId)) })
                DropdownMenuItem(text = { Text(env.t("ui.snapshots.title")) }, onClick = { menu = false; go(Screen.Snapshots(cvId)) })
            }
        }
    }, bottomBar = {
        Column(Modifier.fillMaxWidth().background(MaterialTheme.colorScheme.surface).navigationBarsPadding()) {
            Hairline()
            PrimaryButton(env.t("ui.export.title"), { go(Screen.Export(cvId)) },
                Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 8.dp).testTag("cv.editor.export"))
        }
    }) { pad ->
        Column(Modifier.padding(pad)) {
            // At large font scales the title needs the whole app-bar width. Keep live save status in its own line.
            if (denseBar) SaveBadge(save, Modifier.fillMaxWidth().padding(horizontal = 16.dp), dense = true)
            val tabs: @Composable () -> Unit = {
                listOf("ui.mode.write", "ui.mode.design", "ui.mode.check").forEachIndexed { i, k ->
                    Tab(tab == i, { if (tab != i) { tab = i; showPreview = false } }, Modifier.minTouch(), text = {
                        if (scrollTabs) Text(env.t(k), style = MaterialTheme.typography.titleSmall, maxLines = 1, softWrap = false)
                        else FitTitle(env.t(k), style = MaterialTheme.typography.titleSmall, heading = false)
                    })
                }
            }
            // A narrow equal-width tab row split words/Arabic letters at 2×. Scrollable tabs keep text intact.
            if (scrollTabs) ScrollableTabRow(tab, edgePadding = 0.dp) { tabs() } else TabRow(tab) { tabs() }
            if (tab != 2) {
                SecondaryButton(env.t(if (!showPreview) "ui.cv.quickPreview" else if (tab == 0) "ui.cv.backToWrite" else "ui.cv.backToDesign"),
                    { showPreview = !showPreview }, Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 4.dp).testTag("cv.editor.preview"))
            }
            if (tab != 2 && !showPreview) PageMeasure(vm, cvId)
            val previewPane: @Composable () -> Unit = {
                Column(Modifier.verticalScroll(rememberScrollState()).padding(LocalEnv.current.tokens.space("s3").dp)) {
                    Muted(env.t("ui.cv.quickPreviewNotice"), Modifier.padding(bottom = 8.dp))
                    FitPanel(vm, cvId)
                    val resolved = vm.resolved(cvId)
                    // A CV prints in one language. When its own language is empty and the other one holds the text, the
                    // page comes out blank with nothing to explain it, so the pane says why and offers the switch.
                    val otherLang = if (resolved.locale == "ar") "en" else "ar"
                    if (blankPage(resolved) && !blankPage(vm.resolvedInLocale(cvId, otherLang))) {
                        val ar = env.lang == "ar"
                        val name = { code: String -> if (code == "ar") "العربية" else "English" }
                        SectionCard(Modifier.padding(bottom = 8.dp)) {
                            Text(
                                if (ar) "السيرة دي متظبطة على ${name(resolved.locale)} وحقول ${name(resolved.locale)} فاضية."
                                else "This CV prints in ${name(resolved.locale)}, and its ${name(resolved.locale)} fields are empty.",
                                style = MaterialTheme.typography.bodyMedium,
                            )
                            Muted(
                                if (ar) "النص اللي كتبته موجود في حقول ${name(otherLang)}، عشان كده الصفحة بتطلع فاضية."
                                else "Your text is in the ${name(otherLang)} fields, so the page comes out blank.",
                            )
                            Text(
                                if (ar) "حوّل السيرة لـ${name(otherLang)}" else "Switch this CV to ${name(otherLang)}",
                                color = MaterialTheme.colorScheme.primary,
                                modifier = Modifier.minTouch().clickable { vm.edit(cvId) { Edit.setCvLocale(it, cvId, otherLang) } },
                            )
                        }
                    }
                    CvPreview(resolved)
                    val w = resolved.warnings
                    if (w.isNotEmpty()) Muted(env.t("ui.cv.warnings", w.size), Modifier.padding(top = 8.dp))
                }
            }
            when (tab) {
                0 -> if (showPreview) previewPane() else ContentTab(vm, cv, doc, go)
                1 -> if (showPreview) previewPane() else DesignTab(vm, cv)
                // Known finding/missing paths open the correct editor; unknown paths stay on the content tab.
                else -> CheckPanel(vm, cvId, { go(Screen.Ats(cvId)) }, { path ->
                    val target = cvFindingDestination(doc, cv, path)
                    if (target != null) go(target) else { tab = 0; showPreview = false }
                })
            }
        }
    }
}

@Composable private fun Modifier.minTouch(): Modifier = this.then(cv.app.minTouch())

/** A resolved CV that prints nothing: no name run with text and no sections. */
internal fun blankPage(r: cv.core.ResolvedCv) = r.header.name.none { it.text.isNotBlank() } && r.sections.isEmpty()

/** Look picker: the looks the bundled template declares (AppViewModel.lookFamilies), grouped by family with a small
 *  heading per family in declaration order. Six looks have actual default-style fictional PDF samples for the
 *  exact registered route and print language. Other looks keep the user's clearly labeled Compose sketch.
 *  The user's current custom layout is always separate from a sample. */
@Composable
internal fun LookPicker(vm: AppViewModel, cv: CvView) {
    val env = LocalEnv.current
    val tk = env.tokens
    val doc by vm.doc.collectAsState()
    val activeLabel = vm.strings.find(env.lang, "ui.template.${cv.templateId}")
    val resources = LocalContext.current.resources
    val route = VersionedResolver.route(cv)
    val atlasId = TemplateSample.atlas(route, cv.locale)
    val atlas = remember(resources, atlasId) {
        atlasId?.let { BitmapFactory.decodeResource(resources, it) }?.takeIf { it.width == 765 && it.height == 720 }
    }
    Column(Modifier.fillMaxWidth().selectableGroup()) {
        activeLabel?.let { Muted(env.t("ui.cv.templateSelected", it)) }
        Muted(env.t("ui.cv.templateAtsHint"), Modifier.padding(top = tk.space("s1").dp))
        if (blankPage(vm.resolved(cv.id))) {
            Muted(env.t("ui.cv.templateEmptyHint"), Modifier.padding(top = tk.space("s1").dp))
        }
        for ((family, looks) in vm.lookFamilies) {
            Muted(env.t("ui.template.family.$family"), Modifier.padding(top = tk.space("s2").dp, bottom = tk.space("s1").dp))
            Row(
                Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()),
                horizontalArrangement = Arrangement.spacedBy(tk.space("s2").dp),
            ) {
                for (look in looks) {
                    val selected = look == cv.templateId
                    val label = env.t("ui.template.$look")
                    val tile = TemplateSample.tile(look)
                    val sample = remember(atlas, tile) {
                        if (atlas != null && tile != null) Bitmap.createBitmap(atlas, (tile % 3) * 255, (tile / 3) * 360, 255, 360).asImageBitmap()
                        else null
                    }
                    val sourceLabel = env.t(if (sample != null) "ui.cv.templateRenderedSample" else "ui.cv.templateOwnSketch")
                    Column(
                        Modifier
                            .width(112.dp)
                            .clip(RoundedCornerShape(tk.radiusMd.dp))
                            .border(
                                2.dp,
                                if (selected) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.outlineVariant,
                                RoundedCornerShape(tk.radiusMd.dp),
                            )
                            .selectable(selected = selected, role = Role.RadioButton,
                                onClick = { if (!selected) vm.applyTemplate(cv.id, look) })
                            .semantics { contentDescription = "$label, $sourceLabel" }
                            .padding(tk.space("s1").dp),
                        horizontalAlignment = Alignment.CenterHorizontally,
                    ) {
                        // Do not speak the sample's fictional text or duplicate the user's CV per radio option.
                        Box(Modifier.fillMaxWidth().height(140.dp).background(env.colors.surface).clearAndSetSemantics { }) {
                            if (sample != null) Image(sample, contentDescription = null,
                                modifier = Modifier.fillMaxWidth().height(140.dp), contentScale = ContentScale.Fit)
                            else {
                                val resolved = remember(doc, look) { vm.resolvedAs(cv.id, look) }
                                CvPreview(resolved)
                            }
                        }
                        Text(label, style = MaterialTheme.typography.labelMedium, modifier = Modifier.padding(top = tk.space("s1").dp))
                        Text(sourceLabel, style = MaterialTheme.typography.labelSmall, color = env.colors.muted)
                        if (selected) Text(env.t("ui.cv.templateChosen"), color = env.colors.primary,
                            style = MaterialTheme.typography.labelSmall)
                    }
                }
            }
        }
        Muted(env.t("ui.cv.templateSketch"), Modifier.padding(top = tk.space("s2").dp))
    }
}

/**
 * The include control. It used to be an eye, which says "look at this" - but this column decides what goes into the
 * exported PDF, and an eye reads as a way to inspect something rather than as a setting. A switch says the state it is
 * in, and the row's label is struck through when the field is left out, so the excluded ones are visible at a glance
 * without reading every switch.
 */
@Composable
fun IncludeSwitch(shown: Boolean, label: String, onToggle: () -> Unit) {
    val env = LocalEnv.current
    val state = env.t(if (shown) "ui.cv.shown" else "ui.cv.hidden")
    Switch(
        checked = shown, onCheckedChange = { onToggle() },
        // An off switch at the theme's default grey reads as disabled, and a user can conclude the field cannot be
        // turned back on. The thumb and track stay at full contrast; the strike on the label carries "excluded".
        colors = androidx.compose.material3.SwitchDefaults.colors(
            uncheckedThumbColor = MaterialTheme.colorScheme.onSurface,
            uncheckedTrackColor = MaterialTheme.colorScheme.surfaceVariant,
            uncheckedBorderColor = MaterialTheme.colorScheme.outline,
        ),
        modifier = Modifier.semantics { contentDescription = "$label: $state" },
    )
}

/**
 * One personal-details row. The eye stays on the trailing edge at every font scale: it is the row's control, and a
 * control that drifts onto a line of its own reads as part of the next field. The name takes the width that is left and
 * wraps there; the "sensitive" note sits under the name rather than beside the eye, so it never competes with the name
 * for width and cannot push the name into a mid-word break ("Nation / ality").
 */
@Composable
private fun PersonalFieldRow(label: String, sensitive: Boolean, shown: Boolean, onToggle: () -> Unit) {
    val env = LocalEnv.current
    Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
        Column(Modifier.weight(1f).padding(vertical = 4.dp)) {
            // The mark says "sensitive" once per row and the card says what the mark means; five captions under five
            // rows were texture, not information, and cost about 120 px at the largest font.
            //
            // At the largest font scale a long label wraps, and the default line height left the second line sitting on
            // the first with the strike running between them: at 2x the row read as a rendering fault. The label gets a
            // line height that keeps two lines apart, and vertical padding so the strike of one line never touches the
            // other. The switch stays outside the column, pinned to the end, so a wrapped label never pushes it.
            // The mark is its own text with a real gap, not a bullet glued into the label string: a space or a
            // non-breaking space inside the string disappears at the bidi boundary, and the mark ended up touching the
            // word («•الصورة») at every scale, where it reads as part of the label rather than a mark before it.
            Row(verticalAlignment = Alignment.CenterVertically) {
                if (sensitive) {
                    Text(
                        "\u2022",
                        style = MaterialTheme.typography.bodyLarge,
                        modifier = Modifier.padding(end = 8.dp),
                    )
                }
                Text(
                    label,
                    style = MaterialTheme.typography.bodyLarge.copy(
                        lineHeight = MaterialTheme.typography.bodyLarge.fontSize * 1.4f,
                    ),
                    textDecoration = if (shown) null else TextDecoration.LineThrough,
                )
            }
        }
        IncludeSwitch(shown, label, onToggle)
    }
}

@Composable
private fun ContentTab(vm: AppViewModel, cv: CvView, doc: CvDocument, go: (Screen) -> Unit) {
    val env = LocalEnv.current
    val tk = env.tokens
    val id = cv.id
    val sorted = cv.sections.sortedBy { it.order }
    var expanded by remember { mutableStateOf<String?>(null) }
    ListPage(androidx.compose.foundation.layout.PaddingValues(0.dp)) {
        // The CV's headline, where it belongs: on the page, under the document's name in the bar. It is the role the CV
        // is written for, not the name of the document.
        doc.profile.personal.headline?.get(cv.locale)?.takeIf { it.isNotBlank() }?.let { headline ->
            item { Muted(headline) }
        }
        // personal details
        item {
            SectionCard {
                RowTitle(env.t("ui.profile.personal"))
                SecondaryButton(env.t("ui.cv.editPersonal"), { go(Screen.ProfilePersonalFromCv(cv.locale)) },
                    Modifier.fillMaxWidth().testTag("cv.editor.edit.personal"))
                Muted(env.t("ui.cv.sharedContentNotice"))
                Muted(env.t("ui.cv.includeHint"))
                Muted(env.t("ui.cv.sensitiveNote"))
                val p = doc.profile.personal
                val present = mapOf(
                    "email" to (p.email != null), "phone" to (p.phone != null), "city" to (p.city != null), "country" to (p.country != null),
                    "photo" to (p.photo != null), "birthDate" to (p.birthDate != null), "nationality" to (p.nationality != null),
                    "maritalStatus" to (p.maritalStatus != null), "militaryStatus" to (p.militaryStatus != null),
                    "drivingLicense" to (p.drivingLicense != null), "address" to (p.address != null),
                )
                for ((f, has) in present) if (has) {
                    val shown = Visibility.personalShown(cv, f)
                    PersonalFieldRow(env.t(if (f == "address") "ui.studio.addressJson" else "ui.field.$f"), f in SchemaInfo.sensitive, shown) {
                        vm.edit(id) { Edit.setFieldVisible(it, id, "personal.$f", !shown) }
                    }
                    if (f == "birthDate" && Visibility.personalShown(cv, f)) {
                        ChipRow(listOf("date", "year", "age").map { it to env.t("ui.cv.display.$it") }, cv.fields["personal.birthDate"]?.display ?: "date") { m ->
                            vm.edit(id) { Edit.setFieldDisplay(it, id, "personal.birthDate", m) }
                        }
                    }
                }
                for (link in p.links.filter { it.url.isNotBlank() }) {
                    val path = "personal.links.${link.id}"
                    val shown = Visibility.shown(cv,path)
                    PersonalFieldRow(link.url, false, shown) { vm.edit(id) { Edit.setFieldVisible(it,id,path,!shown) } }
                }
                Muted(env.t("ui.studio.headerNotice"))
            }
        }
        item { Muted(env.t("ui.cv.sectionsHint")) }
        // sections: drag handle (long press), up/down buttons for accessibility, eye toggle
        items(sorted, key = { it.id }) { s ->
            var rowH by remember { mutableStateOf(1) }
            var acc by remember { mutableStateOf(0f) }
            val name = s.titleOverride?.get(cv.locale) ?: if (s.kind == "custom") s.id else env.t("section.${s.kind}")
            SectionCard(Modifier.onSizeChanged { rowH = it.height.coerceAtLeast(1) }) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Icon(AppIcons.Drag, env.t("ui.cv.dragHandle"), Modifier.minTouch().pointerInput(s.id) {
                        detectDragGesturesAfterLongPress(
                            onDragStart = { acc = 0f },
                            onDrag = { change, amount ->
                                change.consume(); acc += amount.y
                                val h = rowH.toFloat()
                                if (acc > h) { vm.edit(id) { d -> Edit.moveSection(d, id, s.id, 1) }; acc -= h }
                                else if (acc < -h) { vm.edit(id) { d -> Edit.moveSection(d, id, s.id, -1) }; acc += h }
                            },
                        )
                    }.semantics { contentDescription = env.t("ui.cv.dragHandle") })
                    RowTitle(name, Modifier.weight(1f))
                }
                cvSectionDestination(cv, s)?.let { target ->
                    SecondaryButton(env.t("ui.cv.editSection", name), { go(target) },
                        Modifier.fillMaxWidth().testTag("cv.editor.edit.section.${s.id}"))
                }
                if (BuildConfig.DEBUG && BuildConfig.CV_VOICE_LAB && s.kind in setOf("experience","education") && cv.locale in setOf("ar","en")) {
                    SecondaryButton(if (env.lang=="ar") "أضف بالصوت" else "Add with voice",
                        { go(Screen.VoiceDraft(s.kind,cv.locale,cv.id,s.id)) }, Modifier.fillMaxWidth().testTag("cv.editor.voice.${s.id}"))
                }
                // The three controls get their own line. Sharing one row with the title squeezed it to a few characters
                // at 320dp and broke section names mid-word ("Summa ry", "Experie nce"), and at the largest system font
                // there was no width left at all. The title now has the full width, whatever the font scale.
                Row(verticalAlignment = Alignment.CenterVertically) {
                    AppIconButton(AppIcons.Up, env.t("ui.cv.moveUp", name), { vm.edit(id) { Edit.moveSection(it, id, s.id, -1) } })
                    AppIconButton(AppIcons.Down, env.t("ui.cv.moveDown", name), { vm.edit(id) { Edit.moveSection(it, id, s.id, 1) } })
                    IncludeSwitch(s.visible, name) { vm.edit(id) { Edit.setSectionVisible(it, id, s.id, !s.visible) } }
                }
                if (s.kind != "summary") {
                    SecondaryButton(env.t(if (expanded == s.id) "ui.cv.hideItems" else "ui.cv.showItems"), { expanded = if (expanded == s.id) null else s.id })
                }
                if (expanded == s.id) SectionItems(vm, cv, doc, s.id, s.kind)
            }
        }
    }
}

@Composable
private fun SectionItems(vm: AppViewModel, cv: CvView, doc: CvDocument, sectionId: String, kind: String) {
    val env = LocalEnv.current
    val id = cv.id
    val key = if (kind == "custom") "custom/$sectionId" else kind
    val ids = Edit.itemIds(doc, key)
    val sv = cv.sections.first { it.id == sectionId }
    val titleField = SchemaInfo.itemTitleField(kind)
    // section title override
    LabeledField(env.t("ui.cv.sectionTitle"), sv.titleOverride?.get(cv.locale) ?: "", { v -> vm.edit(id) { Edit.setSectionTitle(it, id, sectionId, cv.locale, v) } })
    for (iid in ids) {
        val item = doc.profile.items(kind).firstOrNull { it.id == iid } ?: doc.profile.custom[sectionId]?.firstOrNull { it.id == iid }
        val label = item?.lt(titleField)?.let { it[cv.locale] ?: it.values.firstOrNull() } ?: env.t("ui.profile.untitled")
        val inSel = sv.itemIds?.contains(iid) ?: true
        val itemPath = "$kind.$iid"
        val shown = inSel && Visibility.shown(cv, itemPath)
        Row(verticalAlignment = Alignment.CenterVertically) {
            Text(label, Modifier.weight(1f), textDecoration = if (shown) null else TextDecoration.LineThrough)
            IncludeSwitch(shown, label) {
                val wantShown = !shown
                // selection (itemIds) is the include list; the eye also clears a hidden flag
                vm.edit(id) { d0 ->
                    var d = d0
                    val all = Edit.itemIds(d, key)
                    val cur = sv.itemIds ?: all
                    val next = if (wantShown) (cur + iid).distinct().let { l -> all.filter { it in l } } else cur.filter { it != iid }
                    d = Edit.setSectionItems(d, id, sectionId, if (next.size == all.size) null else next)
                    Edit.setFieldVisible(d, id, itemPath, if (wantShown) null else null)
                }
            }
        }
        if (shown && item != null) {
            val supported = when (kind) {
                "experience" -> listOf("title","company","location")
                "education" -> listOf("degree","field","school","location","grade","details")
                "skills" -> listOf("name","group")
                "languages" -> listOf("name")
                "certifications" -> listOf("name","issuer","date")
                "courses" -> listOf("name","provider","date")
                "projects" -> listOf("name","description")
                "awards" -> listOf("name","issuer","date","details")
                "references" -> listOf("name")
                "custom" -> listOf("heading","body")
                else -> emptyList()
            }
            Column(Modifier.padding(start = 12.dp)) {
                for (field in supported) {
                    if (item.lt(field)?.values?.any { it.isNotBlank() } != true && item.date(field).isNullOrBlank()) continue
                    val path = "$itemPath.$field"; val on = Visibility.shown(cv,path)
                    val key = if (field == "group") "ui.skills.group" else "ui.field.$field"
                    PersonalFieldRow(env.t(key), false, on) { vm.edit(id) { Edit.setFieldVisible(it,id,path,!on) } }
                }
                if (kind in listOf("experience","education") && (!item.date("start").isNullOrBlank() || !item.date("end").isNullOrBlank())) {
                    for (field in listOf("start","end")) {
                        val path="$itemPath.$field"; val on=Visibility.shown(cv,path)
                        PersonalFieldRow(env.t("ui.field.$field"), false, on) {
                            vm.edit(id) { Edit.setFieldVisible(it,id,path,!on) }
                        }
                    }
                }
                if (item is Experience) for ((index,bullet) in item.bullets.withIndex()) {
                    val path="$itemPath.bullets.${bullet.id}"; val on=Visibility.shown(cv,path)
                    val label=env.t("ui.field.bullet")+" "+(index+1)
                    PersonalFieldRow(label,false,on) { vm.edit(id) { Edit.setFieldVisible(it,id,path,!on) } }
                }
                if (item is Certification && !item.url.isNullOrBlank() || item is Project && !item.url.isNullOrBlank()) {
                    val path="$itemPath.url"; val on=Visibility.shown(cv,path)
                    PersonalFieldRow(env.t("ui.studio.urlJson"),false,on) { vm.edit(id) { Edit.setFieldVisible(it,id,path,!on) } }
                }
            }
        }
        if (kind == "languages" && shown) {
            ChipRow(listOf("label", "cefr", "hidden").map { it to env.t("ui.cv.display.$it") }, if (!Visibility.shown(cv,"languages.$iid.level")) "hidden" else cv.fields["languages.$iid.level"]?.display ?: "label") { m ->
                vm.edit(id) { Edit.setFieldVisible(Edit.setFieldDisplay(it, id, "languages.$iid.level", m),id,"languages.$iid.level",m != "hidden") }
            }
        }
    }
}

@Composable
private fun DesignTab(vm: AppViewModel, cv: CvView) {
    val env = LocalEnv.current
    val tk = env.tokens
    val id = cv.id
    fun styleStr(k: String) = (cv.style?.get(k) as? JsonPrimitive)?.content
    val route = if (BuildConfig.CV_VERSIONED_EXPORT) VersionedResolver.route(cv) else null
    val selected = route as? LayoutVersion.Route.Selected
    val templateFirst = !BuildConfig.CV_VERSIONED_EXPORT || selected != null
    val templateCard: @Composable () -> Unit = { SectionCard {
        RowTitle(env.t("ui.cv.template"))
        LookPicker(vm, cv)
    } }
    val layoutCard: @Composable () -> Unit = { SectionCard {
        val ar = env.lang == "ar"
        var pending by remember(cv.id) { mutableStateOf<Pair<String,String>?>(null) }
        fun choose(v:String,variant:String) {
            if (selected?.let { it.version==v && it.variant==variant }==true) return
            if (cv.render!=null) pending=v to variant else vm.chooseLayout(id,v,variant)
        }
        RowTitle(env.t("ui.cv.layoutCompatibility"))
        Muted(env.t(if (selected == null) "ui.cv.layoutOriginHint" else "ui.cv.layoutPinnedHint"))
        // ATS v2 stays readable for existing pinned documents; never offer it to new or unresolved CVs.
        val options = buildList {
            add("native-legacy" to env.t("ui.cv.layoutAndroid"))
            add("web-legacy" to env.t("ui.cv.layoutWeb"))
            if (selected?.version=="ats-v2") add("ats-v2" to env.t("ui.cv.layoutOlderAts"))
            add("ats-v3" to env.t("ui.cv.layoutNewTest"))
        }
        ChipRow(options, selected?.version ?: "") { v ->
            choose(v, if(v=="native-legacy")"a" else selected?.variant?:"b")
        }
        if(selected==null) Muted(if((route as? LayoutVersion.Route.Blocked)?.reason=="unsupported-template")
            env.t("ui.cv.layoutNeedsTemplate") else env.t("ui.cv.layoutNeedsChoice"))
        else if(selected.version!="native-legacy") {
            RowTitle(env.t("ui.cv.layoutAppearance"))
            ChipRow(listOf("a" to env.t("ui.cv.layoutAppearanceA"), "b" to env.t("ui.cv.layoutAppearanceB")),selected.variant) { v -> choose(selected.version,v) }
        }
        pending?.let{(v,variant)->androidx.compose.material3.AlertDialog(
            onDismissRequest={pending=null},text={Text(if(ar)"سيُعاد حساب التصميم مع الاحتفاظ بالمحتوى." else "Recalculate the layout while keeping your CV content?")},
            confirmButton={androidx.compose.material3.TextButton(onClick={pending=null;vm.chooseLayout(id,v,variant)}){Text(if(ar)"متابعة" else "Continue")}},
            dismissButton={androidx.compose.material3.TextButton(onClick={pending=null}){Text(if(ar)"إلغاء" else "Cancel")}})
        }
    } }
    ListPage(androidx.compose.foundation.layout.PaddingValues(0.dp)) {
        if (templateFirst) item(key = "template") { templateCard() }
        if (BuildConfig.CV_VERSIONED_EXPORT) item(key = "layout-compatibility") { layoutCard() }
        if (!templateFirst) item(key = "template") { templateCard() }
        item { SectionCard {
            RowTitle(env.t("ui.cv.preset"))
            ChipRow(SchemaInfo.presets.map { it to env.t("ui.preset.$it") }, cv.preset ?: "custom") { v -> vm.edit(id) { Edit.setPreset(it, id, v) } }
            Muted(env.t("ui.cv.presetHint"))
        } }
        item { SectionCard {
            RowTitle(env.t("ui.cv.language"))
            ChipRow(vm.strings.locales.filter { it.tier <= 2 }.map { it.code to it.name!! }, cv.locale) { v -> vm.edit(id) { Edit.setCvLocale(it, id, v) } }
            Muted(env.t("ui.cv.languageHint"))
        } }
        item { SectionCard {
            RowTitle(env.t("ui.cv.page"))
            ChipRow(listOf("A4" to "A4", "Letter" to "Letter"), cv.page ?: "A4") { v -> vm.edit(id) { Edit.setPage(it, id, v) } }
            RowTitle(env.t("ui.cv.margins"))
            ChipRow(tk.marginsMm.keys.map { it to env.t("ui.margins.$it") }, styleStr("margins") ?: "normal") { v -> vm.edit(id) { Edit.setStyle(it, id, "margins", JsonPrimitive(v)) } }
            RowTitle(env.t("ui.cv.dateFormat"))
            ChipRow(listOf("MM/YYYY", "MMM YYYY", "YYYY").map { it to it }, styleStr("dateFormat") ?: "MMM YYYY") { v -> vm.edit(id) { Edit.setStyle(it, id, "dateFormat", JsonPrimitive(v)) } }
            RowTitle(env.t("ui.cv.digits"))
            ChipRow(listOf("latin" to "0123", "arabic-indic" to "٠١٢٣", "eastern-arabic-indic" to "۰۱۲۳"), styleStr("digits") ?: vm.strings.locales.firstOrNull { it.code == cv.locale }?.digits ?: "latin") { v ->
                vm.edit(id) { Edit.setStyle(it, id, "digits", JsonPrimitive(v)) }
            }
            RowTitle(env.t("ui.cv.fontSize"))
            // The same seven stops the web slider offers, 0.85 to 1.15 in 5% steps, as a slider for the same reason
            // the web uses one: seven chips at 320dp hid three of them behind a scroll, and a size control whose
            // range you cannot see is a control nobody uses.
            val sizeNow = (cv.style?.get("fontSizeScale") as? JsonPrimitive)?.content?.toDoubleOrNull() ?: 1.0
            Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                Slider(
                    value = sizeNow.toFloat(),
                    onValueChange = { v ->
                        val snapped = kotlin.math.round(v / 0.05) * 0.05
                        vm.edit(id) { Edit.setStyle(it, id, "fontSizeScale", JsonPrimitive(snapped)) }
                    },
                    valueRange = 0.85f..1.15f,
                    steps = 5,
                    modifier = Modifier.weight(1f),
                )
                Text(
                    "${kotlin.math.round(sizeNow * 100).toInt()}%",
                    style = MaterialTheme.typography.labelLarge,
                    modifier = Modifier.padding(start = env.tokens.space("s2").dp),
                )
            }
            RowTitle(env.t("ui.cv.photoShape"))
            ChipRow(listOf("round" to env.t("ui.cv.round"), "square" to env.t("ui.cv.square")), styleStr("photoShape") ?: "round") { v -> vm.edit(id) { Edit.setStyle(it, id, "photoShape", JsonPrimitive(v)) } }
        } }
        item { SectionCard {
            RowTitle(env.t("ui.cv.accent"))
            ChipRow(tk.accents.map { it to it }, styleStr("accent") ?: "#0F766E") { v -> vm.edit(id) { Edit.setStyle(it, id, "accent", JsonPrimitive(v)) } }
            RowTitle(env.t("ui.home.cvName"))
            LabeledField(env.t("ui.home.cvName"), cv.name, { v -> vm.edit(id) { Edit.renameCv(it, id, v) } })
        } }
    }
}
