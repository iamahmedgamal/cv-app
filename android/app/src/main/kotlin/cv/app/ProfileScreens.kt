package cv.app
import android.util.Base64
import cv.core.PhotoRef
import cv.core.PhotoShrink

import android.net.Uri
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.lazy.items
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.Delete
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import androidx.compose.material3.Text
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.TextButton
import androidx.compose.material3.LocalTextStyle
import androidx.compose.ui.text.style.TextDirection
import androidx.compose.material.icons.filled.Edit as EditIcon
import cv.core.CvDocument
import cv.core.Edit
import cv.core.FieldSpec
import cv.core.FieldType
import cv.core.SchemaInfo
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive

/** Reads item/personal values out of the document as JSON so one editor handles every section kind. */
private fun itemJson(d: CvDocument, key: String, id: String): JsonObject? {
    val j = cv.core.Codec.json.encodeToJsonElement(CvDocument.serializer(), d).jsonObject["profile"]!!.jsonObject
    val list = if (key.startsWith("custom/")) (j["custom"] as? JsonObject)?.get(key.removePrefix("custom/")) as? JsonArray else j[key] as? JsonArray
    return list?.firstOrNull { it.jsonObject["id"]?.jsonPrimitive?.content == id }?.jsonObject
}
private fun personalJson(d: CvDocument): JsonObject =
    cv.core.Codec.json.encodeToJsonElement(CvDocument.serializer(), d).jsonObject["profile"]!!.jsonObject["personal"]!!.jsonObject
private fun lt(o: JsonObject?, field: String, locale: String): String = ((o?.get(field) as? JsonObject)?.get(locale) as? JsonPrimitive)?.content ?: ""
private fun str(o: JsonObject?, field: String): String = (o?.get(field) as? JsonPrimitive)?.content ?: ""

/** Which dictionary domain suggests values for an item field. Suggestions only; the user taps one to use it. */
private fun suggestDomainFor(kind: String, field: String): String? = when ("$kind.$field") {
    "experience.title" -> "job-titles"; "education.school" -> "universities"; "education.degree" -> "degrees"
    "education.field" -> "majors"; "skills.name" -> "skills"; "languages.name" -> "languages"; else -> null
}

private fun profileWritingLocale(vm: AppViewModel, requested: String?): String =
    requested?.takeIf { code -> vm.strings.locales.any { it.code == code && it.tier <= 2 } } ?: vm.uiLang.value

@Composable
fun EditLangRow(vm: AppViewModel, current: String, onSelect: (String) -> Unit) {
    val env = LocalEnv.current
    Muted(env.t("ui.profile.writingIn"))
    ChipRow(vm.strings.locales.filter { it.tier <= 2 }.map { it.code to it.name!! }, current, onSelect)
}

@Composable
fun FieldEditor(
    spec: FieldSpec, textLocale: String, readLt: (String) -> String, readStr: () -> String,
    setLt: (String) -> Unit, setStr: (String) -> Unit, labelPrefix: String = "ui.field.", suggestDomain: String? = null,
) {
    val env = LocalEnv.current
    val label = env.t(spec.labelKey ?: (labelPrefix + spec.name))
    when (spec.type) {
        FieldType.LTEXT -> {
            val cur = readLt(textLocale)
            LabeledField(label, cur, setLt, multiline = spec.multiline)
            if (suggestDomain != null && cur.isNotBlank()) {
                val all = remember(cur, textLocale) { env.vm.dictionary.suggest(suggestDomain, cur, textLocale, 5) }
                val sug = all.filter { it.label != cur }
                if (sug.isNotEmpty()) { Muted(env.t("ui.suggest.label")); ChipRow(sug.map { it.label to it.label }, null, setLt) }
            }
        }
        FieldType.TEXT -> LabeledField(label, readStr(), setStr, ltr = true)
        FieldType.MONTH, FieldType.MONTH_OR_PRESENT -> LabeledField(label, readStr(), setStr, ltr = true,
            hint = env.t(if (spec.type == FieldType.MONTH_OR_PRESENT) "ui.field.monthHintPresent" else "ui.field.monthHint"))
        FieldType.ENUM -> {
            Muted(label)
            val opts = listOf("" to env.t("ui.common.none")) + spec.enumValues.map { it to enumLabel(env, spec.name, it) }
            ChipRow(opts, readStr(), setStr)
        }
    }
}

