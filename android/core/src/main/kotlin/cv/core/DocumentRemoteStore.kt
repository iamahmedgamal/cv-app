package cv.core

/** Confirmed document operations. No cached reads may masquerade as a complete remote state. */
interface DocumentTransport {
    fun get(path: String): Map<String, Any?>?
    fun list(path: String): Map<String, Map<String, Any?>>
    fun put(path: String, fields: Map<String, Any?>)
}

/** Per-user remote adapter. A tombstone stays at the CV path so an offline old copy cannot resurrect it. */
class DocumentRemoteStore(private val uid: String, private val transport: DocumentTransport) : RemoteStore, AccountWipe {
    init { require(uid.isNotBlank() && '/' !in uid) }
    internal val supportsAtomicGuard: Boolean get() = transport is AtomicDocumentTransport
    private var baseline: Map<String, Map<String, Any?>?>? = null
    private fun id(value: String): String { require(value.isNotBlank() && '/' !in value); return value }
    override fun load(): SyncState {
        baseline = null
        val profilePath=FirestoreShape.profilePath(uid)
        val profileData = transport.get(profilePath)
        val observed=linkedMapOf<String,Map<String,Any?>?>(profilePath to profileData)
        // A deleted account reads as deleted before anything else is decoded, so no device can act on it.
        FirestoreShape.deletedAt(profileData)?.let { throw AccountDeletedException(it) }
        val profile = FirestoreShape.profileFrom(profileData)
        // A missing profile is a new account; an existing undecodable profile is NOT an empty account.
        require(profileData == null || profile != null) { "remote profile cannot be decoded" }
        val cvs = mutableListOf<CvView>()
        val deleted = linkedMapOf<String, Long>()
        val versions = mutableListOf<CvVersion>()
        for ((key, fields) in transport.list("users/$uid/cvs")) {
            id(key)
            observed[FirestoreShape.cvPath(uid,key)] = fields
            val deletion = (fields["deletedAtMillis"] as? Number)?.toLong()
            if (deletion != null) { deleted[key] = deletion; continue }
            val cv = requireNotNull(FirestoreShape.cvFrom(fields)) { "remote CV cannot be decoded" }
            require(cv.id == key) { "remote CV identity differs from its path" }
            cvs += cv
            for ((versionKey, versionFields) in transport.list("users/$uid/cvs/$key/versions")) {
                val versionId = requireNotNull(versionKey.toLongOrNull())
                observed[FirestoreShape.versionPath(uid,key,versionId)] = versionFields
                val version = requireNotNull(FirestoreShape.versionFrom(key, versionId, versionFields))
                require(version.cv.id == key)
                versions += version
            }
        }
        baseline=observed
        return SyncState(CvDocument(1, profile?.first ?: Profile(Personal(emptyMap())), cvs), versions,
            profileChangedAt = profile?.second ?: 0, deletedAt = deleted)
    }
    internal fun commitGuarded(plan: SyncPlan) {
        val atomic=transport as? AtomicDocumentTransport ?: throw NativeSyncConflict("atomic transport required")
        val expected=baseline ?: throw NativeSyncConflict("server baseline required")
        val writes=mutableListOf<GuardedWrite>()
        fun stage(path:String,fields:Map<String,Any?>) {
            if(expected[path]?.get("deletedAtMillis")!=null && fields["deletedAtMillis"]==null)
                throw NativeSyncConflict("cannot resurrect tombstone")
            if(expected[path]!=fields)writes+=GuardedWrite(path,expected[path],fields)
        }
        for(a in plan.actions)when(a){
            SyncAction.PushProfile -> {
                val profile=plan.merged.document.profile
                stage(FirestoreShape.profilePath(uid),FirestoreShape.profileDocument(profile.copy(personal=profile.personal.copy(photo=null)),plan.merged.profileChangedAt))
            }
            is SyncAction.PushCv -> stage(FirestoreShape.cvPath(uid,id(a.cvId)),FirestoreShape.cvDocument(requireNotNull(plan.merged.cv(a.cvId))))
            is SyncAction.DeleteRemote -> stage(FirestoreShape.cvPath(uid,id(a.cvId)),mapOf("deletedAtMillis" to requireNotNull(plan.merged.deletedAt[a.cvId])))
            is SyncAction.PushVersion -> {
                val v=requireNotNull(plan.merged.versions.firstOrNull { it.cvId==a.cvId&&it.id==a.versionId })
                stage(FirestoreShape.versionPath(uid,id(v.cvId),v.id),FirestoreShape.versionDocument(v))
            }
            else -> {}
        }
        if(writes.isNotEmpty())atomic.compareAndSet(FirestoreShape.profilePath(uid),writes)
        baseline=null
    }
    private fun ordinaryPut(path:String,fields:Map<String,Any?>) {
        check(!supportsAtomicGuard) { "production sync must use atomic plan" }
        transport.put(path,fields)
    }
    override fun pushProfile(profile: Profile, changedAtMillis: Long) {
        // A device-local blob reference is not useful on another device and never belongs in the cloud profile.
        val withoutPhoto = profile.copy(personal = profile.personal.copy(photo = null))
        ordinaryPut(FirestoreShape.profilePath(uid), FirestoreShape.profileDocument(withoutPhoto, changedAtMillis))
    }
    override fun pushCv(cv: CvView) = ordinaryPut(FirestoreShape.cvPath(uid, id(cv.id)), FirestoreShape.cvDocument(cv))
    override fun deleteCv(cvId: String, deletedAtMillis: Long) = ordinaryPut(
        FirestoreShape.cvPath(uid, id(cvId)), mapOf("deletedAtMillis" to deletedAtMillis))
    override fun pushVersion(version: CvVersion) = ordinaryPut(
        FirestoreShape.versionPath(uid, id(version.cvId), version.id), FirestoreShape.versionDocument(version))

    // ---- account wipe: physical deletion, not tombstones. A tombstone would keep the account's content alive.
    override fun markDeleted(atMillis: Long) {
        transport.put(FirestoreShape.profilePath(uid), FirestoreShape.deletionMarker(atMillis))
    }

    override fun listCvIds(): List<String> = transport.list("users/$uid/cvs").keys.toList()

    override fun listVersionIds(cvId: String): List<Long> =
        transport.list("users/$uid/cvs/${id(cvId)}/versions").keys.mapNotNull { it.toLongOrNull() }

    override fun deleteCvDocument(cvId: String) = delete(FirestoreShape.cvPath(uid, id(cvId)))

    override fun deleteVersionDocument(cvId: String, versionId: Long) =
        delete(FirestoreShape.versionPath(uid, id(cvId), versionId))

    private fun delete(path: String) {
        val deletable = transport as? DeletionTransport
            ?: throw UnsupportedOperationException("this transport cannot delete documents")
        deletable.delete(path)
    }
}
