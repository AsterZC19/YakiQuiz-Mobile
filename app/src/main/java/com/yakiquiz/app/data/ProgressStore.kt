package com.yakiquiz.app.data

import android.content.Context
import com.yakiquiz.app.model.AppSettings
import com.yakiquiz.app.model.BackupPayload
import com.yakiquiz.app.model.FsrsCard
import com.yakiquiz.app.model.FsrsRating
import com.yakiquiz.app.model.UserProgress
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.serialization.json.Json
import java.io.File
import java.time.LocalDate

class ProgressStore(context: Context) {

    private val appContext = context.applicationContext
    private val progressFile = File(appContext.filesDir, "progress.json")
    private val tempFile = File(appContext.filesDir, "progress.json.tmp")
    private val ioScope = CoroutineScope(SupervisorJob() + Dispatchers.IO)
    private val writeMutex = Mutex()

    private val json = Json {
        ignoreUnknownKeys = true
        isLenient = true
        encodeDefaults = true
        prettyPrint = false
    }

    private val _progress = MutableStateFlow(loadInitial())
    val progress: StateFlow<UserProgress> = _progress.asStateFlow()

    fun current(): UserProgress = _progress.value

    fun markVocabLearned(vocabId: String, learned: Boolean = true) {
        mutate { current ->
            val next = if (learned) current.learnedVocabIds + vocabId else current.learnedVocabIds - vocabId
            bumpActivity(current.copy(learnedVocabIds = next))
        }
    }

    fun toggleVocabFavorite(vocabId: String) {
        mutate { current ->
            val next = if (vocabId in current.favoriteVocabIds) {
                current.favoriteVocabIds - vocabId
            } else {
                current.favoriteVocabIds + vocabId
            }
            current.copy(favoriteVocabIds = next)
        }
    }

    fun markKanjiLearned(kanjiChar: String, learned: Boolean = true) {
        mutate { current ->
            val next = if (learned) current.learnedKanjiChars + kanjiChar else current.learnedKanjiChars - kanjiChar
            bumpActivity(current.copy(learnedKanjiChars = next))
        }
    }

    fun toggleKanjiFavorite(kanjiChar: String) {
        mutate { current ->
            val next = if (kanjiChar in current.favoriteKanjiChars) {
                current.favoriteKanjiChars - kanjiChar
            } else {
                current.favoriteKanjiChars + kanjiChar
            }
            current.copy(favoriteKanjiChars = next)
        }
    }

    fun markLessonDone(lessonId: String, done: Boolean = true) {
        mutate { current ->
            val next = if (done) current.completedLessonIds + lessonId else current.completedLessonIds - lessonId
            bumpActivity(current.copy(completedLessonIds = next))
        }
    }

    fun markQuestionDone(questionId: String, correct: Boolean) {
        mutate { current ->
            val done = current.completedQuestionIds + questionId
            val wrong = if (correct) {
                current.wrongQuestionIds - questionId
            } else {
                current.wrongQuestionIds + questionId
            }
            bumpActivity(current.copy(completedQuestionIds = done, wrongQuestionIds = wrong))
        }
    }

    fun markGrammarLearned(grammarId: String, learned: Boolean = true) {
        mutate { current ->
            val next = if (learned) current.learnedGrammarIds + grammarId else current.learnedGrammarIds - grammarId
            bumpActivity(current.copy(learnedGrammarIds = next))
        }
    }

    fun toggleGrammarFavorite(grammarId: String) {
        mutate { current ->
            val next = if (grammarId in current.favoriteGrammarIds) {
                current.favoriteGrammarIds - grammarId
            } else {
                current.favoriteGrammarIds + grammarId
            }
            current.copy(favoriteGrammarIds = next)
        }
    }

    fun toggleKanaMastered(kana: String) {
        mutate { current ->
            val next = if (kana in current.masteredKana) {
                current.masteredKana - kana
            } else {
                current.masteredKana + kana
            }
            bumpActivity(current.copy(masteredKana = next))
        }
    }

    fun recordFsrsReview(
        cardId: String,
        rating: FsrsRating,
        todayEpochDay: Long = LocalDate.now().toEpochDay()
    ) {
        mutate { current ->
            val existing = current.fsrsCards[cardId] ?: FsrsCard(id = cardId)
            val updated = FsrsEngine.review(existing, rating, todayEpochDay)
            val nextCards = current.fsrsCards + (cardId to updated)
            val nextLearned = if (rating != FsrsRating.AGAIN) {
                current.learnedVocabIds + cardId
            } else {
                current.learnedVocabIds
            }
            val nextWrong = if (rating != FsrsRating.AGAIN) {
                current.wrongVocabIds - cardId
            } else {
                current.wrongVocabIds
            }
            val nextDailyCount = if (current.dailyReviewDate == todayEpochDay) {
                current.dailyReviewCount + 1
            } else {
                1
            }
            bumpActivity(
                current.copy(
                    fsrsCards = nextCards,
                    learnedVocabIds = nextLearned,
                    wrongVocabIds = nextWrong,
                    dailyReviewDate = todayEpochDay,
                    dailyReviewCount = nextDailyCount
                ),
                todayEpochDay
            )
        }
    }

    fun recordVocabWrong(vocabId: String) {
        mutate { current ->
            current.copy(wrongVocabIds = current.wrongVocabIds + vocabId)
        }
    }

    fun clearVocabWrong(vocabId: String) {
        mutate { current ->
            if (vocabId !in current.wrongVocabIds) current
            else current.copy(wrongVocabIds = current.wrongVocabIds - vocabId)
        }
    }

