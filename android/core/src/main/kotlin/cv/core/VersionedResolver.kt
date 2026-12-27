package cv.core

import kotlinx.serialization.json.*

/** Versioned adapter; original frozen Resolver.resolve defaults are untouched. */
object VersionedResolver {
    fun route(cv: CvView, origin: LayoutVersion.Origin = LayoutVersion.Origin.NATIVE_LOCAL): LayoutVersion.Route {
        fun style(k: String) = (cv.style?.get(k) as? JsonPrimitive)?.contentOrNull
        fun block(k: String) = (cv.render?.get(k) as? JsonPrimitive)?.contentOrNull
        return LayoutVersion.route(cv.templateId,style("layoutVersion"),style("variant"),block("templateId"),block("templateHash"),cv.render!=null,origin)
    }
    fun resolve(doc: CvDocument,cvId: String,locales: List<LocaleInfo>,catalogs: Catalogs,coloursA:Map<String,String>): ResolvedCv {
        val cv=doc.cvs.first { it.id==cvId }
        val route=route(cv)
        if(route !is LayoutVersion.Route.Selected) {
            // Editor/thumbnail remains usable; only PDF export is gated by the unresolved marker/hash.
            val base=Resolver.resolve(doc,cvId,locales,catalogs,templateColours=coloursA)
            return base.copy(style=JsonObject(base.style+("layoutVersion" to JsonPrimitive((cv.style?.get("layoutVersion") as? JsonPrimitive)?.contentOrNull ?: "choice-required"))))
        }
        val colours=LayoutVersion.colours(route)
        val style=JsonObject((cv.style?:JsonObject(emptyMap()))+mapOf("layoutVersion" to JsonPrimitive(route.version),"variant" to JsonPrimitive(route.variant)))
        val patched=doc.copy(cvs=doc.cvs.map { if(it.id==cvId)it.copy(style=style)else it })
        return Resolver.resolve(patched,cvId,locales,catalogs,templateColours=colours)
    }
    /** Pin the already-known local appearance for newly created/native-local views, before backup or transfer. */
    fun pinNativeLocal(cv:CvView):CvView =
        if(cv.style?.containsKey("layoutVersion")==true)cv else {
            val route=route(cv)
            if(route is LayoutVersion.Route.Selected)
                cv.copy(style=JsonObject((cv.style?:JsonObject(emptyMap()))+mapOf("layoutVersion" to JsonPrimitive(route.version),"variant" to JsonPrimitive(route.variant))))
            else cv
        }
    fun pinNativeLocal(doc:CvDocument):CvDocument = doc.copy(cvs=doc.cvs.map(::pinNativeLocal))
    /**
     * Only the explicit native creation call site knows this ID was authored locally.
     * Never apply native provenance to the other CVs in a shared account.
     */
    fun pinNewNativeView(doc:CvDocument,cvId:String):CvDocument =
        doc.copy(cvs=doc.cvs.map{if(it.id==cvId)pinNativeLocal(it)else it})
    /** Shared/synced documents may come from web, Android, old backups or another device. */
    fun normalizeWorkspace(doc:CvDocument,knownNativeLocal:Boolean):CvDocument =
        if(knownNativeLocal)pinNativeLocal(doc)else markUnknown(doc)
    fun markUnknown(cv:CvView):CvView =
        if(route(cv,LayoutVersion.Origin.UNKNOWN)==LayoutVersion.Route.ChoiceRequired)
            cv.copy(style=JsonObject((cv.style?:JsonObject(emptyMap()))+("layoutVersion" to JsonPrimitive("choice-required"))))
        else cv
    fun markUnknown(doc:CvDocument):CvDocument = doc.copy(cvs=doc.cvs.map(::markUnknown))
}
