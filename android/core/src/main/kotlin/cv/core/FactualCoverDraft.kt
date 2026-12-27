package cv.core

import app.cvbuilder.importer.PaginationMarker

/** Local draft from the selected, resolved visible CV only. No profile-wide hidden data or AI. */
object FactualCoverDraft {
    data class Facts(val name: String, val headline: String, val summary: String, val example: String)
    private fun text(runs: List<Run>): String = PaginationMarker.withoutMarkers(runs.joinToString("") { it.text }).trim()
    private fun safeFact(s: String): String = s.takeUnless {
        it.isBlank() || Regex("[\\u064B-\\u065F\\u0670\\u06D6-\\u06ED]").containsMatchIn(it) ||
            Regex("(^|\\s)[\\u0621-\\u064A](\\s|$)").containsMatchIn(it.replace(Regex("(^|\\s)[وف](\\s|$)"), "$1$2"))
    }.orEmpty()
    fun facts(cv: ResolvedCv): Facts {
        val summary = cv.sections.filter { it.kind == "summary" }.flatMap { it.items }.flatMap { it.lines }
            .filter { it.role == "body" }.map { safeFact(text(it.runs)) }.firstOrNull { it.isNotBlank() }.orEmpty()
        val example = cv.sections.filter { it.kind == "experience" }.flatMap { it.items }.flatMap { it.lines }
            .filter { it.role == "bullet" }.map { safeFact(text(it.runs)) }.filter { it.isNotBlank() }
            .sortedWith(compareByDescending<String> { it.any(Char::isDigit) }.thenByDescending { it.length })
            .firstOrNull().orEmpty()
        return Facts(text(cv.header.name), text(cv.header.headline.orEmpty()), summary, example)
    }
    fun draft(facts: Facts, locale: String, role: String, company: String, includeSummary: Boolean, includeExample: Boolean): String {
        require(locale == "ar" || locale == "en")
        val ar = locale == "ar"
        val r = PaginationMarker.withoutMarkers(role).trim().ifBlank { facts.headline }
        val c = PaginationMarker.withoutMarkers(company).trim()
        val lines = mutableListOf(if (ar) "مسؤول التوظيف المحترم،" else "Dear Hiring Manager,", "")
        lines += if (ar) when {
            r.isNotBlank() && c.isNotBlank() -> "أتقدم لوظيفة $r في $c."
            r.isNotBlank() -> "أتقدم لوظيفة $r."
            else -> "أتقدم لهذه الوظيفة."
        } else when {
            r.isNotBlank() && c.isNotBlank() -> "I am applying for the $r role at $c."
            r.isNotBlank() -> "I am applying for the $r role."
            else -> "I am applying for this role."
        }
        if (includeSummary && facts.summary.isNotBlank()) lines += listOf("", facts.summary)
        if (includeExample && facts.example.isNotBlank()) lines += listOf("", if (ar) "ومن الأمثلة الواردة في سيرتي الذاتية:" else "One example from my CV:", facts.example)
        lines += listOf("", if (ar) "شكرًا لوقتكم، وأتطلع إلى مناقشة طلبي." else "Thank you for your time. I look forward to discussing my application.", "", facts.name)
        return lines.joinToString("\n").trim()
    }
}
