package com.yakiquiz.app.data

import com.yakiquiz.app.model.DrillRound
import com.yakiquiz.app.model.FsrsCard
import com.yakiquiz.app.model.FsrsRating
import com.yakiquiz.app.model.FsrsState
import com.yakiquiz.app.model.VocabItem
import kotlin.math.max
import kotlin.math.pow
import kotlin.math.roundToLong

object FsrsEngine {

    private const val MIN_DIFFICULTY = 1.0
    private const val MAX_DIFFICULTY = 10.0
    private const val MIN_STABILITY = 0.5

    fun review(
        card: FsrsCard,
        rating: FsrsRating,
        todayEpochDay: Long
    ): FsrsCard {
        val elapsedDays = if (card.lastReviewEpochDay > 0L) {
            max(0L, todayEpochDay - card.lastReviewEpochDay).toDouble()
        } else {
            0.0
        }

        val currentStability = if (card.stability > 0.0) card.stability else 0.0
        val currentDifficulty = card.difficulty.coerceIn(MIN_DIFFICULTY, MAX_DIFFICULTY)

        var newDifficulty = currentDifficulty
        var newStability: Double
        var newLapses = card.lapses
        val newState: FsrsState
        val intervalDays: Long

        when (rating) {
            FsrsRating.AGAIN -> {
                if (card.state == FsrsState.REVIEW || card.state == FsrsState.RELEARNING) {
                    newLapses += 1
                }
                newState = if (card.reps == 0) FsrsState.LEARNING else FsrsState.RELEARNING
                newDifficulty = (currentDifficulty + 1.0).coerceIn(MIN_DIFFICULTY, MAX_DIFFICULTY)
                newStability = max(MIN_STABILITY, if (currentStability <= 0.0) 0.5 else currentStability * 0.4)
                intervalDays = 0L
            }

            FsrsRating.HARD -> {
                newState = if (card.state == FsrsState.NEW) FsrsState.LEARNING else FsrsState.REVIEW
                newDifficulty = (currentDifficulty + 0.3).coerceIn(MIN_DIFFICULTY, MAX_DIFFICULTY)
                newStability = if (currentStability <= 0.0) {
                    1.0
                } else {
                    val r = retrievability(card, todayEpochDay)
                    val growth = 1.2 + (1.0 - r) * 0.4
                    max(1.0, currentStability * growth)
                }
                intervalDays = max(1L, newStability.roundToLong())
            }

            FsrsRating.GOOD -> {
                newState = FsrsState.REVIEW
                newDifficulty = (currentDifficulty - 0.1).coerceIn(MIN_DIFFICULTY, MAX_DIFFICULTY)
                newStability = if (currentStability <= 0.0) {
                    3.0
                } else {
                    val bonus = if (elapsedDays >= currentStability * 0.5) 1.0 else 0.75
                    val factor = 1.6 + (MAX_DIFFICULTY - newDifficulty) * 0.12 * bonus
                    max(1.0, currentStability * factor)
                }
                intervalDays = max(1L, newStability.roundToLong())
            }

            FsrsRating.EASY -> {
                newState = FsrsState.REVIEW
                newDifficulty = (currentDifficulty - 0.4).coerceIn(MIN_DIFFICULTY, MAX_DIFFICULTY)
                newStability = if (currentStability <= 0.0) {
                    6.0
                } else {
                    val factor = 2.3 + (MAX_DIFFICULTY - newDifficulty) * 0.16
                    max(2.0, currentStability * factor)
                }
                intervalDays = max(2L, newStability.roundToLong())
            }
        }

        return card.copy(
            stability = newStability,
            difficulty = newDifficulty,
            reps = card.reps + 1,
            lapses = newLapses,
            state = newState,
            lastReviewEpochDay = todayEpochDay,
            dueEpochDay = todayEpochDay + intervalDays
        )
    }

    fun isDue(card: FsrsCard, todayEpochDay: Long): Boolean = card.dueEpochDay <= todayEpochDay

