package cv.core.assist

// Port of lane K assist/src/text.ts. Pure, no locale APIs. Offsets are UTF-16 code units.
object Text {
    private val MARKS = Regex("[\u200E\u200F\u202A-\u202E\u2066-\u2069\u061C\u064B-\u065F\u0670\u0640]")
    private const val AR_DIGITS = "٠١٢٣٤٥٦٧٨٩"
    private const val FA_DIGITS = "۰۱۲۳۴۵۶۷۸۹"
    fun stripMarks(s: String) = s.replace(MARKS, "")
    fun latinDigits(s: String): String {
        val sb = StringBuilder(s.length)
        for (c in s) {
            val a = AR_DIGITS.indexOf(c); val p = FA_DIGITS.indexOf(c)
            if (a >= 0) sb.append(a) else if (p >= 0) sb.append(p) else sb.append(c)
        }
        return sb.toString()
    }
    fun normAr(s: String) = stripMarks(s).replace(Regex("[أإآٱ]"), "ا").replace("ى", "ي").replace("ؤ", "و").replace("ئ", "ي").replace("ة", "ه")
    fun norm(s: String) = normAr(latinDigits(s)).lowercase(java.util.Locale.ROOT)

    class Tok(val text: String, val start: Int, val end: Int)
    private val TOKEN = Regex("[\\p{L}\\p{M}\\p{N}]+(?:[+#]+)?(?:[.\\-'\u2019/][\\p{L}\\p{M}\\p{N}]+)*")
    fun tokens(s: String): List<Tok> = TOKEN.findAll(s).map { Tok(it.value, it.range.first, it.range.last + 1) }.toList()
    private val LN = Regex("[\\p{L}\\p{N}]")
    fun wordCount(s: String) = tokens(s).count { LN.containsMatchIn(it.text) }

    private val NUM_EN = setOf("one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "twenty", "thirty", "fifty", "hundred", "hundreds", "thousand", "thousands", "million", "millions", "billion", "dozen", "dozens", "double", "doubled", "triple", "tripled", "half")
    private val NUM_AR = setOf("ضعف", "ضعفين", "ضاعفت", "ضاعف", "ضاعفنا", "مليون", "ملايين", "الف", "الاف", "مئه", "ماءه", "مئات", "واحد", "اثنين", "ثلاثه", "اربعه", "خمسه", "عشره", "عشرات", "نصف", "مضاعفه")
    private val DIGIT_ANY = Regex("[0-9٠-٩۰-۹]")
    fun hasMetric(s: String): Boolean {
        if (DIGIT_ANY.containsMatchIn(s) || s.contains('%') || s.contains('٪')) return true
        for (t in tokens(s)) {
            val n = norm(t.text)
            if (n in NUM_EN || n in NUM_AR || arVariants(n).any { it in NUM_AR || it.replace(Regex("^(ب|ل)"), "") in NUM_AR }) return true
        }
        return false
    }
    fun arVariants(w: String): List<String> {
        val v = LinkedHashSet<String>(); v.add(w)
        if (w.length > 3 && w.startsWith("و")) v.add(w.substring(1))
        for (x in v.toList()) if (x.length > 4 && x.startsWith("ال")) v.add(x.substring(2))
        return v.toList()
    }
    private val LATIN_ONLY = Regex("^[a-z]+$"); private val AR_ONLY = Regex("^[\u0600-\u06FF]+$"); private val AR_PREFIX = Regex("^(وال|بال|لل|ال|فال|كال)")
    fun stem(t: String): String {
        if (LATIN_ONLY.matches(t)) {
            if (t.length > 4 && t.endsWith("ies")) return t.dropLast(3) + "y"
            if (t.length > 3 && t.endsWith("s") && !t.endsWith("ss")) return t.dropLast(1)
            return t
        }
        if (AR_ONLY.matches(t)) { val m = AR_PREFIX.find(t); return if (m != null && t.length - m.value.length >= 3) t.substring(m.value.length) else t }
        return t
    }
    class Shares(val latin: Int, val arabic: Int, val total: Int)
    fun letterShares(s: String): Shares {
        var latin = 0; var arabic = 0
        val str = stripMarks(s); var i = 0
        while (i < str.length) {
            val cp = str.codePointAt(i); i += Character.charCount(cp)
            if ((cp in 0x41..0x5A) || (cp in 0x61..0x7A) || (cp in 0xC0..0x24F)) latin++
            else if (((cp in 0x600..0x6FF) || (cp in 0x750..0x77F)) && Character.isLetter(cp)) arabic++
        }
        return Shares(latin, arabic, latin + arabic)
    }
    fun hash16(s: String): String {
        var a = 0x811c9dc5L; var b = 0x9e3779b1L; val m = 0xFFFFFFFFL
        for (i in s.indices) {
            val c = s[i].code.toLong()
            a = ((a xor c) * 0x01000193L) and m
            b = ((b xor (c + (i % 7))) * 0x01000193L) and m
        }
        return a.toString(16).padStart(8, '0') + b.toString(16).padStart(8, '0')
    }
    private val YM = Regex("^(\\d{4})(?:-(\\d{2}))?$")
    fun ymIndex(ym: String, end: Boolean): Long? {
        val m = YM.find(ym) ?: return null
        val mo = if (m.groupValues[2].isNotEmpty()) m.groupValues[2].toInt() else if (end) 12 else 1
        if (mo < 1 || mo > 12) return null
        return m.groupValues[1].toLong() * 12 + mo
    }
}
