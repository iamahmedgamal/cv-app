package cv.app

import android.content.Intent
import android.net.Uri
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.Image
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.RowScope
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import androidx.core.content.FileProvider
import cv.core.AtsView
import cv.core.VersionedResolver
import cv.core.LayoutVersion
import cv.core.Docx
import cv.core.Edit
import androidx.compose.material3.MaterialTheme
import cv.core.JsonResumeExport
import cv.core.MarkdownExport
import cv.core.PdfEngine
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import cv.core.PdfOptions
import java.io.File
import java.text.DateFormat
import java.util.Date

/** Lane A's native engine plugs in here. Until it ships this is the fake (placeholder output, flagged in the UI). */
object Engines {
    var pdf: PdfEngine = app.cv.pdf.UnavailablePdfEngine("not initialised")
    /** A glyph probe, not a render: it must never be the reason a screen closes, so a native failure reads as "none". */
    fun uncovered(r: cv.core.ResolvedCv): List<String> = try {
        (pdf as? app.cv.pdf.TypstPdfEngine)?.uncovered(r) ?: emptyList()
    } catch (c: kotlinx.coroutines.CancellationException) { throw c } catch (t: Throwable) { emptyList() }
}

@Composable
fun UncoveredNote(chars: List<String>) {
    if (chars.isEmpty()) return
    Muted(LocalEnv.current.t("ui.export.missingGlyphs", "chars" to chars.joinToString(" ")))
}

