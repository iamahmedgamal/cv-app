package cv.core

import kotlin.test.Test
import kotlin.test.assertEquals
import kotlinx.serialization.builtins.ListSerializer
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive

/** runs-probes.json = output of the reference runsOf() (contracts v1.0.2 resolve.mjs) on bidi probe strings. */
class RunsParityTest {
    @Test fun runsMatchReference() {
        val text = javaClass.getResource("/runs-probes.json")!!.readText()
        val arr = Codec.json.parseToJsonElement(text).jsonArray
        for (e in arr) {
            val o = e.jsonObject
            val input = o["text"]!!.jsonPrimitive.content
            val digits = o["digits"]!!.jsonPrimitive.content
            val expected = Codec.json.decodeFromJsonElement(ListSerializer(Run.serializer()), o["runs"]!!)
            assertEquals(expected, Resolver.runsOf(input, "rtl", digits), "runs for '$input' digits=$digits")
        }
        println("OK ${arr.size} reference run probes")
    }
}