    fun markVocabMastered(
        vocabId: String,
        todayEpochDay: Long = LocalDate.now().toEpochDay()
    ) {
        recordFsrsReview(vocabId, FsrsRating.EASY, todayEpochDay)
    }

    fun todayReviewCount(
        progress: UserProgress = current(),
        todayEpochDay: Long = LocalDate.now().toEpochDay()
    ): Int {
        return if (progress.dailyReviewDate == todayEpochDay) progress.dailyReviewCount else 0
    }

    fun addLabHistory(text: String) {
        val cleaned = text.trim()
        if (cleaned.isEmpty()) return
        mutate { current ->
            val next = (listOf(cleaned) + current.labHistory.filterNot { it == cleaned })
                .take(MAX_LAB_HISTORY)
            current.copy(labHistory = next)
        }
    }

    fun toggleLabFavorite(text: String) {
        val cleaned = text.trim()
        if (cleaned.isEmpty()) return
        mutate { current ->
            val next = if (cleaned in current.labFavorites) {
                current.labFavorites - cleaned
            } else {
                listOf(cleaned) + current.labFavorites
            }
            current.copy(labFavorites = next)
        }
    }

    fun clearLabHistory() {
        mutate { current ->
            if (current.labHistory.isEmpty()) current else current.copy(labHistory = emptyList())
        }
    }

    fun updateSettings(transform: (AppSettings) -> AppSettings) {
        mutate { current ->
            current.copy(settings = transform(current.settings))
        }
    }

    fun setTargetLevel(level: String) {
        val normalized = level.trim().uppercase()
        if (normalized !in VALID_TARGET_LEVELS) return
        updateSettings { it.copy(targetLevel = normalized) }
    }

    fun setShuffleVocab(shuffle: Boolean) {
        updateSettings { it.copy(shuffleVocab = shuffle) }
    }

    fun setAutoAdvanceOnCorrect(enabled: Boolean) {
        updateSettings { it.copy(autoAdvanceOnCorrect = enabled) }
    }

    fun setSessionSize(size: Int) {
        val clamped = VALID_SESSION_SIZES.minByOrNull { kotlin.math.abs(it - size) } ?: 20
        updateSettings { it.copy(sessionSize = clamped) }
    }

    fun setDailyGoal(goal: Int) {
        val clamped = VALID_DAILY_GOALS.minByOrNull { kotlin.math.abs(it - goal) } ?: 20
        updateSettings { it.copy(dailyGoal = clamped) }
    }

    fun setVoiceStyleId(styleId: Int) {
        updateSettings { it.copy(voiceStyleId = styleId) }
    }

    companion object {
        private val VALID_TARGET_LEVELS = setOf("S0", "N5", "N4", "N3", "N2", "N1")
        private val VALID_SESSION_SIZES = listOf(10, 20, 30, 50)
        private val VALID_DAILY_GOALS = listOf(10, 20, 30, 50, 100)
        private const val MAX_LAB_HISTORY = 20
    }

    fun exportJson(): String {
        val payload = BackupPayload(
            version = 1,
            exportedAtMillis = System.currentTimeMillis(),
            progress = _progress.value
        )
        return json.encodeToString(BackupPayload.serializer(), payload)
    }

    fun importJson(rawJson: String): Result<UserProgress> = runCatching {
        val trimmed = rawJson.trim()
        val imported = runCatching {
            json.decodeFromString(BackupPayload.serializer(), trimmed).progress
        }.getOrElse {
            json.decodeFromString(UserProgress.serializer(), trimmed)
        }
        _progress.value = imported
        persistAsync(imported)
        imported
    }

    fun resetProgress() {
        val fresh = UserProgress(settings = _progress.value.settings)
        _progress.value = fresh
        persistAsync(fresh)
    }

    private fun bumpActivity(
        state: UserProgress,
        todayEpochDay: Long = LocalDate.now().toEpochDay()
    ): UserProgress {
        val prevDay = state.lastStudyEpochDay
        val newStreak = when {
            prevDay == todayEpochDay -> maxOf(1, state.streakDays)
            prevDay == todayEpochDay - 1 -> state.streakDays + 1
            else -> 1
        }
        val newTodayCount = if (prevDay == todayEpochDay) state.todayReviewedCount + 1 else 1
        return state.copy(
            streakDays = newStreak,
            lastStudyEpochDay = todayEpochDay,
            todayReviewedCount = newTodayCount
        )
    }

    private fun mutate(transform: (UserProgress) -> UserProgress) {
        var snapshot: UserProgress? = null
        _progress.update { current ->
            transform(current).also { snapshot = it }
        }
        snapshot?.let { persistAsync(it) }
    }

    private fun persistAsync(snapshot: UserProgress) {
        ioScope.launch {
            writeMutex.withLock {
                runCatching {
                    progressFile.parentFile?.mkdirs()
                    tempFile.writeText(
                        json.encodeToString(UserProgress.serializer(), snapshot),
                        Charsets.UTF_8
                    )
                    if (!tempFile.renameTo(progressFile)) {
                        progressFile.writeText(tempFile.readText(Charsets.UTF_8), Charsets.UTF_8)
                        tempFile.delete()
                    }
                }
            }
        }
    }

    private fun loadInitial(): UserProgress {
        if (!progressFile.exists()) return UserProgress()
        return runCatching {
            json.decodeFromString(
                UserProgress.serializer(),
                progressFile.readText(Charsets.UTF_8)
            )
        }.getOrDefault(UserProgress())
    }
}