fun enumLabel(env: Env, field: String, v: String): String = when (field) {
    "maritalStatus" -> env.t("marital.$v"); "militaryStatus" -> env.t("military.$v")
    "level" -> env.t(if (v == "expert") "ui.level.expert" else "level.$v")
    "cefr" -> env.t("cefr.$v"); else -> v
}

@Composable
fun ProfileHub(vm: AppViewModel, go: (Screen) -> Unit, back: () -> Unit) {
    val env = LocalEnv.current
    val doc by vm.doc.collectAsState()
    val save by vm.saveState.collectAsState()
    Page(env.t("ui.profile.title"), back, actions = { SaveBadge(save) }) { pad ->
        ListPage(pad) {
            item { Muted(env.t("ui.profile.intro")) }
            // The chevron is what says the row opens. Without it nine cards carrying a number and no arrow read as a
            // summary of what you have, not as nine places to edit it.
            item { SectionCard { ClickRow({ go(Screen.ProfilePersonal) }) { RowTitle(env.t("ui.profile.personal"), Modifier.weight(1f)); Chevron() } } }
            item { SectionCard { ClickRow({ go(Screen.ProfileList("summary")) }) { RowTitle(env.t("section.summary"), Modifier.weight(1f)); Chevron() } } }
            val kinds = SchemaInfo.itemFields.keys.filter { it != "custom" }
            items(kinds) { k ->
                SectionCard {
                    ClickRow({ go(Screen.ProfileList(k)) }) {
                        RowTitle(env.t("section.$k"), Modifier.weight(1f))
                        Muted(doc.profile.items(k).size.toString())
                        Chevron()
                    }
                }
            }
            for (cid in doc.profile.custom.keys) item(key = "c$cid") {
                SectionCard { ClickRow({ go(Screen.ProfileList("custom/$cid")) }) {
                    RowTitle(doc.cvs.firstNotNullOfOrNull { cv -> cv.sections.firstOrNull { it.id == cid }?.titleOverride?.values?.firstOrNull() } ?: cid, Modifier.weight(1f))
                    Muted(doc.profile.custom[cid]!!.size.toString())
                    Chevron()
                } }
            }
        }
    }
}

