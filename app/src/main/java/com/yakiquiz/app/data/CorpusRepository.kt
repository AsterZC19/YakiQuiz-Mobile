package com.yakiquiz.app.data

import android.content.Context
import com.yakiquiz.app.model.CorpusStats
import com.yakiquiz.app.model.GrammarItem
import com.yakiquiz.app.model.KanaAidData
import com.yakiquiz.app.model.KanaData
import com.yakiquiz.app.model.KanaFlatData
import com.yakiquiz.app.model.KanjiItem
import com.yakiquiz.app.model.LessonItem
import com.yakiquiz.app.model.QuestionItem
import com.yakiquiz.app.model.VocabItem
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import kotlinx.serialization.json.Json

class CorpusRepository(context: Context) {

    private val appContext = context.applicationContext
    private val json = Json {
        ignoreUnknownKeys = true
        isLenient = true
    }

    private val mutex = Mutex()

    @Volatile private var vocabCache: List<VocabItem>? = null
    @Volatile private var kanjiCache: List<KanjiItem>? = null
    @Volatile private var kanaCache: KanaData? = null
    @Volatile private var kanaFlatCache: KanaFlatData? = null
    @Volatile private var kanaAidCache: KanaAidData? = null
    @Volatile private var kanaStrokesCache: Map<String, List<String>>? = null
    @Volatile private var kanaAudioCache: Map<String, String>? = null
    @Volatile private var lessonsCache: List<LessonItem>? = null
    @Volatile private var grammarsCache: List<GrammarItem>? = null
    @Volatile private var questionsCache: List<QuestionItem>? = null
    @Volatile private var statsCache: CorpusStats? = null

    suspend fun getVocab(): List<VocabItem> = vocabCache ?: mutex.withLock {
        vocabCache ?: loadAsset<List<VocabItem>>("data/vocab.json").also { vocabCache = it }
    }

    suspend fun getKanji(): List<KanjiItem> = kanjiCache ?: mutex.withLock {
        kanjiCache ?: loadAsset<List<KanjiItem>>("data/kanji.json").also { kanjiCache = it }
    }

    suspend fun getKana(): KanaData = kanaCache ?: mutex.withLock {
        kanaCache ?: loadAsset<KanaData>("data/kana.json").also { kanaCache = it }
    }

    suspend fun getKanaFlat(): KanaFlatData = kanaFlatCache ?: mutex.withLock {
        kanaFlatCache ?: loadAsset<KanaFlatData>("data/kana_flat.json").also { kanaFlatCache = it }
    }

    suspend fun getKanaAid(): KanaAidData = kanaAidCache ?: mutex.withLock {
        kanaAidCache ?: loadAsset<KanaAidData>("data/kana_aid.json").also { kanaAidCache = it }
    }

    suspend fun getKanaStrokes(): Map<String, List<String>> = kanaStrokesCache ?: mutex.withLock {
        kanaStrokesCache ?: loadAsset<Map<String, List<String>>>("data/kana_strokes.json")
            .also { kanaStrokesCache = it }
    }

    suspend fun getKanaAudioMap(): Map<String, String> = kanaAudioCache ?: mutex.withLock {
        kanaAudioCache ?: loadAsset<Map<String, String>>("data/kana_audio.json")
            .also { kanaAudioCache = it }
    }

    suspend fun getLessons(): List<LessonItem> = lessonsCache ?: mutex.withLock {
        lessonsCache ?: loadAsset<List<LessonItem>>("data/lessons.json").also { lessonsCache = it }
    }

    suspend fun getGrammars(): List<GrammarItem> = grammarsCache ?: mutex.withLock {
        grammarsCache ?: loadAsset<List<GrammarItem>>("data/grammars.json")
            .also { grammarsCache = it }
    }

    suspend fun getQuestions(): List<QuestionItem> = questionsCache ?: mutex.withLock {
        questionsCache ?: loadAsset<List<QuestionItem>>("data/questions.json")
            .also { questionsCache = it }
    }

    suspend fun getStats(): CorpusStats = statsCache ?: mutex.withLock {
        statsCache ?: loadAsset<CorpusStats>("data/stats.json").also { statsCache = it }
    }

    private suspend inline fun <reified T> loadAsset(assetPath: String): T =
        withContext(Dispatchers.IO) {
            appContext.assets.open(assetPath).bufferedReader(Charsets.UTF_8).use { reader ->
                json.decodeFromString<T>(reader.readText())
            }
        }
}