@Composable
fun ExportScreen(vm: AppViewModel, cvId: String, back: () -> Unit) {
    val env = LocalEnv.current
    val ctx = LocalContext.current
    val doc by vm.doc.collectAsState()
    val cv = doc.cvs.firstOrNull { it.id == cvId } ?: run { back(); return }
    var msg by remember { mutableStateOf<String?>(null) }
    val scope = androidx.compose.runtime.rememberCoroutineScope()
    var pdfBusy by remember { mutableStateOf(false) }
    val fit by vm.fitOn.collectAsState()
    val measured by vm.measure.collectAsState()
    val checking=BuildConfig.CV_VERSIONED_EXPORT&&(measured[cvId]==null||measured[cvId] is AppViewModel.MeasureState.Busy)
    androidx.compose.runtime.LaunchedEffect(doc,fit) { if(BuildConfig.CV_VERSIONED_EXPORT)vm.measure(cvId) }
    fun omitted(reason:String?):String = if(reason=="legacy-layout") {
        if(env.lang=="ar")"هذا التصميم السابق لا يدعم الصورة." else "This previous layout has no photo slot."
    } else if(env.lang=="ar")"لم تُدرج الصورة حتى لا تزيد عدد الصفحات." else "Photo omitted to avoid adding a page."
    suspend fun result(resolved: cv.core.ResolvedCv,opts:PdfOptions) = withContext(Dispatchers.Default){Engines.pdf.renderPdf(resolved,opts)}
    fun opts()=PdfOptions(if(cvId in vm.fitOn.value)"auto"else"none",1)
    fun doneText(r:cv.core.PdfResult)=env.t("ui.export.saved")+(if(r.photoDropped)" · "+omitted(r.photoDroppedReason)else"")

    val fileName = (cv.name.ifBlank { "cv" }.replace(Regex("[^\\p{L}\\p{N}_-]+"), "_")) + ".pdf"
    val save = rememberLauncherForActivityResult(ActivityResultContracts.CreateDocument("application/pdf")) { uri: Uri? ->
        val r = vm.takePreparedPdf(cvId)
        if (uri == null) { pdfBusy=false }
        else if (r == null) { pdfBusy=false; msg=env.t("ui.export.failed") }
        else {
            pdfBusy=true
            scope.launch {
                try {
                    withContext(Dispatchers.IO){ DocumentOutput.write(ctx.contentResolver.openOutputStream(uri), r.pdf) }
                    msg=doneText(r)
                }catch(c:kotlinx.coroutines.CancellationException){throw c}catch(t:Throwable){msg=env.t("ui.export.failed")}
                finally{pdfBusy=false}
            }
        }
    }
    @Composable fun saver(mime: String, make: () -> String) = rememberLauncherForActivityResult(ActivityResultContracts.CreateDocument(mime)) { uri: Uri? ->
        if (uri != null) try {
            val bytes = make().toByteArray(Charsets.UTF_8)
            DocumentOutput.write(ctx.contentResolver.openOutputStream(uri), bytes); msg = env.t("ui.export.saved")
        } catch (c: kotlinx.coroutines.CancellationException) { throw c } catch (t: Throwable) { msg = env.t("ui.export.failed") }
    }
    val baseName = cv.name.ifBlank { "cv" }.replace(Regex("[^\\p{L}\\p{N}_-]+"), "_")
    val saveJson = saver("application/json") { JsonResumeExport.export(doc, cvId, cv.locale) }
    val saveMd = saver("text/markdown") { MarkdownExport.fromResolved(vm.resolved(cvId)) }
    // Plain text reads the resolved model, not a PDF, so it is the one file that survives a screener's extraction: the
    // PDF's text layer splits an Arabic lam-alef ligature into separate runs and stores العملاء as اءلالعم
    // (delivery/ARABIC-PDF-FINDING.md). AtsView is the same text the "what an ATS sees" screen already shows.
    val saveTxt = saver("text/plain") { AtsView.text(vm.resolved(cvId)) }
    // The .docx is the export a screening system reads: text stays text, so no Arabic word can be lost to a page's text
    // layer. Same resolved model as the PDF and the plain-text export, through cv.core.Docx.
    val saveDocx = rememberLauncherForActivityResult(ActivityResultContracts.CreateDocument("application/vnd.openxmlformats-officedocument.wordprocessingml.document")) { uri: Uri? ->
        if (uri != null) try {
            val r = vm.resolved(cvId)
            // The photo the page shows, when the CV has one: the same bytes the preview decodes. A photo the store cannot
            // read is left out rather than written as a broken part, so the file still opens.
            val photo = r.header.photo?.let { ref -> vm.photos.bytes(ref) }
            val bytes = Docx.write(r, photo)
            DocumentOutput.write(ctx.contentResolver.openOutputStream(uri), bytes); msg = env.t("ui.export.saved")
        } catch (c: kotlinx.coroutines.CancellationException) { throw c } catch (t: Throwable) { msg = env.t("ui.export.failed") }
    }
    Page(env.t("ui.export.title"), back) { pad ->
        ListPage(pad) {
            item { SectionCard {
                RowTitle(cv.name)
                val unavailable = Engines.pdf is app.cv.pdf.UnavailablePdfEngine
                if (unavailable) Muted(env.t("ui.export.engineUnavailable"))
                // A CV with no section resolves to a name and an email, and the engine drops the empty sections, so the file
                // that comes out is not a CV. Refuse the export and say what is missing instead of shipping it behind a
                // machine warning no user ever sees.
                val noSections = remember(doc) { vm.resolved(cvId).sections.isEmpty() }
                fun guard(go: () -> Unit) { if (noSections) msg = env.t("ui.export.needsSection") else go() }
                if (noSections) Muted(env.t("ui.export.needsSection"))
                val measurement=measured[cvId] as? AppViewModel.MeasureState.Done
                val selectedLayout = !BuildConfig.CV_VERSIONED_EXPORT || VersionedResolver.route(cv) is LayoutVersion.Route.Selected
                val pdfReady = PdfExportPreflight.canLaunch(!noSections, !unavailable, BuildConfig.CV_VERSIONED_EXPORT,
                    selectedLayout, measurement != null, pdfBusy || vm.hasPreparedPdf(cvId))
                if(checking)Muted(if(env.lang=="ar")"جارٍ تجهيز ملف PDF…" else "Preparing PDF…")
                (measured[cvId] as? AppViewModel.MeasureState.Unavailable)?.let{Muted(unavailablePdfLabel(env,it.why))}
                if (measured[cvId] is AppViewModel.MeasureState.Failed) Muted(env.t("ui.export.failed"))
                if(measurement?.photoDropped==true)Muted(omitted(measurement.photoDroppedReason))
                UncoveredNote(if(BuildConfig.CV_VERSIONED_EXPORT)measurement?.uncovered?:emptyList()else remember(doc) { Engines.uncovered(vm.resolved(cvId)) })
                // contracts 1.0.63: the PDF text layer carries the unmarked form (the renderer projects harakat out), so the
                // export says so whenever this CV carries marks. The model keeps them; only the delivered text layer differs.
                val hasMarks = remember(doc) {
                    vm.resolved(cvId).sections.any { sec -> sec.items.any { it.lines.any { ln -> ln.runs.any { r -> r.text.any { c -> c.code in 0x064B..0x065F || c.code == 0x0670 } } } } }
                }
                if (hasMarks && vm.resolved(cvId).style["layoutVersion"]?.let{(it as? kotlinx.serialization.json.JsonPrimitive)?.content}!="web-legacy") Muted(env.t("ui.export.marks"))
                PrimaryButton(env.t("ui.export.savePdf"), {
                    if (!pdfReady) return@PrimaryButton
                    val stamp=vm.pdfExportStamp(cvId)
                    val resolved=vm.resolved(cvId); val options=opts(); pdfBusy=true
                    scope.launch {
                        try {
                            val r=result(resolved,options)
                            if (!vm.stagePdf(stamp,r)) { msg=env.t("ui.export.failed"); pdfBusy=false }
                            else save.launch(fileName)
                        }catch(c:kotlinx.coroutines.CancellationException){vm.cancelPreparedPdf();pdfBusy=false;throw c}
                        catch(t:Throwable){vm.cancelPreparedPdf();pdfBusy=false;msg=env.t("ui.export.failed")}
                    }
                }, Modifier.fillMaxWidth(), enabled = pdfReady)
                SecondaryButton(env.t("ui.export.share"), {
                    if (noSections) { msg = env.t("ui.export.needsSection"); return@SecondaryButton }
                    if (unavailable) { msg = env.t("ui.export.engineUnavailable"); return@SecondaryButton }
                    if(!pdfReady)return@SecondaryButton
                    val resolved=vm.resolved(cvId);val options=opts();pdfBusy=true
                    scope.launch{
                        try{
                            val r=result(resolved,options)
                            val f=withContext(Dispatchers.IO){
                                val dir=File(ctx.cacheDir,"share/"+java.util.UUID.randomUUID()).apply{mkdirs()}
                                File(dir,fileName).apply{writeBytes(r.pdf)}
                            }
                            val uri=FileProvider.getUriForFile(ctx,ctx.packageName+".files",f)
                            val send=Intent(Intent.ACTION_SEND).apply{type="application/pdf";putExtra(Intent.EXTRA_STREAM,uri);addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)}
                            if(r.photoDropped)msg=omitted(r.photoDroppedReason)
                            ctx.startActivity(Intent.createChooser(send,env.t("ui.export.share")))
                        }catch(c:kotlinx.coroutines.CancellationException){throw c}catch(t:Throwable){msg=env.t("ui.export.failed")}
                        finally{pdfBusy=false}
                    }
                }, Modifier.fillMaxWidth(), enabled = pdfReady)
                val other = doc.cvs.firstOrNull { it.id != cvId && it.locale != cv.locale }
                if (other == null) Muted(env.t("ui.export.bothNeedTwo"))
                val otherHasSections = other?.let { remember(doc,it.id) { vm.resolved(it.id).sections.isNotEmpty() } } ?: false
                val pairReady = pdfReady && other != null && otherHasSections && (!BuildConfig.CV_VERSIONED_EXPORT || VersionedResolver.route(other) is LayoutVersion.Route.Selected)
                SecondaryButton(env.t("ui.export.bothLanguages"), {
                    if (!pairReady || other == null) return@SecondaryButton
                    val opts = PdfOptions(if (cvId in vm.fitOn.value) "auto" else "none", 1)
                    val a = vm.resolved(cvId); val b = vm.resolved(other.id)
                    pdfBusy=true
                    scope.launch {
                        try {
                            val out = withContext(Dispatchers.Default) { Engines.pdf.renderPair(linkedMapOf(cv.locale to a, other.locale to b), opts) }
                            val dir = File(ctx.cacheDir, "share/"+java.util.UUID.randomUUID()).apply { mkdirs() }
                            val uris = ArrayList<Uri>()
                            for ((loc, r) in out) {
                                val base = (if (loc == cv.locale) cv.name else other.name).ifBlank { "cv" }.replace(Regex("[^\\p{L}\\p{N}_-]+"), "_")
                                val f = File(dir, "$base-$loc.pdf").apply { writeBytes(r.pdf) }
                                uris.add(FileProvider.getUriForFile(ctx, ctx.packageName + ".files", f))
                            }
                            val send = Intent(Intent.ACTION_SEND_MULTIPLE).apply { type = "application/pdf"; putParcelableArrayListExtra(Intent.EXTRA_STREAM, uris); addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION) }
                            out.values.firstOrNull{it.photoDropped}?.let{msg=omitted(it.photoDroppedReason)}
                            ctx.startActivity(Intent.createChooser(send, env.t("ui.export.bothLanguages")))
                        } catch (c: kotlinx.coroutines.CancellationException) { throw c } catch (t: Throwable) { msg = env.t("ui.export.failed") }
                        finally{pdfBusy=false}
                    }
                }, Modifier.fillMaxWidth(), enabled = pairReady)
                SecondaryButton(env.t("ui.export.docx"), { guard { saveDocx.launch("$baseName.docx") } }, Modifier.fillMaxWidth(), enabled = !noSections)
                SecondaryButton(env.t("ui.export.markdown"), { guard { saveMd.launch("$baseName.md") } }, Modifier.fillMaxWidth(), enabled = !noSections)
                SecondaryButton(env.t("ui.export.jsonResume"), { guard { saveJson.launch("$baseName.json") } }, Modifier.fillMaxWidth(), enabled = !noSections)
                Muted(env.t("ui.studio.jsonNotice"))
                SecondaryButton(env.t("ui.export.text"), { guard { saveTxt.launch("$baseName.txt") } }, Modifier.fillMaxWidth(), enabled = !noSections)
                SecondaryButton(env.t("ui.export.copyText"), { guard {
                    val text = AtsView.text(vm.resolved(cvId))
                    (ctx.getSystemService(android.content.Context.CLIPBOARD_SERVICE) as android.content.ClipboardManager)
                        .setPrimaryClip(android.content.ClipData.newPlainText(env.t("ui.export.text"), text))
                    msg = env.t("ui.export.copied")
                } }, Modifier.fillMaxWidth(), enabled = !noSections)
                msg?.let { StatusText(it) }
            } }
        }
    }
}

