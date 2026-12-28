package cv.app

import cv.core.CvDocument
import cv.core.Edit

/** Pure guided voice draft. Only explicit, user-edited field values can enter a CV. */
internal object VoiceDraftRules {
    val textFields = mapOf("experience" to listOf("title","company","location","bullets"), "education" to listOf("school","degree","field","location","grade","details"))
    private val required = mapOf("experience" to setOf("title","company"),"education" to setOf("school"))
    fun fields(kind:String):List<String> = textFields.getValue(kind)+listOf("start","end")
    fun maxLength(field:String):Int=if(field=="bullets"||field=="details")2000 else if(field in setOf("start","end"))32 else 200
    fun normalizeMonth(raw:String,allowPresent:Boolean):String? {
        val v=raw.trim().map{when(it){in '٠'..'٩'->'0'+(it-'٠');in '۰'..'۹'->'0'+(it-'۰');else->it}}.joinToString("")
        if(v.isBlank())return ""
        if(allowPresent&&v in setOf("present","Present","حاليًا","حالياً","حاليا"))return "present"
        return v.takeIf{Regex("[0-9]{4}-(0[1-9]|1[0-2])").matches(it)&&it.take(4).toInt() in 1900..2100}
    }
    enum class TransferState { EMPTY, INVALID_FIELD, ALREADY_FILLED, TOO_LONG, INVALID_DATE, TOO_MANY_BULLETS, ASSIGN, APPEND }
    data class Transfer(val state:TransferState,val value:String?=null)

    /** A capture never replaces a prior draft value. The multiline action is
     * explicitly labelled append, and all refusals leave the source text intact. */
    fun transfer(kind:String,field:String,values:Map<String,String>,transcript:String):Transfer {
        if(kind !in textFields||field !in fields(kind))return Transfer(TransferState.INVALID_FIELD)
        val incoming=transcript.trim()
        if(incoming.isBlank())return Transfer(TransferState.EMPTY)
        if(transcript.length>4000||incoming.any{it=='\u0000'})return Transfer(TransferState.TOO_LONG)
        val previous=values[field].orEmpty()
        val multiline=field in setOf("details","bullets")
        if(previous.isNotBlank()&&!multiline)return Transfer(TransferState.ALREADY_FILLED)
        val append=previous.isNotBlank()
        val proposed=if(append)previous+(if(previous.endsWith("\n"))"" else "\n")+incoming else incoming
        if(proposed.length>maxLength(field)||proposed.any{it=='\u0000'})return Transfer(TransferState.TOO_LONG)
        if(field in setOf("start","end")&&normalizeMonth(incoming,field=="end")==null)return Transfer(TransferState.INVALID_DATE)
        if(field=="bullets"&&bullets(proposed).size>12)return Transfer(TransferState.TOO_MANY_BULLETS)
        return Transfer(if(append)TransferState.APPEND else TransferState.ASSIGN,proposed)
    }
    fun issues(kind:String,locale:String,values:Map<String,String>):Set<String> {
        if(kind !in textFields||locale !in setOf("ar","en"))return setOf("invalid_draft")
        val out=mutableSetOf<String>();if(values.keys.any{it !in fields(kind)})out.add("invalid_draft")
        for(k in required.getValue(kind))if(values[k].isNullOrBlank())out.add(k)
        for((k,v) in values)if(v.length>maxLength(k)||v.any{it=='\u0000'})out.add(k)
        val start=normalizeMonth(values["start"].orEmpty(),false);val end=normalizeMonth(values["end"].orEmpty(),true)
        if(start==null)out.add("start");if(end==null)out.add("end")
        if(!start.isNullOrBlank()&&!end.isNullOrBlank()&&end!="present"&&start>end)out.add("end")
        if(bullets(values["bullets"].orEmpty()).size>12)out.add("bullets")
        return out
    }
    fun bullets(raw:String):List<String> = raw.lines().map{it.trim()}.filter{it.isNotEmpty()}
    fun approved(kind:String,locale:String,values:Map<String,String>,confirmed:Boolean):Map<String,String>? {
        if(!confirmed||issues(kind,locale,values).isNotEmpty())return null
        return fields(kind).mapNotNull{k->val v=values[k].orEmpty().trim();if(v.isBlank())null else k to (if(k in setOf("start","end"))checkNotNull(normalizeMonth(v,k=="end")) else v)}.toMap()
    }

    /** Adds one new profile item. Existing CVs retain their old displayed item selection unless explicitly selected.
     * Profile-only entry makes no automatic changes to existing visible CVs. Hidden sections remain hidden. */
    fun addReviewed(doc:CvDocument,kind:String,locale:String,values:Map<String,String>,confirmed:Boolean,targetCvId:String?,sectionId:String?):CvDocument? {
        val facts=approved(kind,locale,values,confirmed)?:return null
        if((targetCvId==null)!=(sectionId==null))return null
        if(targetCvId!=null){
            val target=doc.cvs.firstOrNull{it.id==targetCvId&&it.locale==locale}?:return null
            if(target.sections.none{it.kind==kind&&it.id==sectionId})return null
        }
        val oldIds=Edit.itemIds(doc,kind)
        val (created,id)=Edit.addItem(doc,kind)
        var next=created
        for((field,value) in facts) when(field){
            "start","end" -> next=Edit.setItemString(next,kind,id,field,value)
            "bullets" -> bullets(value).forEach{bullet->val (nd,bid)=Edit.addBullet(next,id);next=Edit.setBulletText(nd,id,bid,locale,bullet)}
            else -> next=Edit.setItemText(next,kind,id,field,locale,value)
        }
        for(cv in doc.cvs)for(section in cv.sections.filter{it.kind==kind}){
            val selected=section.itemIds?:oldIds
            val selectedNext=if(cv.id==targetCvId&&section.id==sectionId) selected+id else selected
            // Explicit old IDs freeze auto-inclusion of this newly created item only.
            if(section.itemIds!=selectedNext)next=Edit.setSectionItems(next,cv.id,section.id,selectedNext)
        }
        return next
    }
}
