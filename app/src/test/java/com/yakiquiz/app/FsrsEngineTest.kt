package com.yakiquiz.app

import com.yakiquiz.app.data.FsrsEngine
import com.yakiquiz.app.model.DrillRound
import com.yakiquiz.app.model.FsrsCard
import com.yakiquiz.app.model.FsrsRating
import com.yakiquiz.app.model.FsrsState
import com.yakiquiz.app.model.VocabItem
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class FsrsEngineTest {

    @Test
    fun newCard_ratingsProduceExpectedInitialStatesAndIntervals() {
        val today = 20000L
        val card = FsrsCard(id = "会う|あう|N5")

        val again = FsrsEngine.review(card, FsrsRating.AGAIN, today)
        assertEquals(FsrsState.LEARNING, again.state)
        assertEquals(today, again.dueEpochDay)
        assertEquals(1, again.reps)

        val hard = FsrsEngine.review(card, FsrsRating.HARD, today)
        assertEquals(FsrsState.LEARNING, hard.state)
        assertTrue(hard.dueEpochDay >= today + 1)

        val good = FsrsEngine.review(card, FsrsRating.GOOD, today)
        assertEquals(FsrsState.REVIEW, good.state)
        assertEquals(today + 3L, good.dueEpochDay)

        val easy = FsrsEngine.review(card, FsrsRating.EASY, today)
        assertEquals(FsrsState.REVIEW, easy.state)
        assertEquals(today + 6L, easy.dueEpochDay)
    }

    @Test
    fun reviewCard_lapseIncrementsLapsesAndEntersRelearning() {
        val day0 = 20000L
        val card0 = FsrsCard(id = "食べる|たべる|N5")
        val card1 = FsrsEngine.review(card0, FsrsRating.GOOD, day0)
        assertEquals(FsrsState.REVIEW, card1.state)

        val day3 = day0 + 3L
        val lapsed = FsrsEngine.review(card1, FsrsRating.AGAIN, day3)
        assertEquals(FsrsState.RELEARNING, lapsed.state)
        assertEquals(1, lapsed.lapses)
        assertEquals(day3, lapsed.dueEpochDay)
        assertTrue(lapsed.stability < card1.stability)
    }

    @Test
    fun dueCardIds_filtersAndSortsByDueEpochDay() {
        val today = 20010L
        val cards = mapOf(
            "later" to FsrsCard(id = "later", dueEpochDay = today + 2),
            "oldest" to FsrsCard(id = "oldest", dueEpochDay = today - 3),
            "today" to FsrsCard(id = "today", dueEpochDay = today)
        )

        val due = FsrsEngine.dueCardIds(cards, today)
        assertEquals(listOf("oldest", "today"), due)
        assertTrue(FsrsEngine.isDue(cards.getValue("today"), today))
        assertFalse(FsrsEngine.isDue(cards.getValue("later"), today))
    }

    @Test
    fun previewIntervals_ordersMonotonically() {
        val today = 20000L
        val card = FsrsCard(id = "本|ほん|N5")
        val preview = FsrsEngine.previewIntervals(card, today)

        assertEquals(0L, preview.getValue(FsrsRating.AGAIN))
        assertTrue(preview.getValue(FsrsRating.HARD) <= preview.getValue(FsrsRating.GOOD))
        assertTrue(preview.getValue(FsrsRating.GOOD) < preview.getValue(FsrsRating.EASY))
    }

    @Test
    fun drillRounds_advanceOnCorrectAndHoldOnIncorrect() {
        assertEquals(
            DrillRound.KANJI_TO_KANA,
            FsrsEngine.nextRound(DrillRound.AUDIO_TO_MEANING, correct = true)
        )
        assertEquals(
            DrillRound.TYPING_SPELLING,
            FsrsEngine.nextRound(DrillRound.KANJI_TO_KANA, correct = true)
        )
        assertNull(FsrsEngine.nextRound(DrillRound.TYPING_SPELLING, correct = true))
        assertEquals(
            DrillRound.AUDIO_TO_MEANING,
            FsrsEngine.nextRound(DrillRound.AUDIO_TO_MEANING, correct = false)
        )
    }

    @Test
    fun spellingMatch_supportsKanaKatakanaRomajiAndFullWidth() {
        assertTrue(FsrsEngine.isSpellingMatch("あう", listOf("あう")))
        assertTrue(FsrsEngine.isSpellingMatch("アウ", listOf("あう")))
        assertTrue(FsrsEngine.isSpellingMatch("au", listOf("あう")))
        assertTrue(FsrsEngine.isSpellingMatch("ＡＵ", listOf("あう")))
        assertTrue(FsrsEngine.isSpellingMatch("shimbun".replace("m", "n"), listOf("しんぶん")))
        assertTrue(FsrsEngine.isSpellingMatch("tiisai", listOf("ちいさい")))
        assertTrue(FsrsEngine.isSpellingMatch("kitte", listOf("きって")))
        assertFalse(FsrsEngine.isSpellingMatch("taberu", listOf("あう")))
    }

    @Test
    fun matchVocabDrill_validatesAllThreeRounds() {
        val item = VocabItem(
            w = "会う",
            r = "あう",
            p = "动词",
            lv = "N5",
            m = "相遇；碰面；见面"
        )

        assertTrue(FsrsEngine.matchVocabDrill("相遇", item, DrillRound.AUDIO_TO_MEANING))
        assertTrue(FsrsEngine.matchVocabDrill("au", item, DrillRound.KANJI_TO_KANA))
        assertTrue(FsrsEngine.matchVocabDrill("会う", item, DrillRound.TYPING_SPELLING))
        assertTrue(FsrsEngine.matchVocabDrill("あう", item, DrillRound.TYPING_SPELLING))
        assertFalse(FsrsEngine.matchVocabDrill("食べる", item, DrillRound.TYPING_SPELLING))
    }

    @Test
    fun kanaToRomaji_convertsKanaForDictionarySearch() {
        assertEquals("taberu", FsrsEngine.kanaToRomaji("たべる"))
        assertEquals("shashin", FsrsEngine.kanaToRomaji("しゃしん"))
        assertEquals("nihongo", FsrsEngine.kanaToRomaji("にほんご"))
        assertEquals("kippu", FsrsEngine.kanaToRomaji("きっぷ"))
    }
}