// A timestamp a person reads at a glance: day first, month in words, digits in 0-9 even on an Arabic screen.
// The user's rule is day/month/year and never month-first, with Latin digits always; the platform default locale gave
// "Dec 6, 2026, 1:47 AM" on an Arabic screen, so the locale is passed explicitly and the digits are mapped back.
private fun stamp(millis: Long, lang: String, seconds: Boolean = false): String {
    val locale = java.util.Locale.forLanguageTag(lang)
    // The Arabic comma, not the Latin one: in an RTL line the Latin comma drifts to the wrong side of the year.
    val sep = if (lang.startsWith("ar")) "\u060C " else ", "
    val clock = if (seconds) "h:mm:ss a" else "h:mm a"
    val text = java.text.SimpleDateFormat("d MMMM yyyy" + sep + clock, locale).format(java.util.Date(millis))
    val b = StringBuilder(text.length)
    for (c in text) b.append(
        when {
            c in '\u0660'..'\u0669' -> '0' + (c - '\u0660')
            c in '\u06F0'..'\u06F9' -> '0' + (c - '\u06F0')
            else -> c
        }
    )
    return b.toString()
}

@Composable
fun VersionsScreen(vm: AppViewModel, cvId: String, back: () -> Unit) {
    val env = LocalEnv.current
    val tick by vm.versionsTick.collectAsState()
    val list = remember(tick) { vm.versions(cvId) }
    // Two versions saved in the same minute print the same date line and the same CV name, so the list reads as one card
    // repeated and only the position tells them apart. When any two share a minute, every card shows seconds, so the
    // list stays one kind of thing rather than mixing a precise card with an approximate one.
    val collision = remember(list) { list.groupBy { it.savedAtMillis / 60_000L }.any { it.value.size > 1 } }
    Page(env.t("ui.versions.title"), back) { pad ->
        ListPage(pad) {
            item { Muted(env.t("ui.versions.hint")) }
            if (list.isEmpty()) item { Muted(env.t("ui.versions.empty")) }
            itemsIndexed(list, key = { _, v -> v.id }) { index, v ->
                SectionCard {
                    RowTitle(stamp(v.savedAtMillis, env.lang, collision))
                    // Where this card sits in the list, counted from the newest, which is the top: the list comes back
                    // newest-first from the store, so the top card is always version 1. Two versions can print the
                    // same time to the second and the same CV name, so the position is the one thing that always tells
                    // them apart before the person presses Restore.
                    //
                    // The number is POSITION, not identity, and that is deliberate: it shifts when the oldest card
                    // ages out, so a number written down yesterday may point at a different card today. The stamp on
                    // the card is the identity, and it is right there above this line. The total is the number of
                    // cards actually held rather than the ten-version budget, because a CV holding conflict copies
                    // has more than ten.
                    Muted(env.t("ui.versions.ordinal", "i" to (index + 1), "n" to list.size))
                    // A version kept from a sync conflict is not a save the person made on this device; saying so is
                    // the difference between "a version was kept" and "the app kept something I cannot explain".
                    if (v.reason == "conflict") Muted(env.t("ui.versions.conflict"))
                    Muted(v.cv.name)
                    SecondaryButton(env.t("ui.versions.restore"), { vm.restoreVersion(cvId, v.id); back() })
                }
            }
        }
    }
}

