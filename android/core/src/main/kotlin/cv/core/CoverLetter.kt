package cv.core

import kotlinx.serialization.Serializable

/** Cover letters are app data outside cv.schema.json (contract gap reported to the architect). Plain text, per language. */
@Serializable
data class CoverLetter(val id: String, val title: String, val locale: String, val body: String, val updatedAtMillis: Long, val cvId: String? = null)

object CoverLetters {
    fun add(list: List<CoverLetter>, title: String, locale: String, now: Long): Pair<List<CoverLetter>, String> {
        val id = Edit.newId("cl", list.map { it.id })
        return list + CoverLetter(id, title, locale, "", now) to id
    }
    fun update(list: List<CoverLetter>, id: String, now: Long, f: (CoverLetter) -> CoverLetter) =
        list.map { if (it.id == id) f(it).copy(updatedAtMillis = now) else it }
    fun delete(list: List<CoverLetter>, id: String) = list.filter { it.id != id }

    fun encode(list: List<CoverLetter>): String =
        Codec.stringify(Codec.json.encodeToJsonElement(kotlinx.serialization.builtins.ListSerializer(CoverLetter.serializer()), list), 1)
    fun decode(text: String): List<CoverLetter> =
        Codec.json.decodeFromString(kotlinx.serialization.builtins.ListSerializer(CoverLetter.serializer()), text)
}
