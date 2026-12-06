package cv.app

import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Surface
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import cv.core.assist.Finding
import cv.core.assist.FindingsResult
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.withContext
import kotlinx.coroutines.withTimeoutOrNull

/**
 * Check mode: completeness, the keyword gap, findings next to their line.
 *
 * It reads like a to-do list rather than a report. The completeness number is the screen's main thing and it is unboxed;
 * the job text sits above the findings because pasting it changes what the findings are, so it is an input to them and not
 * an appendix after them; and only the three findings that matter are shown, each as one sentence with the one thing to do
 * about it, with everything else behind a single "show all".
 */
@Composable
fun CheckPanel(vm: AppViewModel, cvId: String, openAts: () -> Unit = {}, onOpenField: (String) -> Unit = {}) {
    val env = LocalEnv.current
    val doc by vm.doc.collectAsState()
    val pages by vm.pages.collectAsState()
    var job by remember(cvId) { mutableStateOf("") }          // never persisted
    var dismissed by remember(cvId) { mutableStateOf(setOf<String>()) }
    var expanded by remember(cvId) { mutableStateOf(false) }
    var openGroup by remember(cvId) { mutableStateOf<String?>(null) }
    val clipboard = androidx.compose.ui.platform.LocalClipboardManager.current
    var res by remember { mutableStateOf<Pair<FindingsResult, Map<String, String>>?>(null) }
    var failed by remember { mutableStateOf(false) }
    var attempt by remember(cvId) { mutableStateOf(0) }
    LaunchedEffect(doc, pages[cvId], job, attempt) {
        res = null
        failed = false
        delay(500)
        // A check that neither returns nor throws used to leave the panel on a bare ellipsis with no end: the failure
        // it could not see was an engine that never answers, not one that throws. Past this budget the panel says so
        // in words and offers a way out, so no user can sit in front of a placeholder forever.
        val out = withTimeoutOrNull(CHECKS_BUDGET_MS) {
            try { withContext(Dispatchers.Default) { vm.runChecks(cvId, job) } } catch (e: Exception) { null }
        }
        if (out == null) failed = true else res = out
    }
    val locale = doc.cvs.firstOrNull { it.id == cvId }?.locale ?: "en"

    fun pathLabel(p: String): String {
        val seg = p.removePrefix("profile.").removePrefix("personal.")
        vm.strings.find(env.lang, "ui.profile.$seg")?.let { return it }
        vm.strings.find(env.lang, "section.$seg")?.let { return it }
        if (seg == "experience.bullets") return vm.strings.find(env.lang, "ui.exp.bullets") ?: seg
        return seg
    }

    /**
     * A place a person can look, from the path the engine reports: «الخبرة العملية، الوظيفة الأولى، النقطة الثالثة», not
     * "cvs[0].experience.e1.bullets.b3". An array index and an element id are how the document stores a place, and a person
     * checking their CV can use neither.
     *
     * The entry and the leaf are numbered by where they sit in the document, never by the digits in their ids: a document
     * that once had three jobs and lost the middle one keeps e1 and e3, and calling the remaining second job «الوظيفة
     * الثالثة» would be confidently wrong - worse than the raw path, which at least looks like a machine talking. An id
     * that names nothing in the document leaves the row with its section and stops there.
     *
     * What this cannot name it hands to pathLabel, which knows the profile fields and never prints a raw path when it can
     * help it.
     */
    fun placeLabel(p: String): String {
        val parts = p.substringAfterLast("].", p).split('.').filter { it.isNotEmpty() }
        val kinds = listOf(
            "summary", "experience", "education", "projects", "courses", "volunteer",
            "awards", "certifications", "skills", "languages", "references",
        )
        if (parts.firstOrNull() == "sections") {
            return vm.strings.find(env.lang, "section.${parts.getOrNull(1)}") ?: pathLabel(p)
        }
        val kind = kinds.firstOrNull { it == parts.firstOrNull() } ?: return pathLabel(p)
        val section = vm.strings.find(env.lang, "section.$kind") ?: return pathLabel(p)
        val items = doc.profile.items(kind)
        val ids = items.map { it.id }
        // "skills.items.s2" has no entry, only a list of items; "experience.e3.bullets.b4" has both.
        val second = parts.getOrNull(1)
        val entryId = second?.takeIf { it != "items" && it != "bullets" }
        val leafAt = parts.indexOfFirst { it == "bullets" || it == "items" }
        val leafIsBullet = leafAt >= 0 && parts[leafAt] == "bullets"
        val leafId = if (leafAt >= 0) parts.getOrNull(leafAt + 1)?.takeIf { PLACE_ID.matches(it) } else null
        val leafIds: List<String> = if (leafIsBullet) {
            (items.firstOrNull { it.id == entryId } as? cv.core.Experience)?.bullets?.map { it.id } ?: emptyList()
        } else emptyList()
        // The noun the number counts, and the gender its ordinal has to agree with: «الوظيفة الأولى» and «الدورة الأولى»
        // are feminine, «المؤهل الأول» and «العنصر الأول» masculine.
        // The nouns are per kind because Arabic genders them, and the ordinal has to agree: «اللغة» is feminine like
        // «الوظيفة» and «الجائزة», while «المؤهل» and «العنصر» are masculine. Volunteer and references keep the generic
        // «العنصر» deliberately, because a volunteer entry can be a role or an organisation and neither word is right.
        // Note for whoever adds a key-parity test: this catalog holds twenty Arabic-only keys (ui.place.ord.1..10 and
        // ui.place.ordm.1..10) that English deliberately lacks, because English ordinals are the digit. The sweep in
        // IcuCatalogPluralTest reads contracts/i18n, not this catalog, so nothing checks parity today; a parity check
        // added later would delete the ordinals and every Arabic row would quietly fall back to «الوظيفة 1».
        val noun = when (kind) {
            "experience" -> "ui.place.entry" to true
            "education" -> "ui.place.item.education" to false
            "projects" -> "ui.place.item.projects" to false
            "courses" -> "ui.place.item.courses" to true
            "awards" -> "ui.place.item.awards" to true
            "certifications" -> "ui.place.item.certifications" to true
            "languages" -> "ui.place.item.languages" to true
            else -> "ui.place.item" to false
        }
        fun ordinal(n: Int, feminine: Boolean): String =
            vm.strings.find(env.lang, if (feminine) "ui.place.ord.$n" else "ui.place.ordm.$n") ?: n.toString()
        val entryNo = entryId?.let { x -> ids.indexOf(x).takeIf { it >= 0 }?.plus(1) }
        // Position first, digits last. "skills.items.s3" has no entry of its own: its leaf is an item of the section, so
        // the section's own list is the one that knows where it sits. Deleting the second of five skills must leave the
        // surviving fourth reading «العنصر الثالث», and only an id the document does not hold at all falls back to digits.
        val leafNo = leafId?.let { x ->
            val at = if (leafIds.isNotEmpty()) leafIds.indexOf(x) else ids.indexOf(x)
            if (at >= 0) at + 1 else x.filter { c -> c.isDigit() }.toIntOrNull()
        }
        val entry = entryNo?.let { env.t(noun.first, ordinal(it, noun.second)) }
        // A bullet inside an entry the document no longer has is not a place either: without its entry the number would
        // point at the section's own first bullet, which is a different place. The row says the section and stops.
        val leaf = if (entryId == null || entryNo != null) leafNo?.let {
            if (leafIsBullet) env.t("ui.place.bullet", ordinal(it, true)) else env.t(noun.first, ordinal(it, noun.second))
        } else null
        return listOfNotNull(section, entry, leaf).reduce { a, b -> env.t("ui.place.join", a, b) }
    }

    /**
     * What a finding is about, in words. The engine reports a path, and a path is not a place a person can look: the
     * SECTION_EMPTY finding said "this section is shown but has no content" and named no section at all. The subject is
     * the section's own name when the path points at a section (its override first, then the kind), and the field label
     * pathLabel() already knows otherwise. Null when neither resolves, rather than printing a raw path at a user.
     */
    fun findingSubject(p: String): String? {
        val cv = doc.cvs.firstOrNull { it.id == cvId }
        // Most findings point inside a section rather than at one ("...experience.exp1.bullets.b2"), so the section is
        // found by the kind token in the path. Without this the card stayed unnamed for every repeated-word and
        // first-person finding, which is most of them.
        val kinds = listOf(
            "summary", "experience", "education", "skills", "languages", "certifications", "projects",
            "courses", "volunteer", "awards", "references", "personal",
        )
        val kind = kinds.firstOrNull { p == it || p.contains(".$it.") || p.endsWith(".$it") }
        if (kind != null) {
            cv?.sections?.firstOrNull { it.kind == kind }?.titleOverride?.get(locale)?.takeIf { it.isNotBlank() }?.let { return it }
            vm.strings.find(env.lang, "section.$kind")?.let { return it }
        }
        val secId = p.substringAfter(".sections.", "").takeIf { it.isNotEmpty() && !it.contains('.') }
        if (secId != null && cv != null) {
            val sec = cv.sections.firstOrNull { it.id == secId }
            if (sec != null) {
                sec.titleOverride?.get(cv.locale)?.takeIf { it.isNotBlank() }?.let { return it }
                vm.strings.find(env.lang, "section.${sec.kind}")?.let { return it }
            }
        }
        return pathLabel(p).takeIf { it.isNotBlank() && it != p && !it.contains('.') }
    }

    Column(Modifier.verticalScroll(rememberScrollState()).testTag("check.scroll").padding(env.tokens.space("s3").dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
        val r = res?.first
        // No `return@Column` here: an early return out of a composable lambda leaves the composer's group unbalanced and
        // the screen dies in Stack.pop with an IndexOutOfBoundsException. The harness found it the moment Check mode was
        // drawn before the checks had arrived. The panel is a chain of branches instead.
        if (failed) {
            // The checks could not run. Say it in words, say that nothing was changed, and give a way out: a placeholder
            // is not an answer, and neither is a dead end.
            SectionCard {
                RowTitle(env.t("ui.check.failed"))
                Muted(env.t("ui.check.failedNote"))
                SecondaryButton(env.t("ui.check.retry"), { attempt++ }, Modifier.fillMaxWidth())
            }
        } else if (r == null) {
            Muted(env.t("ui.check.running"))
        } else {

        val shown = r.findings.filter { it.id !in dismissed }.sortedBy { rank(it.severity) }
        // The hero is the number of things to fix, not the percentage of fields filled. A completeness score is not a
        // quality score: a CV can be 100% complete and still carry eighteen findings, and the big number was the one the
        // user read before closing the screen. The missing keywords sit beside the count because they are the same kind
        // of thing - work to do - and the missing fields are a list further down.
        SectionBlock {
            val count = shown.size
            // The word is the language's own plural form, chosen by the number: English has two, Arabic has four. Arabic
            // also fuses the number into the word for 0, 1 and 2 - «0 ملاحظة», «1 ملاحظة» and «2 ملاحظتان» are all wrong,
            // and the right forms, «لا ملاحظات», «ملاحظة واحدة» and «ملاحظتان», already carry the number, so a numeral in
            // front of them says it twice. Above two the numeral comes back and only the word inflects.
            val fused = env.lang == "ar" && count <= 2
            Row(
                verticalAlignment = Alignment.Bottom,
                // The tag and the spoken sentence live on the row, not on the numeral: the numeral is not composed for
                // the fused forms, and a test that waits for this tag must not depend on which shape the count took.
                modifier = Modifier.testTag("check.percent")
                    // mergeDescendants so the row is one node for a screen reader: without it the description and the two
                    // texts inside are read one after another ("18 findings", then "18", then "findings").
                    .semantics(mergeDescendants = true) { contentDescription = findingsCount(env, count) },
            ) {
                if (fused) {
                    // One step down from the numeral's size: measured on the 320dp frames, «ملاحظة واحدة» comes to about
                    // 550px in a 550px content line, and «لا ملاحظات» fills four fifths of it. A count that fills three
                    // quarters of the card reads as a sentence, not a number.
                    Text(env.t("ui.check.findings", count), style = MaterialTheme.typography.displaySmall)
                } else {
                    Text(count.toString(), style = MaterialTheme.typography.displayMedium)
                    Text(
                        env.t("ui.check.findings", count),
                        style = MaterialTheme.typography.bodyLarge,
                        modifier = Modifier.padding(start = 8.dp, bottom = 6.dp),
                    )
                }
            }
            r.keywordGap?.let { g ->
                if (g.missing.isNotEmpty()) {
                    Muted(env.t("ui.check.keywordsMissing"))
                    TokenChips(g.missing)
                }
            }
        }

        // The job text is an input to the findings, so it comes before them, not after.
        SectionCard {
            RowTitle(env.t("ui.check.jobText"))
            Muted(env.t("ui.check.jobTextNote"))
            LabeledField(env.t("ui.check.jobText"), job, { job = it }, multiline = true)
            r.keywordGap?.let { g ->
                // The engine reports normalised tokens, so a comma sentence read like debug output ("kotlin, postgresql").
                // Tokens are set as tokens instead: a chip claims nothing about spelling, and the row scrolls rather than
                // clipping a long list.
                Column(Modifier.testTag("check.keywords")) {
                    if (g.present.isNotEmpty()) { RowTitle(env.t("ui.check.keywordsPresent")); TokenChips(g.present) }
                }
            }
        }

        // The verdict is said once. The heading above already reads «لا ملاحظات» or «3 ملاحظات», and a second
        // sentence under the card said the same thing on the far side of it: one statement, not two split by a card.
        // The ATS question is a secondary one on a screen whose job is "what is wrong with my CV", so it follows the
        // job text rather than opening the screen.
        SecondaryButton(env.t("ui.ats.open"), openAts, Modifier.fillMaxWidth())
        // One card per problem, not per occurrence. Eighteen findings were three problems said six times each, and a
        // screen of identical cards reads as noise. Findings that say the same thing and want the same fix are one
        // card carrying the count, and the card opens to the places it was found in.
        // Dedupe on what is on the screen, not on the engine's message id. Two findings can carry different keys and
        // still read as the same sentence with the same fix; a card keyed by the id showed the user the same card twice
        // and called it eighteen findings. The rendered sentence plus the fix is the identity the user can see.
        fun msgOf(f: Finding): String {
            val raw = vm.strings.find(env.lang, f.messageKey)
            val ps = f.params.orEmpty().map { (k, v) -> k to v }.toTypedArray()
            return if (raw == null) "\u27E6${f.messageKey}\u27E7" else env.t(f.messageKey, *ps)
        }
        // One card per problem. The fix is not part of the identity: the engine writes a slightly different fix per
        // place (it quotes the sibling bullet), so keying on it split one repeated word into two cards of nine places
        // each that read identically except one digit, and the hero said eighteen while the list said two. The sentence
        // plus the section it is in is the problem; the fixes belong to the places, and they open underneath.
        val groups = shown.groupBy { f -> msgOf(f) + "\u0000" + (findingSubject(f.path) ?: "") }.values.toList()
        val visible = if (expanded) groups else groups.take(3)
        for (g in visible) {
            val f = g.first()
            SectionCard {
                // The card leads with what it is about: a sentence about an unnamed part of the CV is not a finding.
                findingSubject(f.path)?.let { RowTitle(it) }
                Text(msgOf(f))
                if (g.size == 1) {
                    // One place: the fix is the card's action, and it can be taken away from here and used.
                    res?.second?.get(f.id)?.let { fix ->
                        Muted(env.t("ui.check.fix") + ": " + isolate(fix, env.isRtl))
                        QuietButton(env.t("ui.check.copy"), { clipboard.setText(androidx.compose.ui.text.AnnotatedString(fix)) })
                    }
                } else {
                    Muted(env.t("ui.check.occurs", g.size))
                    TextButton(
                        { openGroup = if (openGroup == f.id) null else f.id },
                        Modifier.then(minTouch()).testTag("check.places"),
                    ) { Text(if (openGroup == f.id) env.t("ui.check.placesHide") else env.t("ui.check.places", g.size)) }
                    if (openGroup == f.id) {
                        // Each place carries its own fix and its own Copy, because the fix is written for that place: it
                        // quotes the sentence that has to change. Eighteen fixes open at once would bury the card, so the
                        // fixes only appear for the place the user opened, and one at a time.
                        for (x in g) {
                            Column(Modifier.fillMaxWidth()) {
                                ClickRow({ onOpenField(x.path) }) {
                                    Text(placeLabel(x.path), Modifier.weight(1f).testTag("check.place.row"))
                                    Chevron()
                                }
                                res?.second?.get(x.id)?.let { fx ->
                                    Muted(env.t("ui.check.fix") + ": " + isolate(fx, env.isRtl))
                                    QuietButton(env.t("ui.check.copy"), { clipboard.setText(androidx.compose.ui.text.AnnotatedString(fx)) })
                                }
                            }
                        }
                    }
                }
                PlainButton(env.t("ui.check.dismiss"), { dismissed = dismissed + g.map { it.id } }, Modifier.then(minTouch()))
            }
        }
        if (groups.size > 3) {
            if (expanded) {
                QuietButton(env.t("ui.check.showLess"), { expanded = false }, Modifier.fillMaxWidth())
            } else {
                QuietButton(env.t("ui.check.showAll", shown.size), { expanded = true }, Modifier.fillMaxWidth().testTag("check.showAll"))
            }
        }
        // Fields the CV has not filled in yet. They are work, but not findings, so they come after the findings and
        // they no longer carry a score of their own.
        if (r.completeness.missing.isNotEmpty()) {
            SectionBlock {
                RowTitle(env.t("ui.check.missing"))
                for (p in r.completeness.missing) {
                    ClickRow({ onOpenField(p) }) {
                        Text(pathLabel(p), Modifier.weight(1f))
                        Chevron()
                    }
                }
            }
        }
        }
    }
}

/** How long the panel waits for the checks before it says they could not run. */
private const val CHECKS_BUDGET_MS = 20_000L

/** Worst first: an error outranks a warning, and an informational note comes last. */
private fun rank(severity: String): Int = when (severity) {
    "error" -> 0
    "warn", "warning" -> 1
    "info" -> 2
    else -> 3
}

/** Read-only tokens: a keyword the engine found or missed, set as a token rather than as prose. */
@Composable
private fun TokenChips(tokens: List<String>) {
    val tk = LocalEnv.current.tokens
    Row(
        Modifier.horizontalScroll(rememberScrollState()),
        horizontalArrangement = Arrangement.spacedBy(tk.space("s2").dp),
    ) {
        for (t in tokens) {
            Surface(
                shape = RoundedCornerShape(50),
                color = MaterialTheme.colorScheme.surfaceVariant,
                border = androidx.compose.foundation.BorderStroke(1.dp, MaterialTheme.colorScheme.outline),
            ) {
                Text(t, Modifier.padding(horizontal = 10.dp, vertical = 4.dp), style = MaterialTheme.typography.bodyMedium)
            }
        }
    }
}

/**
 * A sentence in the other direction, inside a paragraph in this one, needs its own boundaries. Without them the
 * percentage sign, "SQL" and "Power BI" reorder against the surrounding Arabic and the punctuation lands on the wrong
 * side. First-strong isolate (U+2068) ... pop directional isolate (U+2069) is the pair that does this without changing
 * the text itself.
 */
private fun isolate(text: String, uiIsRtl: Boolean): String {
    val hasArabic = text.any { it in '\u0600'..'\u06FF' }
    val mixed = if (uiIsRtl) text.any { it in 'a'..'z' || it in 'A'..'Z' } else hasArabic
    return if (mixed) "\u2068" + text + "\u2069" else text
}

/** "18 findings" as one sentence for a screen reader, with the language's own plural and its fused forms handled. */
private fun findingsCount(env: Env, n: Int): String {
    val word = env.t("ui.check.findings", n)
    // Arabic 0, 1 and 2 say the number inside the word; every other count says it in front.
    return if (env.lang == "ar" && n <= 2) word else "$n $word"
}

/** An element id the document itself writes: a letter run and then digits. Anything else names nothing. */
private val PLACE_ID = Regex("^[A-Za-z]+[0-9]+$")