@Composable
fun SettingsScreen(vm: AppViewModel, go: (Screen) -> Unit, back: () -> Unit) {
    val env = LocalEnv.current
    val lang by vm.uiLang.collectAsState()
    val theme by vm.theme.collectAsState()
    Page(env.t("ui.settings.title"), back) { pad ->
        ListPage(pad) {
            item { SectionCard {
                RowTitle(env.t("ui.settings.language"))
                ChipRow(vm.strings.uiLocales.map { c -> c to (vm.strings.locales.first { it.code == c }.name!!) }, lang) { vm.setUiLang(it) }
                RowTitle(env.t("ui.settings.theme"))
                ChipRow(listOf("system", "light", "dark").map { it to env.t("ui.theme.$it") }, theme) { vm.setTheme(it) }
            } }
            // Four destinations, one list, with the chevron every other row in the app has. As four separate cards each
            // holding one line they read as four labels: no chevron, no hint, nothing that says a tap goes anywhere.
            item { SectionCard {
                if (!BuildConfig.CV_OFFLINE_LAB || BuildConfig.CV_ONBOARDING_LAB) {
                    ClickRow({ go(Screen.Account) }) { RowTitle(env.t("ui.account.title"), Modifier.weight(1f)); Chevron() }
                    Hairline()
                }
                ClickRow({ go(Screen.Trash) }) { RowTitle(env.t("ui.trash.title"), Modifier.weight(1f)); Chevron() }
                Hairline()
                ClickRow({ go(Screen.Backup) }) { RowTitle(env.t("ui.backup.title"), Modifier.weight(1f)); Chevron() }
                Hairline()
                ClickRow({ go(Screen.FreeAiStudio) }) { RowTitle(if (env.lang == "ar") "مساعد CVLineo الذكي (مجاني)" else "CVLineo AI Studio (Free)", Modifier.weight(1f)); Chevron() }
                if (BuildConfig.CV_AI_POLICY_LAB) {
                    Hairline()
                    ClickRow({ go(Screen.AiPolicyLab) }) { RowTitle(if (env.lang == "ar") "معاينة رصيد الذكاء الاصطناعي (تجريبية)" else "AI credit preview (lab)", Modifier.weight(1f)); Chevron() }
                }
                Hairline()
                ClickRow({ go(Screen.Privacy) }) { RowTitle(env.t("ui.privacy.title"), Modifier.weight(1f)); Chevron() }
                Hairline()
                ClickRow({ go(Screen.About) }) { RowTitle(env.t("ui.about.title"), Modifier.weight(1f)); Chevron() }
            } }
        }
    }
}

@Composable
fun TextPage(titleKey: String, bodyKeys: List<String>, back: () -> Unit) {
    val env = LocalEnv.current
    Page(env.t(titleKey), back) { pad -> ListPage(pad) { items(bodyKeys) { SectionCard { Text(env.t(it)) } } } }
}