    fun retrievability(card: FsrsCard, todayEpochDay: Long): Double {
        if (card.stability <= 0.0 || card.lastReviewEpochDay <= 0L) return 1.0
        val elapsed = max(0L, todayEpochDay - card.lastReviewEpochDay).toDouble()
        if (elapsed <= 0.0) return 1.0
        return (1.0 + elapsed / (9.0 * card.stability)).pow(-1.0)
    }

    fun previewIntervals(card: FsrsCard, todayEpochDay: Long): Map<FsrsRating, Long> =
        FsrsRating.entries.associateWith { rating ->
            review(card, rating, todayEpochDay).dueEpochDay - todayEpochDay
        }

    fun dueCardIds(cards: Map<String, FsrsCard>, todayEpochDay: Long): List<String> =
        cards.values
            .filter { isDue(it, todayEpochDay) }
            .sortedBy { it.dueEpochDay }
            .map { it.id }

    fun nextRound(current: DrillRound, correct: Boolean): DrillRound? = when {
        !correct -> current
        current == DrillRound.AUDIO_TO_MEANING -> DrillRound.KANJI_TO_KANA
        current == DrillRound.KANJI_TO_KANA -> DrillRound.TYPING_SPELLING
        else -> null
    }

    fun matchVocabDrill(userInput: String, item: VocabItem, round: DrillRound): Boolean {
        return when (round) {
            DrillRound.AUDIO_TO_MEANING -> {
                val meaningParts = item.m.split(';', '；', '、', ',', '，')
                    .map { it.trim() }
                    .filter { it.isNotEmpty() }
                isSpellingMatch(userInput, listOf(item.m, item.w, item.r) + meaningParts)
            }
            DrillRound.KANJI_TO_KANA -> isSpellingMatch(userInput, listOf(item.r, item.w))
            DrillRound.TYPING_SPELLING -> isSpellingMatch(userInput, listOf(item.w, item.r))
        }
    }

    fun isSpellingMatch(userInput: String, acceptedAnswers: List<String>): Boolean {
        val normInput = normalizeAnswer(userInput)
        if (normInput.isEmpty()) return false
        val inputRomaji = normalizeRomajiVariants(kanaToRomaji(normInput))

        return acceptedAnswers.any { candidate ->
            val normCand = normalizeAnswer(candidate)
            if (normCand.isEmpty()) return@any false
            if (normInput == normCand) return@any true
            val candRomaji = normalizeRomajiVariants(kanaToRomaji(normCand))
            candRomaji.isNotEmpty() && inputRomaji == candRomaji
        }
    }

    fun normalizeAnswer(input: String): String {
        val sb = StringBuilder(input.length)
        for (ch in input.trim()) {
            val mapped = when (ch) {
                in 'Ａ'..'Ｚ' -> 'a' + (ch - 'Ａ')
                in 'ａ'..'ｚ' -> 'a' + (ch - 'ａ')
                in '０'..'９' -> '0' + (ch - '０')
                in 'A'..'Z' -> ch.lowercaseChar()
                in 'ァ'..'ヶ' -> Char(ch.code - 0x60)
                ' ', '\t', '\n', '　', '〜', '～', '・', '-', 'ー', '。', '、', '.', ',' -> null
                else -> ch
            }
            if (mapped != null) sb.append(mapped)
        }
        return sb.toString()
    }

    private fun normalizeRomajiVariants(romaji: String): String {
        return romaji
            .replace("chi", "ti")
            .replace("shi", "si")
            .replace("tsu", "tu")
            .replace("fu", "hu")
            .replace("ji", "zi")
            .replace("ja", "zya")
            .replace("ju", "zyu")
            .replace("jo", "zyo")
            .replace("sha", "sya")
            .replace("shu", "syu")
            .replace("sho", "syo")
            .replace("cha", "tya")
            .replace("chu", "tyu")
            .replace("cho", "tyo")
            .replace("ou", "o")
            .replace("oo", "o")
            .replace("uu", "u")
    }