@Composable
fun PersonalEditor(vm: AppViewModel, back: () -> Unit, initialLocale: String? = null) {
    val env = LocalEnv.current
    val doc by vm.doc.collectAsState()
    val save by vm.saveState.collectAsState()
    var loc by rememberSaveable(initialLocale) { mutableStateOf(profileWritingLocale(vm, initialLocale)) }
    val p = personalJson(doc)
    var linkEditorOpen by rememberSaveable { mutableStateOf(false) }
    var editingLinkId by rememberSaveable { mutableStateOf<String?>(null) }
    var linkDraft by rememberSaveable { mutableStateOf("") }
    var deletingLinkId by rememberSaveable { mutableStateOf<String?>(null) }
    val ctx = LocalContext.current
    val pick = rememberLauncherForActivityResult(ActivityResultContracts.PickVisualMedia()) { uri: Uri? ->
        if (uri != null) {
            val bytes = ctx.contentResolver.openInputStream(uri)?.use { it.readBytes() }
            if (bytes != null && bytes.size < 8_000_000) {
                // The photo goes into the document as a data: URL, which is the shape the web app writes, so a CV keeps
                // its photo whichever client opens it. Photos saved earlier as blob: references are still read.
                val ref = PhotoRef.dataUrl("jpeg", Base64.encodeToString(downscale(bytes), Base64.NO_WRAP))
                vm.edit(null) { Edit.setPersonalString(it, "photo", ref) }
            }
        }
    }
    Page(env.t("ui.profile.personal"), back, actions = { SaveBadge(save) }) { pad ->
        ListPage(pad) {
            if (initialLocale != null) item { Muted(env.t("ui.profile.intro")) }
            item { EditLangRow(vm, loc) { loc = it } }
            item {
                SectionCard {
                    for (spec in SchemaInfo.personalFields) {
                        FieldEditor(spec, loc, { l -> lt(p, spec.name, l) }, { str(p, spec.name) },
                            { v -> vm.edit(null) { Edit.setPersonalText(it, spec.name, loc, v) } },
                            { v -> vm.edit(null) { Edit.setPersonalString(it, spec.name, v) } })
                    }
                    Muted(env.t("ui.profile.sensitiveHint"))
                }
            }
            item {
                SectionCard {
                    RowTitle(env.t("ui.profile.links"))
                    Muted(env.t("ui.profile.linksHint"))
                    for (link in doc.profile.personal.links) {
                        androidx.compose.runtime.key(link.id) {
                            Hairline()
                            Row(verticalAlignment = Alignment.CenterVertically) {
                                Text(link.url.ifBlank { env.t("ui.profile.untitled") },
                                    modifier = Modifier.weight(1f),
                                    style = LocalTextStyle.current.copy(textDirection = TextDirection.Ltr))
                                AppIconButton(Icons.Default.EditIcon, env.t("ui.common.edit"), {
                                    editingLinkId = link.id
                                    linkDraft = link.url
                                    linkEditorOpen = true
                                })
                                AppIconButton(Icons.Default.Delete, env.t("ui.common.delete"), { deletingLinkId = link.id })
                            }
                        }
                    }
                    SecondaryButton(env.t("ui.common.add"), {
                        editingLinkId = null
                        linkDraft = ""
                        linkEditorOpen = true
                    }, Modifier.fillMaxWidth())
                }
            }
            item {
                SectionCard {
                    RowTitle(env.t("ui.field.photo"))
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        SecondaryButton(env.t("ui.profile.choosePhoto"), { pick.launch(PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly)) })
                        if (str(p, "photo").isNotEmpty()) SecondaryButton(env.t("ui.profile.removePhoto"), { vm.edit(null) { Edit.setPersonalString(it, "photo", null) } })
                    }
                }
            }
        }
    }
    if (linkEditorOpen) {
        AlertDialog(
            onDismissRequest = { linkEditorOpen = false },
            title = { Text(env.t("ui.profile.links")) },
            text = { LabeledField(env.t("ui.profile.linkUrl"), linkDraft, { linkDraft = it }, ltr = true) },
            confirmButton = {
                TextButton(enabled = linkDraft.isNotBlank(), onClick = {
                    val id = editingLinkId
                    val value = linkDraft
                    vm.edit(null) { d -> if (id == null) Edit.addPersonalLink(d, value) else Edit.setPersonalLink(d, id, value) }
                    linkEditorOpen = false
                }) { Text(env.t("ui.common.save")) }
            },
            dismissButton = { TextButton(onClick = { linkEditorOpen = false }) { Text(env.t("ui.common.cancel")) } },
        )
    }
    deletingLinkId?.let { id ->
        AlertDialog(
            onDismissRequest = { deletingLinkId = null },
            title = { Text(env.t("ui.common.delete")) },
            text = { Text(env.t("ui.profile.linkDeleteConfirm")) },
            confirmButton = {
                TextButton(onClick = { vm.edit(null) { Edit.removePersonalLink(it, id) }; deletingLinkId = null }) {
                    Text(env.t("ui.common.delete"))
                }
            },
            dismissButton = { TextButton(onClick = { deletingLinkId = null }) { Text(env.t("ui.common.cancel")) } },
        )
    }
}

/** Decode, scale to the shared target size (PhotoShrink: 640 px on the long side) and re-encode JPEG so the document stays small. */
fun downscale(bytes: ByteArray): ByteArray {
    val bmp = android.graphics.BitmapFactory.decodeByteArray(bytes, 0, bytes.size) ?: return bytes
    val (tw, th) = PhotoShrink.target(bmp.width, bmp.height)
    val out = if (tw != bmp.width || th != bmp.height) android.graphics.Bitmap.createScaledBitmap(bmp, tw, th, true) else bmp
    val bos = java.io.ByteArrayOutputStream()
    out.compress(android.graphics.Bitmap.CompressFormat.JPEG, PhotoShrink.QUALITY, bos)
    return bos.toByteArray()
}