@Composable
fun BackupScreen(vm: AppViewModel, back: () -> Unit) {
    val env = LocalEnv.current
    val ctx = LocalContext.current
    var msg by remember { mutableStateOf<String?>(null) }
    val export = rememberLauncherForActivityResult(ActivityResultContracts.CreateDocument("application/json")) { uri: Uri? ->
        if (uri != null) try {
            val bytes = vm.backupText().toByteArray(Charsets.UTF_8)
            DocumentOutput.write(ctx.contentResolver.openOutputStream(uri), bytes); msg = env.t("ui.backup.exported")
        }
        catch (c: kotlinx.coroutines.CancellationException) { throw c } catch (t: Throwable) { msg = env.t("ui.export.failed") }
    }
    val scope = androidx.compose.runtime.rememberCoroutineScope()
    var stamp by remember { mutableStateOf<AppViewModel.BackupRestoreStamp?>(null) }
    var selected by remember { mutableStateOf<String?>(null) }
    var busy by remember { mutableStateOf(false) }
    fun local(en:String,ar:String)=if(env.lang=="ar")ar else en
    val import = rememberLauncherForActivityResult(ActivityResultContracts.OpenDocument()) { uri: Uri? ->
        val captured=stamp
        if(uri!=null && captured!=null) {
            busy=true
            scope.launch {
                selected=try {
                    kotlinx.coroutines.withContext(kotlinx.coroutines.Dispatchers.IO) {
                        ctx.contentResolver.openInputStream(uri)?.use { input ->
                            val bytes=java.io.ByteArrayOutputStream();val buf=ByteArray(16384);var n=0
                            while(input.read(buf).also{n=it}!=-1){
                                if(bytes.size()+n>64*1024*1024) throw java.io.IOException("too large")
                                bytes.write(buf,0,n)
                            }
                            bytes.toString("UTF-8")
                        }
                    }
                } catch(c:kotlinx.coroutines.CancellationException){throw c} catch(_:Exception){null}
                if(selected==null) msg=local("Cannot read this backup (missing, inaccessible or too large). Nothing was changed.","مش قادرين نقرأ النسخة (الملف مش متاح أو حجمه كبير). مفيش حاجة اتغيّرت.")
                busy=false
            }
        } else { stamp=null; if(uri!=null) msg=local("Restore session expired. Pick the file again.","جلسة الاسترجاع انتهت. اختار الملف من جديد.") }
    }
    selected?.let { text ->
        androidx.compose.material3.AlertDialog(
            onDismissRequest={selected=null;stamp=null},
            title={Text(local("Replace current CVs?","استبدال السير الحالية؟"))},
            text={Text(local("This replaces your current CV profile and versions and may sync those changes if sync is enabled. Export a current backup first if you want to keep both.","ده هيستبدل بيانات وسير وحفظ الإصدارات بالنسخة الاحتياطية، وممكن يزامن التغييرات لو المزامنة مفعّلة. صدّر نسخة من بياناتك الحالية الأول لو عايز تحتفظ بالاتنين."))},
            confirmButton={androidx.compose.material3.TextButton(onClick={
                val captured=stamp;selected=null;stamp=null
                if(captured==null){msg=local("Restore session expired. Pick the file again.","جلسة الاسترجاع انتهت. اختار الملف من جديد.")}
                else {busy=true;scope.launch {
                    val err=vm.restoreBackup(text,captured)
                    msg=when(err){
                        null -> env.t("ui.backup.restored")
                        "not_a_backup" -> env.t("import.error.notBackup")+" "+env.t("import.error.notBackup.action")
                        "stale" -> local("The account or document changed. Nothing was restored. Pick the backup again.","الحساب أو السيرة اتغيّروا. مفيش حاجة اتسترجعت. اختار النسخة من جديد.")
                        "storage_failed" -> local("Restore did not complete. Your previous data was kept.","الاسترجاع ما اكتملش. بياناتك القديمة محفوظة.")
                        "recovery_required" -> local("Storage recovery is required. Do not clear app data.","البيانات محتاجة استرجاع. ما تمسحش بيانات التطبيق.")
                        else -> env.t("ui.backup.error.$err")
                    };busy=false
                }}
            }){Text(env.t("ui.backup.restore"))}},
            dismissButton={androidx.compose.material3.TextButton(onClick={selected=null;stamp=null}){Text(env.t("ui.account.cancel"))}}
        )
    }
    Page(env.t("ui.backup.title"), back) { pad ->
        ListPage(pad) {
            item { SectionCard {
                Muted(env.t("ui.backup.hint"))
                Muted(env.t("ui.studio.backupPrivacy"))
                if(!busy) PrimaryButton(env.t("ui.backup.export"), { export.launch("CVLineo-backup.json") }, Modifier.fillMaxWidth())
                if(!busy) SecondaryButton(env.t("ui.backup.restore"), {
                    stamp=vm.backupRestoreStamp()
                    if(stamp!=null) import.launch(arrayOf("application/json", "text/plain", "*/*"))
                }, Modifier.fillMaxWidth())
                else StatusText(local("Preparing restore…","جاري تجهيز الاسترجاع…"))
                Muted(env.t("ui.backup.restoreWarning"))
                msg?.let { StatusText(it) }
            } }
        }
    }
}

@Composable
fun CoverListScreen(vm: AppViewModel, go: (Screen) -> Unit, back: () -> Unit) {
    val env = LocalEnv.current
    val list by vm.covers.collectAsState()
    Page(env.t("ui.cover.title"), back) { pad ->
        ListPage(pad) {
            item { Muted(env.t("ui.cover.hint")) }
            items(list, key = { it.id }) { c ->
                SectionCard { ClickRow({ go(Screen.CoverEdit(c.id)) }) {
                    Column(Modifier.weight(1f)) { RowTitle(c.title.ifBlank { env.t("ui.profile.untitled") }); Muted(c.body.take(60)) }
                } }
            }
            item { PrimaryButton(env.t("ui.cover.new"), { go(Screen.CoverEdit(vm.addCover(env.t("ui.cover.defaultTitle"), vm.uiLang.value))) }, Modifier.fillMaxWidth()) }
        }
    }
}

