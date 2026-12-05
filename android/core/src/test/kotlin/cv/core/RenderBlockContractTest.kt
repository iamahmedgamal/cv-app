package cv.core

import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import java.io.File
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue

/**
 * The engine's completeness rule against the contract's own required sets, at every level rather than only the top.
 *
 * [RenderSnapshot.problems] refuses a partial block before anything is compiled, so its lists are what decides whether a
 * document exports or fails. If a list drifts from the contract, one of two things happens and both are bad: the engine
 * accepts a block the contract calls incomplete and the template panics mid-render, or it refuses a block a newer build
 * wrote in full, and a document that is perfectly renderable stops exporting. The top level was already guarded; the
 * nested sets were not, which is where a field would actually be added.
 *
 * Both schemas are read, because the block travels in two places: `cvs[i].render` in the document and the top-level
 * `render` of the engine input.
 */
class RenderBlockContractTest {
    private fun contracts(): File {
        System.getProperty("contractsDir")?.let { return File(it) }
        for (c in listOf("../../contracts", "../contracts", "contracts")) {
            val f = File(c)
            if (File(f, "cv.schema.json").exists()) return f
        }
        return File("../../contracts")
    }

    private fun render(file: String): JsonObject {
        val f = File(contracts(), file)
        assertTrue(f.exists(), "missing $f (pass -PcontractsDir)")
        val schema = Json.parseToJsonElement(f.readText()).jsonObject
        return (schema["\$defs"] as JsonObject)["Render"]!!.jsonObject
    }

    private fun req(node: JsonElement?): List<String> =
        ((node as? JsonObject)?.get("required") as? JsonArray)?.map { it.jsonPrimitive.content } ?: emptyList()

    private val files = listOf("resolved-cv.schema.json", "cv.schema.json")

    @Test fun everyRequiredSetMatchesBothContracts() {
        for (file in files) {
            val r = render(file)
            val p = r["properties"]!!.jsonObject
            assertEquals(RenderSnapshot.REQUIRED_TOP, req(r), "$file: the block's own required set")
            assertEquals(RenderSnapshot.REQUIRED_PAGE, req(p["page"]), "$file: page")
            assertEquals(RenderSnapshot.REQUIRED_SIZE, req(p["size"]), "$file: size")
            val sizeProps = (p["size"] as JsonObject)["properties"]!!.jsonObject
            for (pair in listOf("name", "role", "sec", "lead")) {
                assertEquals(RenderSnapshot.REQUIRED_PAIR, req(sizeProps[pair]), "$file: size.$pair")
            }
            assertEquals(RenderSnapshot.REQUIRED_MARGINS, req(p["margins"]), "$file: margins")
            assertEquals(RenderSnapshot.REQUIRED_INPUTS, req(p["inputs"]), "$file: inputs")
            assertEquals(RenderSnapshot.REQUIRED_BAND, req(p["band"]), "$file: band")
        }
    }

    /**
     * The rail is the one set a schema has to express as a choice: `{dropped: true}` on its own, or the full set of
     * numbers. The engine refuses a rail that has neither shape, which is the contract's second branch.
     */
    @Test fun theRailRuleIsTheContractsFullBranch() {
        for (file in files) {
            val rail = render(file)["properties"]!!.jsonObject["rail"]!!.jsonObject
            val branches = (rail["oneOf"] as JsonArray).map { it.jsonObject }
            val full = branches.first { req(it).size > 1 }
            val dropped = branches.first { req(it).size == 1 }
            assertEquals(RenderSnapshot.REQUIRED_RAIL, req(full), "$file: rail when it is not dropped")
            assertEquals(listOf("dropped"), req(dropped), "$file: rail when it is dropped")
        }
    }

    /**
     * Forward compatibility is a contract promise (contract commit 858a2bf): a field a newer build wrote must survive an
     * older one, which is only true if no level forbids extra keys. The engine relies on it - [RenderSnapshot.problems]
     * never reports an unknown key.
     */
    @Test fun noLevelForbidsUnknownKeys() {
        for (file in files) {
            val r = render(file)
            assertTrue(r["additionalProperties"] != JsonPrimitive(false), "$file: the block must allow unknown keys")
            for ((k, v) in r["properties"]!!.jsonObject) {
                if (k == "rail") continue
                assertTrue((v as? JsonObject)?.get("additionalProperties") != JsonPrimitive(false), "$file: $k must allow unknown keys")
                val inner = (v as? JsonObject)?.get("properties") as? JsonObject ?: continue
                for ((k2, v2) in inner) {
                    assertTrue((v2 as? JsonObject)?.get("additionalProperties") != JsonPrimitive(false), "$file: $k.$k2 must allow unknown keys")
                }
            }
        }
    }
}