    fun kanaToRomaji(input: String): String {
        val hira = normalizeAnswer(input)
        val sb = StringBuilder()
        var i = 0
        while (i < hira.length) {
            val ch = hira[i]
            if (ch == 'っ' && i + 1 < hira.length) {
                val nextRomaji = lookupKana(hira, i + 1).first
                if (nextRomaji.isNotEmpty()) {
                    sb.append(nextRomaji.first())
                }
                i++
                continue
            }
            val (rom, consumed) = lookupKana(hira, i)
            sb.append(rom)
            i += consumed
        }
        return sb.toString()
    }

    private fun lookupKana(text: String, index: Int): Pair<String, Int> {
        if (index + 1 < text.length) {
            val pair = text.substring(index, index + 2)
            DIGRAPH_ROMAJI[pair]?.let { return it to 2 }
        }
        val single = text[index]
        MONOGRAPH_ROMAJI[single]?.let { return it to 1 }
        return single.toString() to 1
    }

    private val DIGRAPH_ROMAJI = mapOf(
        "きゃ" to "kya", "きゅ" to "kyu", "きょ" to "kyo",
        "しゃ" to "sha", "しゅ" to "shu", "しょ" to "sho",
        "ちゃ" to "cha", "ちゅ" to "chu", "ちょ" to "cho",
        "にゃ" to "nya", "にゅ" to "nyu", "にょ" to "nyo",
        "ひゃ" to "hya", "ひゅ" to "hyu", "ひょ" to "hyo",
        "みゃ" to "mya", "みゅ" to "myu", "みょ" to "myo",
        "りゃ" to "rya", "りゅ" to "ryu", "りょ" to "ryo",
        "ぎゃ" to "gya", "ぎゅ" to "gyu", "ぎょ" to "gyo",
        "じゃ" to "ja", "じゅ" to "ju", "じょ" to "jo",
        "びゃ" to "bya", "びゅ" to "byu", "びょ" to "byo",
        "ぴゃ" to "pya", "ぴゅ" to "pyu", "ぴょ" to "pyo"
    )

    private val MONOGRAPH_ROMAJI = mapOf(
        'あ' to "a", 'い' to "i", 'う' to "u", 'え' to "e", 'お' to "o",
        'か' to "ka", 'き' to "ki", 'く' to "ku", 'け' to "ke", 'こ' to "ko",
        'さ' to "sa", 'し' to "shi", 'す' to "su", 'せ' to "se", 'そ' to "so",
        'た' to "ta", 'ち' to "chi", 'つ' to "tsu", 'て' to "te", 'と' to "to",
        'な' to "na", 'に' to "ni", 'ぬ' to "nu", 'ね' to "ne", 'の' to "no",
        'は' to "ha", 'ひ' to "hi", 'ふ' to "fu", 'へ' to "he", 'ほ' to "ho",
        'ま' to "ma", 'み' to "mi", 'む' to "mu", 'め' to "me", 'も' to "mo",
        'や' to "ya", 'ゆ' to "yu", 'よ' to "yo",
        'ら' to "ra", 'り' to "ri", 'る' to "ru", 'れ' to "re", 'ろ' to "ro",
        'わ' to "wa", 'を' to "wo", 'ん' to "n",
        'が' to "ga", 'ぎ' to "gi", 'ぐ' to "gu", 'げ' to "ge", 'ご' to "go",
        'ざ' to "za", 'じ' to "ji", 'ず' to "zu", 'ぜ' to "ze", 'ぞ' to "zo",
        'だ' to "da", 'ぢ' to "di", 'づ' to "du", 'で' to "de", 'ど' to "do",
        'ば' to "ba", 'び' to "bi", 'ぶ' to "bu", 'べ' to "be", 'ぼ' to "bo",
        'ぱ' to "pa", 'ぴ' to "pi", 'ぷ' to "pu", 'ぺ' to "pe", 'ぽ' to "po",
        'ぁ' to "a", 'ぃ' to "i", 'ぅ' to "u", 'ぇ' to "e", 'ぉ' to "o"
    )
}