@Composable
fun CoverEditScreen(vm: AppViewModel, id: String, back: () -> Unit) {
    val env = LocalEnv.current
    val ctx = LocalContext.current
    val list by vm.covers.collectAsState()
    val c = list.firstOrNull { it.id == id } ?: run { back(); return }
    val doc by vm.doc.collectAsState()
    val eligible = doc.cvs.filter { it.locale == c.locale && c.locale in listOf("ar", "en") }
    var selected by remember(id, c.locale) { mutableStateOf<String?>(c.cvId?.takeIf { key -> eligible.any { it.id == key } }) }
    var role by remember(id, c.locale) { mutableStateOf("") }
    var company by remember(id, c.locale) { mutableStateOf("") }
    var includeSummary by remember(id, c.locale) { mutableStateOf(true) }
    var includeExample by remember(id, c.locale) { mutableStateOf(true) }
    var draft by remember(id, c.locale) { mutableStateOf<String?>(null) }
    var baseBody by remember(id, c.locale) { mutableStateOf<String?>(null) }
    var draftDoc by remember(id, c.locale) { mutableStateOf<cv.core.CvDocument?>(null) }
    var draftError by remember(id, c.locale) { mutableStateOf(false) }
    fun invalidate() { draft = null; baseBody = null; draftDoc = null; draftError = false }
    Page(env.t("ui.cover.title"), back) { pad ->
        ListPage(pad) {
            item { SectionCard {
                LabeledField(env.t("ui.cover.name"), c.title, { v -> vm.updateCover(id) { it.copy(title = v) } })
                Muted(env.t("ui.profile.writingIn"))
                ChipRow(vm.strings.locales.filter { it.tier <= 2 }.map { it.code to it.name!! }, c.locale) { v -> vm.updateCover(id) { it.copy(locale = v) } }
                LabeledField(env.t("ui.cover.body"), c.body, { v -> vm.updateCover(id) { it.copy(body = v) }; invalidate() }, multiline = true)
                RowTitle(env.t("ui.cover.localDraft"))
                Muted(env.t("ui.cover.localDraftHint"))
                if (eligible.isEmpty()) {
                    Muted(env.t("ui.cover.localDraftNoCv"))
                } else {
                    ChipRow(eligible.map { it.id to it.name }, selected.orEmpty()) { selected = it; invalidate() }
                    LabeledField(env.t("ui.cover.jobRole"), role, { role = it; invalidate() })
                    LabeledField(env.t("ui.cover.company"), company, { company = it; invalidate() })
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Text(env.t("ui.cover.includeSummary"), Modifier.weight(1f))
                        Switch(checked = includeSummary, onCheckedChange = { includeSummary = it; invalidate() })
                    }
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Text(env.t("ui.cover.includeExample"), Modifier.weight(1f))
                        Switch(checked = includeExample, onCheckedChange = { includeExample = it; invalidate() })
                    }
                    SecondaryButton(env.t("ui.cover.previewDraft"), {
                        val key = selected
                        if (key != null && eligible.any { it.id == key }) {
                            invalidate()
                            try {
                                val snapshot = vm.doc.value
                                val facts = cv.core.FactualCoverDraft.facts(vm.resolved(key))
                                if (snapshot == vm.doc.value) {
                                    draft = cv.core.FactualCoverDraft.draft(facts, c.locale, role, company, includeSummary, includeExample)
                                    baseBody = c.body; draftDoc = snapshot
                                } else draftError = true
                            } catch (_: Exception) { draftError = true }
                        }
                    }, Modifier.fillMaxWidth(), enabled = eligible.any { it.id == selected })
                    if (draftError) StatusText(env.t("ui.cover.draftUnavailable"), error = true)
                    draft?.let { proposal ->
                        RowTitle(env.t("ui.cover.before"))
                        Text(baseBody.orEmpty().ifBlank { env.t("ui.cover.emptyBody") })
                        RowTitle(env.t("ui.cover.after"))
                        Text(proposal)
                        val unchanged = c.body == baseBody && doc == draftDoc && selected != null
                        if (!unchanged) StatusText(env.t("ui.cover.draftChanged"), error = true)
                        PrimaryButton(env.t("ui.cover.applyDraft"), {
                            val now = vm.covers.value.firstOrNull { it.id == id }
                            if (now?.body == baseBody && now?.locale == c.locale && vm.doc.value == draftDoc && selected != null) {
                                vm.updateCover(id) { it.copy(body = proposal, cvId = selected) }
                                invalidate()
                            }
                        }, Modifier.fillMaxWidth(), enabled = unchanged)
                        SecondaryButton(env.t("ui.cover.discardDraft"), { invalidate() }, Modifier.fillMaxWidth())
                    }
                }
                SecondaryButton(env.t("ui.cover.share"), {
                    val send = Intent(Intent.ACTION_SEND).apply { type = "text/plain"; putExtra(Intent.EXTRA_TEXT, c.body) }
                    ctx.startActivity(Intent.createChooser(send, env.t("ui.cover.share")))
                }, Modifier.fillMaxWidth())
                DangerButton(env.t("ui.common.delete"), { vm.deleteCover(id); back() }, Modifier.fillMaxWidth())
            } }
        }
    }
}

