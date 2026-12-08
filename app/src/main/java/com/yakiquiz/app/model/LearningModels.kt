package com.yakiquiz.app.model

import kotlinx.serialization.Serializable

@Serializable
enum class ThemeMode {
    SYSTEM,
    LIGHT,
    DARK
}

@Serializable
enum class FontScale(val multiplier: Float) {
    SMALL(0.9f),
    NORMAL(1.0f),
    LARGE(1.15f)
}

@Serializable
data class AppSettings(
    val themeMode: ThemeMode = ThemeMode.SYSTEM,
    val fontScale: FontScale = FontScale.NORMAL,
    val ttsRate: Float = 1.0f,
    val autoPlayAudio: Boolean = true,
    val hapticFeedback: Boolean = true,
    val dailyGoal: Int = 20,
    val targetLevel: String = "N5",
    val shuffleVocab: Boolean = true,
    val autoAdvanceOnCorrect: Boolean = false,
    val sessionSize: Int = 20,
    val voiceStyleId: Int = 2
)

@Serializable
enum class FsrsRating(val value: Int) {
    AGAIN(1),
    HARD(2),
    GOOD(3),
    EASY(4)
}

@Serializable
enum class FsrsState {
    NEW,
    LEARNING,
    REVIEW,
    RELEARNING
}

@Serializable
data class FsrsCard(
    val id: String,
    val stability: Double = 0.0,
    val difficulty: Double = 5.0,
    val reps: Int = 0,
    val lapses: Int = 0,
    val state: FsrsState = FsrsState.NEW,
    val lastReviewEpochDay: Long = 0L,
    val dueEpochDay: Long = 0L
)

@Serializable
enum class DrillRound(val roundNumber: Int) {
    AUDIO_TO_MEANING(1),
    KANJI_TO_KANA(2),
    TYPING_SPELLING(3)
}

@Serializable
data class UserProgress(
    val learnedVocabIds: Set<String> = emptySet(),
    val favoriteVocabIds: Set<String> = emptySet(),
    val learnedKanjiChars: Set<String> = emptySet(),
    val favoriteKanjiChars: Set<String> = emptySet(),
    val completedLessonIds: Set<String> = emptySet(),
    val completedQuestionIds: Set<String> = emptySet(),
    val wrongQuestionIds: Set<String> = emptySet(),
    val learnedGrammarIds: Set<String> = emptySet(),
    val favoriteGrammarIds: Set<String> = emptySet(),
    val masteredKana: Set<String> = emptySet(),
    val fsrsCards: Map<String, FsrsCard> = emptyMap(),
    val streakDays: Int = 0,
    val lastStudyEpochDay: Long = 0L,
    val todayReviewedCount: Int = 0,
    val wrongVocabIds: Set<String> = emptySet(),
    val dailyReviewDate: Long = 0L,
    val dailyReviewCount: Int = 0,
    val labHistory: List<String> = emptyList(),
    val labFavorites: List<String> = emptyList(),
    val settings: AppSettings = AppSettings()
)

@Serializable
data class BackupPayload(
    val version: Int = 1,
    val exportedAtMillis: Long = 0L,
    val progress: UserProgress
)
