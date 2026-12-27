package cv.app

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
}