@Composable
fun WebsiteScreen(vm: AppViewModel, back: () -> Unit) {
    val env = LocalEnv.current
    val ctx = LocalContext.current
    val addr = vm.settings.websiteAddress
    var websiteError by remember { mutableStateOf(false) }
    val qr = remember(addr) {
        val m = WebsiteLink.matrix(addr)
        val bmp = android.graphics.Bitmap.createBitmap(m.width, m.height, android.graphics.Bitmap.Config.ARGB_8888)
        for (x in 0 until m.width) for (y in 0 until m.height) bmp.setPixel(x, y, if (m.get(x, y)) 0xFF000000.toInt() else 0xFFFFFFFF.toInt())
        bmp.asImageBitmap()
    }
    Page(env.t("ui.website.title"), back) { pad ->
        ListPage(pad) {
            item { SectionCard {
                Text(env.t("ui.website.body"))
                RowTitle(addr)
                Image(qr, env.t("ui.website.qrLabel"), Modifier.size(200.dp))
                Muted(env.t("ui.studio.websitePrivacy"))
                PrimaryButton(env.t("ui.studio.openWebsite"), { websiteError = runCatching { ctx.startActivity(WebsiteLink.open(addr)) }.isFailure }, Modifier.fillMaxWidth())
                if (websiteError) StatusText(env.t("ui.studio.websiteOpenFailed"))
                SecondaryButton(env.t("ui.website.share"), {
                    ctx.startActivity(Intent.createChooser(WebsiteLink.share(addr), env.t("ui.website.share")))
                }, Modifier.fillMaxWidth())
            } }
        }
    }
}

private sealed interface ImportState {
    object Idle : ImportState
    object Busy : ImportState
    class Failed(val text: String) : ImportState
    class Review(val x: cv.core.Imported) : ImportState
}

/** Picks the importer by file content, never by trusting the extension alone. */
private fun importBytes(ctx: android.content.Context, bytes: ByteArray): cv.core.Imported {
    fun starts(s: String) = bytes.size >= s.length && String(bytes, 0, s.length, Charsets.ISO_8859_1) == s
    return when {
        starts("%PDF") -> importPdfBytes(ctx, bytes) // lane D's extractPdfLines: text arrives cleaned
        starts("PK") -> {
            val names = ArrayList<String>()
            java.util.zip.ZipInputStream(java.io.ByteArrayInputStream(bytes)).use { z -> var e = z.nextEntry; while (e != null) { names.add(e.name); e = z.nextEntry } }
            if (names.any { it == "word/document.xml" }) cv.core.ImportPipeline.fromDocx(bytes) else cv.core.ImportPipeline.fromLinkedInZip(bytes)
        }
        else -> {
            val t = bytes.toString(Charsets.UTF_8).trimStart('\uFEFF', ' ', '\n', '\r', '\t')
            if (t.startsWith("{") || t.startsWith("[")) cv.core.ImportPipeline.fromJson(t) else cv.core.ImportPipeline.fromText(t)
        }
    }
}

@Composable
fun ImportScreen(vm: AppViewModel, go: (Screen) -> Unit, back: () -> Unit) {
    val env = LocalEnv.current
    val ctx = LocalContext.current
    val scope = androidx.compose.runtime.rememberCoroutineScope()
    var st by remember { mutableStateOf<ImportState>(ImportState.Idle) }
    fun fail(e: Throwable): ImportState.Failed {
        val code = (e as? app.cvbuilder.importer.ImportError)?.code ?: "unknown"
        val (k, ak) = cv.core.ImportPipeline.messageKeys(code)
        return ImportState.Failed(env.t(k) + " " + env.t(ak))
    }
    val pick = rememberLauncherForActivityResult(ActivityResultContracts.OpenDocument()) { uri: Uri? ->
        if (uri == null) return@rememberLauncherForActivityResult
        st = ImportState.Busy
        scope.launch {
            st = try {
                val bytes = withContext(Dispatchers.IO) { ctx.contentResolver.openInputStream(uri)!!.use { it.readBytes() } }
                ImportState.Review(withContext(Dispatchers.Default) { importBytes(ctx, bytes) })
            } catch (e: Throwable) { fail(e) }
        }
    }
    Page(env.t("ui.import.title"), back) { pad ->
        ListPage(pad) {
            when (val s = st) {
                is ImportState.Review -> {
                    val x = s.x; val p = x.profile
                    item { SectionCard {
                        RowTitle(env.t("ui.imp.title"))
                        Muted(env.t("ui.import.source.${x.source}"))
                        Muted(env.t("ui.imp.fields"))
                        @Composable fun line(label: String, v: String?) { if (!v.isNullOrBlank()) { Text("$label: $v") } }
                        val loc = x.locale
                        fun lt(m: Map<String, String>?) = m?.get(loc) ?: m?.get("und") ?: m?.values?.firstOrNull()
                        line(env.t("ui.field.fullName"), lt(p.personal.fullName)); line(env.t("ui.field.headline"), lt(p.personal.headline))
                        line(env.t("ui.field.email"), p.personal.email); line(env.t("ui.field.phone"), p.personal.phone)
                        for ((k, n) in listOf("experience" to p.experience.size, "education" to p.education.size, "skills" to p.skills.size, "languages" to p.languages.size,
                            "certifications" to p.certifications.size, "projects" to p.projects.size, "awards" to p.awards.size, "references" to p.references.size)) if (n > 0) Text("${env.t("section.$k")}: $n")
                        if (x.lowConfidence.isNotEmpty()) { Muted(env.t("ui.imp.check")); Muted(x.lowConfidence.joinToString(", ")) }
                        for ((sec, n) in x.skipped) Muted(env.t("ui.import.skippedSection", "section" to env.t("ui.import.skipped.$sec"), "count" to n))
                        val cur = vm.doc.collectAsState().value.profile
                        val hasContent = cur.personal.fullName.values.any { it.isNotBlank() } || !cur.personal.email.isNullOrBlank() ||
                            listOf(cur.experience, cur.education, cur.skills, cur.languages, cur.certifications, cur.projects, cur.awards, cur.references).any { it.isNotEmpty() }
                        var confirm by remember { mutableStateOf(false) }
                        fun accept() {
                            // version of every CV first, so the current profile stays recoverable; the edit itself is also one undo step
                            vm.doc.value.cvs.forEach { vm.snapshotNow(it.id) }
                            val l = if (vm.strings.locales.any { it.code == x.locale }) x.locale else "en"
                            var newId = ""
                            vm.edit(null) { d -> val (nd, i) = Edit.addCv(d.copy(profile = p), p.personal.fullName.let { m -> m[l] ?: m.values.firstOrNull() }.orEmpty().ifBlank { env.t("ui.home.firstCvName") }, l); newId = i; vm.pinNewNativeLayout(nd,i) }
                            go(Screen.CvEditor(newId))
                        }
                        if (confirm) androidx.compose.material3.AlertDialog(
                            onDismissRequest = { confirm = false },
                            title = { Text(env.t("ui.import.replaceTitle")) }, text = { Text(env.t("ui.import.replaceBody")) },
                            confirmButton = { androidx.compose.material3.TextButton({ confirm = false; accept() }) { Text(env.t("ui.import.replace")) } },
                            // keep current: only closes the dialog; the parsed import stays on screen, nothing replaced
                            dismissButton = { androidx.compose.material3.TextButton({ confirm = false }) { Text(env.t("ui.import.keepCurrent")) } },
                        )
                        PrimaryButton(env.t("ui.imp.accept"), { if (hasContent) confirm = true else accept() }, Modifier.fillMaxWidth())
                        SecondaryButton(env.t("ui.common.cancel"), { st = ImportState.Idle }, Modifier.fillMaxWidth())
                    } }
                }
                else -> item { SectionCard {
                    Muted(env.t("ui.import.privacy"))
                    if (s is ImportState.Busy) Muted("\u2026")
                    if (s is ImportState.Failed) StatusText(s.text, error = true)
                    PrimaryButton(env.t("ui.import.filePick"), { if (s !is ImportState.Busy) pick.launch(arrayOf("application/pdf", "application/vnd.openxmlformats-officedocument.wordprocessingml.document", "application/json", "text/plain", "application/zip", "*/*")) }, Modifier.fillMaxWidth())
                    SecondaryButton(env.t("ui.import.restore"), { go(Screen.Backup) }, Modifier.fillMaxWidth())
                } }
            }
        }
    }
}

