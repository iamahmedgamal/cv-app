package cv.app

import android.Manifest
import android.content.pm.PackageManager
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.selection.toggleable
import androidx.compose.material3.Checkbox
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalLifecycleOwner
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.unit.dp
import androidx.core.content.ContextCompat
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import cv.core.Edit

/** Offline debug QA only: guided capture, editable transcript, explicit field assignment and final review.
 * No saved instance state for uncommitted text, no provider/credit claim, no inference or background capture. */
@Composable internal fun VoiceDraftScreen(vm:AppViewModel,kind:String,initialLocale:String?,back:()->Unit){
    val env=LocalEnv.current;val ar=env.lang=="ar"
    fun t(a:String,b:String)=if(ar)a else b
    if(!BuildConfig.DEBUG||!BuildConfig.CV_VOICE_LAB||kind !in VoiceDraftRules.textFields){
        Page(t("ميزة غير متاحة","Feature unavailable"),back){pad->ListPage(pad){item{Muted(t("التجربة غير مفعلة.","This review is not enabled."))}}};return
    }
    val ctx=LocalContext.current;val lifecycle=LocalLifecycleOwner.current.lifecycle
    val fields=VoiceDraftRules.fields(kind)
    var locale by remember{mutableStateOf(if(initialLocale=="ar"||initialLocale==null&&ar)"ar" else "en")}
    var target by remember{mutableStateOf(fields.first())}
    var values by remember{mutableStateOf<Map<String,String>>(emptyMap())}
    var transcript by remember{mutableStateOf("")}
    var confirmed by remember{mutableStateOf(false)}
    var message by remember{mutableStateOf("")}
    var state by remember{mutableStateOf(OnDeviceVoiceCapture.State.IDLE)}
    var permissionPending by remember{mutableStateOf(false)}
    val recognizer=remember(ctx){OnDeviceVoiceCapture(ctx,{state=it},{transcript=it;confirmed=false;message=""})}
    val captureActive=state==OnDeviceVoiceCapture.State.LISTENING||state==OnDeviceVoiceCapture.State.FINISHING
    val available=remember(ctx){recognizer.available()}
    DisposableEffect(lifecycle,recognizer){
        val observer=LifecycleEventObserver{_,event->if(event==Lifecycle.Event.ON_STOP)recognizer.cancel()}
        lifecycle.addObserver(observer)
        onDispose{lifecycle.removeObserver(observer);recognizer.cancel()}
    }
    fun speechTag()=if(locale=="ar")"ar-EG" else "en-US"
    val permission=rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()){allowed->
        if(permissionPending){permissionPending=false;if(allowed)recognizer.start(speechTag()) else state=OnDeviceVoiceCapture.State.PERMISSION}
    }
    fun label(field:String)=when(field){
        "title"->t("المسمى الوظيفي","Job title");"company"->t("الشركة","Company");"location"->t("الموقع","Location");"school"->t("الجامعة / المؤسسة","School / institution");"degree"->t("الدرجة العلمية","Degree");"field"->t("التخصص","Field of study");"grade"->t("التقدير","Grade");"details"->t("تفاصيل التعليم","Education details");"bullets"->t("الإنجازات والمسؤوليات (كل نقطة في سطر)","Achievements and duties (one per line)");"start"->t("البداية (YYYY-MM)","Start (YYYY-MM)");"end"->t("النهاية (YYYY-MM أو حاليًا)","End (YYYY-MM or present)");else->t("حقل غير معروف","Unknown field")
    }
    val issues=VoiceDraftRules.issues(kind,locale,values)
    val status=when(state){
        OnDeviceVoiceCapture.State.IDLE->""
        OnDeviceVoiceCapture.State.LISTENING->t("الميكروفون مفتوح الآن؛ حد أقصى 30 ثانية.","Microphone is listening; maximum 30 seconds.")
        OnDeviceVoiceCapture.State.FINISHING->t("بنجهز النص…","Finishing transcript…")
        OnDeviceVoiceCapture.State.UNAVAILABLE->t("التعرف المحلي مش متاح على الجهاز. اكتب أو الصق النص.","On-device recognition is unavailable. Type or paste the text.")
        OnDeviceVoiceCapture.State.PERMISSION->t("صلاحية الميكروفون غير متاحة. تقدر تستخدم الكتابة.","Microphone permission is unavailable. You can type instead.")
        OnDeviceVoiceCapture.State.NO_MATCH->t("ملقيناش كلام واضح. اكتب أو جرّب جملة أقصر.","No clear speech. Type or try a shorter phrase.")
        OnDeviceVoiceCapture.State.LANGUAGE->t("اللغة أو نموذجها المحلي مش متاح. استخدم الكتابة؛ مفيش تحويل تلقائي للسحابة.","This language or offline model is unavailable. Type instead; no cloud fallback.")
        OnDeviceVoiceCapture.State.FAILED->t("التعرف لم يكتمل أو النص طويل. راجع الصلاحية والنموذج المحلي أو اكتب.","Recognition failed or was too long. Check the offline model or type.")
        OnDeviceVoiceCapture.State.TIMEOUT->t("انتهت المهلة؛ الميكروفون اتقفل. استخدم الكتابة أو جرّب جملة أقصر.","Timed out; microphone closed. Type or try a shorter phrase.")
    }
    Page(t("مسودة بالصوت","Voice draft"),back){pad->ListPage(pad){
        item{SectionCard{
            RowTitle(t("احكي بنفسك، وراجع كل معلومة","Speak, then verify every fact"))
            Muted(t("تجربة محلية فقط. لا اشتراك أو خصم رصيد. لا نسجل الصوت أو نرسله من التطبيق. خدمة التعرف على الجهاز ونموذج اللغة مطلوبان؛ قد تحتاج تثبيت النموذج من إعدادات الجهاز مسبقًا. تقدر تكتب أو تلصق من غير ميكروفون.","Local review only. No subscription or credit charge. The app does not record or upload audio. An on-device recognition service and installed language model are needed; installing a model in system settings may require network. You can type or paste instead."))
            ChipRow(listOf("ar" to "العربية (ar-EG)","en" to "English (en-US)"),locale){choice->if(!captureActive&&!permissionPending&&values.values.all{it.isBlank()}&&transcript.isBlank()){locale=choice;confirmed=false;message=""}else if(choice!=locale)message=t("راجع أو امسح المسودة قبل تغيير اللغة.","Review or clear the draft before changing its language.")}
        }}
        item{SectionCard{
            RowTitle(t("1. اختار المعلومة وتكلم","1. Choose a field and speak"))
            ChipRow(fields.map{it to label(it)},target){if(!captureActive&&!permissionPending)target=it}
            if(!available) Muted(t("التعرف المحلي يتطلب Android 12 أو أحدث وخدمة متوافقة. الكتابة واللصق متاحان دائمًا.","On-device speech needs Android 12+ and a compatible service. Typing and paste remain available."))
            if(captureActive){Row(Modifier.fillMaxWidth(),horizontalArrangement=Arrangement.spacedBy(8.dp)){SecondaryButton(t("إيقاف","Stop"),{recognizer.stop()},Modifier.weight(1f),enabled=state==OnDeviceVoiceCapture.State.LISTENING);SecondaryButton(t("إلغاء","Cancel"),{recognizer.cancel()},Modifier.weight(1f))}}
            else PrimaryButton(t("ابدأ الميكروفون","Start microphone"),{
                if(ContextCompat.checkSelfPermission(ctx,Manifest.permission.RECORD_AUDIO)==PackageManager.PERMISSION_GRANTED)recognizer.start(speechTag()) else{permissionPending=true;permission.launch(Manifest.permission.RECORD_AUDIO)}
            },Modifier.fillMaxWidth(),enabled=available&&!permissionPending&&transcript.isBlank())
            if(status.isNotEmpty())StatusText(status,error=state !in setOf(OnDeviceVoiceCapture.State.LISTENING,OnDeviceVoiceCapture.State.FINISHING))
            LabeledField(t("النص المسموع — راجعه أو اكتب هنا","Transcript — review or type here"),transcript,{if(!captureActive){transcript=it;confirmed=false}},multiline=true)
            Text(t("${transcript.length}/4000 حرف","${transcript.length}/4000 characters"),style=MaterialTheme.typography.labelSmall)
            SecondaryButton(t("استخدم النص في: ${label(target)}","Use transcript for: ${label(target)}"),{
                values=values+(target to transcript.trim());transcript="";confirmed=false;message=""
            },Modifier.fillMaxWidth(),enabled=!captureActive&&transcript.isNotBlank()&&transcript.length<=minOf(4000,VoiceDraftRules.maxLength(target)))
            if(transcript.isNotBlank()&&!captureActive)SecondaryButton(t("امسح النص غير المضاف","Discard unapplied transcript"),{transcript="";confirmed=false;message=""},Modifier.fillMaxWidth())
            if(transcript.length>VoiceDraftRules.maxLength(target))StatusText(t("النص أطول من الحقل. اختصره بنفسك قبل استخدامه.","Text exceeds this field's limit. Shorten it before applying."),error=true)
        }}
        item{SectionCard{
            RowTitle(t("2. راجع المسودة المنظمة","2. Review structured draft"))
            Muted(t("مفيش معلومة بتتخمن أو بتتضاف من نفسها. اكتب التاريخ بصيغة سنة-شهر، وسيب المعلومة اللي مش متأكد منها فارغة.","Nothing is inferred or automatically added. Use YYYY-MM for dates and leave unknown facts blank."))
            fields.forEach{field->
                LabeledField(label(field),values[field].orEmpty(),{if(!captureActive){values=values+(field to it);confirmed=false;message=""}},multiline=field in setOf("details","bullets"),ltr=field in setOf("start","end"))
                if(field in issues)StatusText(t("راجع أو كمّل الحقل ده.","Check or complete this field."),error=true)
            }
            if(values["start"].isNullOrBlank()||values["end"].isNullOrBlank())Muted(t("تاريخ ناقص؟ تقدر تسيبه فاضي لو مش عارف؛ اتأكد قبل إضافة المسودة.","Missing dates? Leave them blank if unknown; review before adding."))
            Row(Modifier.fillMaxWidth().heightIn(min=48.dp).toggleable(confirmed,enabled=!captureActive&&issues.isEmpty()&&transcript.isBlank(),role=Role.Checkbox,onValueChange={confirmed=it}),verticalAlignment=Alignment.CenterVertically,horizontalArrangement=Arrangement.spacedBy(10.dp)){
                Checkbox(confirmed,onCheckedChange=null,enabled=!captureActive&&issues.isEmpty()&&transcript.isBlank());Text(t("راجعت المعلومات، وعايز أضيف المسودة دي.","I've reviewed these facts and want to add this draft."),Modifier.weight(1f))
            }
            PrimaryButton(t("أضف المسودة المراجعة","Add reviewed draft"),{
                val approved=VoiceDraftRules.approved(kind,locale,values,confirmed)
                if(approved==null){message=t("كمّل وراجع الأول.","Complete and review first.")}
                else {
                    var applied=false
                    val ok=runCatching{vm.edit(null){doc->
                        val (created,id)=Edit.addItem(doc,kind);var next=created
                        for((field,value) in approved){when(field){"start","end"->next=Edit.setItemString(next,kind,id,field,value);"bullets"->VoiceDraftRules.bullets(value).forEach{bullet->val (nd,bid)=Edit.addBullet(next,id);next=Edit.setBulletText(nd,id,bid,locale,bullet)};else->next=Edit.setItemText(next,kind,id,field,locale,value)}}
                        applied=true;next
                    }}.isSuccess
                    if(ok&&applied)back() else message=t("المسودة لم تُضف. راجع حالة الحساب أو التخزين.","Draft was not added. Check account or storage state.")
                }
            },Modifier.fillMaxWidth(),enabled=confirmed&&issues.isEmpty()&&!captureActive&&transcript.isBlank())
            SecondaryButton(t("امسح المسودة المحلية","Clear local draft"),{recognizer.cancel();values=emptyMap();transcript="";confirmed=false;message=""},Modifier.fillMaxWidth(),enabled=!captureActive&&!permissionPending)
            if(message.isNotEmpty())StatusText(message,error=true)
            Muted(t("النص غير المضاف يبقى في الذاكرة أثناء فتح الشاشة فقط. عند الخروج أو إغلاق التطبيق لن يُحفظ.","Unapplied text stays in memory only while this screen is open. Closing it or the app does not save the draft."))
        }}
    }}
}
