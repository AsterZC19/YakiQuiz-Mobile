package com.yakiquiz.app.audio

import android.content.Context
import android.media.AudioAttributes
import android.media.MediaPlayer
import android.speech.tts.TextToSpeech
import com.yakiquiz.app.AppLogger
import com.yakiquiz.app.JaTtsEngine
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.coroutines.suspendCancellableCoroutine
import java.util.Locale
import java.util.concurrent.atomic.AtomicInteger
import kotlin.coroutines.resume

data class VoiceOption(
    val styleId: Int,
    val name: String,
    val style: String
) {
    val label: String get() = "$name · $style"
}

data class TtsStatus(
    val state: String = "idle",
    val isReady: Boolean = false,
    val isSpeaking: Boolean = false,
    val activeId: Int = 0,
    val lastError: String? = null
)

class TtsController(context: Context) {

    private val appContext = context.applicationContext
    private val engine = JaTtsEngine(appContext)
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate)
    private val nextId = AtomicInteger(1)

    private var mediaPlayer: MediaPlayer? = null
    private var loopJob: Job? = null
    private var systemTts: TextToSpeech? = null
    private var systemTtsReady = false

    private val _status = MutableStateFlow(TtsStatus())
    val status: StateFlow<TtsStatus> = _status.asStateFlow()

    init {
        AppLogger.init(appContext)
        initSystemTtsProbe()
    }

    private fun initSystemTtsProbe() {
        runCatching {
            systemTts = TextToSpeech(appContext) { initStatus ->
                if (initStatus == TextToSpeech.SUCCESS) {
                    val result = systemTts?.isLanguageAvailable(Locale.JAPANESE) ?: TextToSpeech.LANG_MISSING_DATA
                    systemTtsReady = result >= TextToSpeech.LANG_AVAILABLE
                    engine.setSystemJapaneseAvailable(systemTtsReady)
                    if (systemTtsReady) {
                        systemTts?.language = Locale.JAPANESE
                    }
                }
            }
        }
    }

    fun warmUp() {
        if (engine.isReady()) {
            _status.update { it.copy(state = engine.state(), isReady = true, lastError = null) }
            return
        }
        _status.update { it.copy(state = "loading", lastError = null) }
        engine.warmUp(
            {
                _status.update {
                    it.copy(
                        state = engine.state(),
                        isReady = engine.isReady(),
                        lastError = null
                    )
                }
            },
            {
                _status.update {
                    it.copy(
                        state = engine.state(),
                        isReady = engine.isReady() || systemTtsReady,
                        lastError = "VOICEVOX warmup failed (${engine.state()})"
                    )
                }
            }
        )
    }

    fun speak(text: String, rate: Float = 1.0f, isKana: Boolean = false) {
        val cleaned = text.trim()
        if (cleaned.isEmpty()) return
        stop()
        val id = nextId.getAndIncrement()
        speakInternal(cleaned, rate, isKana, id)
    }

    fun preSynthesize(text: String, rate: Float = 1.0f, isKana: Boolean = false) {
        val cleaned = text.trim()
        if (cleaned.isEmpty() || !engine.isReady()) return
        val clampedRate = JaTtsEngine.clampRate(rate)
        engine.preSynthesize(cleaned, clampedRate, isKana)
    }

    fun speakKana(romaji: String, fallbackKana: String = "") {
        stop()
        val stem = romaji.trim().lowercase()
        if (stem.isNotEmpty() && playKanaAsset(stem)) {
            return
        }
        val target = fallbackKana.ifBlank { romaji }.trim()
        if (target.isNotEmpty()) {
            speak(target, rate = 1.0f, isKana = true)
        }
    }

    fun speakLoop(text: String, rate: Float = 1.0f, times: Int = 3) {
        val cleaned = text.trim()
        if (cleaned.isEmpty() || times <= 0) return
        stop()
        loopJob = scope.launch {
            repeat(times) { index ->
                val id = nextId.getAndIncrement()
                speakAndAwait(cleaned, rate, isKana = false, id = id)
                if (index < times - 1) {
                    delay(350L)
                }
            }
        }
    }

    fun stop() {
        loopJob?.cancel()
        loopJob = null
        stopMediaPlayer()
        runCatching { engine.stop() }
        runCatching { systemTts?.stop() }
        _status.update { it.copy(isSpeaking = false, activeId = 0) }
    }

    fun setStyleId(styleId: Int) {
        engine.setStyleId(styleId)
    }

    fun buildDiagnosticsReport(): String = AppLogger.buildReport(engine.getCapabilitiesJson())

    companion object {
        val availableVoices: List<VoiceOption> = listOf(
            VoiceOption(styleId = 2, name = "四国めたん", style = "ノーマル（默认）"),
            VoiceOption(styleId = 0, name = "四国めたん", style = "あまあま"),
            VoiceOption(styleId = 6, name = "四国めたん", style = "ツンツン"),
            VoiceOption(styleId = 4, name = "四国めたん", style = "セクシー"),
            VoiceOption(styleId = 8, name = "春日部つむぎ", style = "ノーマル"),
            VoiceOption(styleId = 10, name = "雨晴はう", style = "ノーマル"),
            VoiceOption(styleId = 3, name = "ずんだもん", style = "ノーマル"),
            VoiceOption(styleId = 1, name = "ずんだもん", style = "あまあま")
        )

        fun voiceLabel(styleId: Int): String =
            (availableVoices.firstOrNull { it.styleId == styleId } ?: availableVoices.first()).label
    }

    fun release() {
        stop()
        scope.cancel()
        runCatching { engine.release() }
        runCatching { systemTts?.shutdown() }
        systemTts = null
    }

    private fun playKanaAsset(stem: String): Boolean {
        return runCatching {
            val afd = appContext.assets.openFd("audio/kana/$stem.mp3")
            val mp = MediaPlayer().apply {
                setAudioAttributes(
                    AudioAttributes.Builder()
                        .setUsage(AudioAttributes.USAGE_MEDIA)
                        .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
                        .build()
                )
                setDataSource(afd.fileDescriptor, afd.startOffset, afd.length)
                afd.close()
                setOnCompletionListener { player ->
                    player.release()
                    if (mediaPlayer === player) {
                        mediaPlayer = null
                    }
                    _status.update { it.copy(isSpeaking = false, activeId = 0) }
                }
                setOnErrorListener { player, _, _ ->
                    player.release()
                    if (mediaPlayer === player) {
                        mediaPlayer = null
                    }
                    _status.update { it.copy(isSpeaking = false, activeId = 0) }
                    true
                }
                prepare()
                start()
            }
            mediaPlayer = mp
            val id = nextId.getAndIncrement()
            _status.update { it.copy(isSpeaking = true, activeId = id, lastError = null) }
            true
        }.getOrDefault(false)
    }

    private fun stopMediaPlayer() {
        mediaPlayer?.let { mp ->
            runCatching {
                if (mp.isPlaying) mp.stop()
                mp.release()
            }
        }
        mediaPlayer = null
    }

    private fun speakInternal(
        text: String,
        rate: Float,
        isKana: Boolean,
        id: Int,
        onFinished: (() -> Unit)? = null
    ) {
        val clampedRate = JaTtsEngine.clampRate(rate)
        if (engine.isReady()) {
            val accepted = engine.speak(text, clampedRate, isKana, id, object : JaTtsEngine.Callback {
                override fun onStart(utteranceId: Int) {
                    _status.update {
                        it.copy(
                            state = engine.state(),
                            isReady = true,
                            isSpeaking = true,
                            activeId = utteranceId,
                            lastError = null
                        )
                    }
                }

                override fun onDone(utteranceId: Int) {
                    _status.update {
                        it.copy(isSpeaking = false, activeId = 0)
                    }
                    onFinished?.invoke()
                }

                override fun onError(utteranceId: Int, reason: String) {
                    _status.update {
                        it.copy(isSpeaking = false, activeId = 0, lastError = reason)
                    }
                    onFinished?.invoke()
                }
            })
            if (accepted) return
        }

        if (systemTtsReady && systemTts != null) {
            systemTts?.setSpeechRate(clampedRate)
            _status.update { it.copy(isSpeaking = true, activeId = id, lastError = null) }
            systemTts?.speak(text, TextToSpeech.QUEUE_FLUSH, null, id.toString())
            onFinished?.invoke()
            return
        }

        _status.update {
            it.copy(
                state = engine.state(),
                isSpeaking = false,
                activeId = 0,
                lastError = "TTS engine not ready (${engine.state()})"
            )
        }
        onFinished?.invoke()
    }

    private suspend fun speakAndAwait(text: String, rate: Float, isKana: Boolean, id: Int) {
        suspendCancellableCoroutine { cont ->
            speakInternal(text, rate, isKana, id) {
                if (cont.isActive) {
                    cont.resume(Unit)
                }
            }
            cont.invokeOnCancellation {
                runCatching { engine.stop() }
            }
        }
    }
}