@Composable
fun AtsScreen(vm: AppViewModel, cvId: String, back: () -> Unit) {
    val env = LocalEnv.current
    val doc by vm.doc.collectAsState()
    val text = remember(doc) { AtsView.text(vm.resolved(cvId)) }
    Page(env.t("ui.ats.title"), back) { pad ->
        ListPage(pad) {
            item { SectionCard {
                Muted(env.t("ui.ats.d")); Muted(env.t("ui.ats.note"))
                val loc = vm.doc.value.cvs.firstOrNull { it.id == cvId }?.locale
                if (loc != null && vm.dirOf(loc) == "rtl") Muted(env.t("ui.ats.arNote"))
                Muted(env.t("ui.ats.col") + " \u00B7 " + env.t("ui.ats.ok"))
                androidx.compose.foundation.text.selection.SelectionContainer { Text(text) }
            } }
        }
    }
}

@Composable
fun SnapshotsScreen(vm: AppViewModel, cvId: String, back: () -> Unit) {
    val env = LocalEnv.current
    val all by vm.snapshots.collectAsState()
    val list = all.filter { it.cvId == cvId }.sortedByDescending { it.savedAtMillis }
    var name by remember { mutableStateOf("") }
    Page(env.t("ui.snapshots.title"), back) { pad ->
        ListPage(pad) {
            item { SectionCard {
                LabeledField(env.t("ui.snapshots.namePlaceholder"), name, { name = it })
                PrimaryButton(env.t("ui.snapshots.take"), { vm.takeSnapshot(cvId, name); name = "" }, Modifier.fillMaxWidth(), enabled = name.isNotBlank())
            } }
            if (list.isEmpty()) item { Muted(env.t("ui.snapshots.empty")) }
            items(list, key = { it.id }) { s ->
                SectionCard {
                    RowTitle(s.name)
                    Muted(stamp(s.savedAtMillis, env.lang))
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        SecondaryButton(env.t("ui.versions.restore"), { vm.restoreSnapshot(s.id); back() }, Modifier.weight(1f))
                        SecondaryButton(env.t("ui.common.delete"), { vm.deleteSnapshot(s.id) }, Modifier.weight(1f))
                    }
                }
            }
        }
    }
}

@Composable
fun TrashScreen(vm: AppViewModel, back: () -> Unit) {
    val env = LocalEnv.current
    val all by vm.trash.collectAsState()
    val list = all.sortedByDescending { it.deletedAt }
    Page(env.t("ui.trash.title"), back) { pad ->
        ListPage(pad) {
            item { Muted(env.t("ui.trash.note", "days" to 30)) }
            if (list.isEmpty()) item { Muted(env.t("ui.trash.empty")) }
            items(list, key = { it.id }) { e ->
                SectionCard {
                    RowTitle(e.cv.name)
                    Muted(stamp(e.deletedAt, env.lang))
                    SecondaryButton(env.t("ui.trash.restore"), { vm.restoreFromTrash(e.id) }, Modifier.fillMaxWidth())
                }
            }
        }
    }
}