@Composable
fun ProfileList(vm: AppViewModel, key: String, go: (Screen) -> Unit, back: () -> Unit, initialLocale: String? = null) {
    val env = LocalEnv.current
    val doc by vm.doc.collectAsState()
    val save by vm.saveState.collectAsState()
    var loc by rememberSaveable(initialLocale) { mutableStateOf(profileWritingLocale(vm, initialLocale)) }
    val kind = if (key.startsWith("custom/")) "custom" else key
    val title = if (kind == "custom") env.t("ui.profile.customSection") else env.t("section.$kind")
    Page(title, back, actions = { SaveBadge(save) }) { pad ->
        ListPage(pad) {
            if (initialLocale != null) item { Muted(env.t("ui.profile.intro")) }
            item { EditLangRow(vm, loc) { loc = it } }
            if (kind == "summary") {
                item {
                    val s = doc.profile.summary?.get(loc) ?: ""
                    SectionCard {
                        LabeledField(env.t("section.summary"), s, { v -> vm.edit(null) { Edit.setSummary(it, loc, v) } }, multiline = true)
                        Muted(env.t("ui.profile.summaryHint"))
                    }
                }
            } else {
                val ids = Edit.itemIds(doc, key)
                items(ids, key = { it }) { id ->
                    val o = itemJson(doc, key, id)
                    val f = SchemaInfo.itemTitleField(kind)
                    val shown = lt(o, f, loc).ifEmpty { (o?.get(f) as? JsonObject)?.values?.firstOrNull()?.jsonPrimitive?.content ?: env.t("ui.profile.untitled") }
                    SectionCard { ClickRow({ go(Screen.ProfileItem(key, id, loc)) }) {
                        RowTitle(shown, Modifier.weight(1f)); Chevron()
                    } }
                }
                item { PrimaryButton(env.t("ui.profile.addItem"), {
                    var nid = ""; vm.edit(null) { d -> val (nd, i) = Edit.addItem(d, key); nid = i; nd }; go(Screen.ProfileItem(key, nid, loc))
                }, Modifier.fillMaxWidth()) }
                if(BuildConfig.DEBUG && BuildConfig.CV_VOICE_LAB && kind in setOf("experience","education") && loc in setOf("ar","en")) item {
                    SecondaryButton(if(env.lang=="ar") "مسودة بالصوت (تجربة محلية)" else "Voice draft (local lab)", { go(Screen.VoiceDraft(kind,loc)) },Modifier.fillMaxWidth())
                }
            }
        }
    }
}

@Composable
fun ItemEditor(vm: AppViewModel, key: String, id: String, back: () -> Unit, initialLocale: String? = null) {
    val env = LocalEnv.current
    val doc by vm.doc.collectAsState()
    val save by vm.saveState.collectAsState()
    var loc by rememberSaveable(initialLocale) { mutableStateOf(profileWritingLocale(vm, initialLocale)) }
    val kind = if (key.startsWith("custom/")) "custom" else key
    val o = itemJson(doc, key, id)
    Page(env.t(if (kind == "custom") "ui.profile.customSection" else "section.$kind"), back, actions = {
        SaveBadge(save)
        AppIconButton(Icons.Default.Delete, env.t("ui.common.delete"), { vm.edit(null) { Edit.removeItem(it, key, id) }; back() })
    }) { pad ->
        ListPage(pad) {
            if (initialLocale != null) item { Muted(env.t("ui.profile.intro")) }
            item { EditLangRow(vm, loc) { loc = it } }
            item {
                SectionCard {
                    for (spec in SchemaInfo.itemFields[kind].orEmpty()) {
                        FieldEditor(spec, loc, { l -> lt(o, spec.name, l) }, { str(o, spec.name) },
                            { v -> vm.edit(null) { Edit.setItemText(it, key, id, spec.name, loc, v) } },
                            { v -> vm.edit(null) { Edit.setItemString(it, key, id, spec.name, v) } },
                            suggestDomain = suggestDomainFor(kind, spec.name))
                    }
                }
            }
            if (kind == "experience") {
                val bullets = (o?.get("bullets") as? JsonArray)?.map { it.jsonObject } ?: emptyList()
                items(bullets, key = { it["id"]!!.jsonPrimitive.content }) { b ->
                    val bid = b["id"]!!.jsonPrimitive.content
                    SectionCard {
                        LabeledField(env.t("ui.field.bullet"), ((b["text"] as? JsonObject)?.get(loc) as? JsonPrimitive)?.content ?: "",
                            { v -> vm.edit(null) { Edit.setBulletText(it, id, bid, loc, v) } }, multiline = true)
                        SecondaryButton(env.t("ui.common.delete"), { vm.edit(null) { Edit.removeBullet(it, id, bid) } })
                    }
                }
                item { SecondaryButton(env.t("ui.profile.addBullet"), { vm.edit(null) { Edit.addBullet(it, id).first } }, Modifier.fillMaxWidth()) }
            }
        }
    }
}
