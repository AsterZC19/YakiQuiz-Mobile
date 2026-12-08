package com.yakiquiz.app

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.BackHandler
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.systemBarsPadding
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.AutoStories
import androidx.compose.material.icons.rounded.MenuBook
import androidx.compose.material.icons.rounded.Quiz
import androidx.compose.material.icons.rounded.Settings
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.vector.rememberVectorPainter
import androidx.core.splashscreen.SplashScreen.Companion.installSplashScreen
import com.moriafly.salt.ui.BottomBar
import com.moriafly.salt.ui.BottomBarItem
import com.moriafly.salt.ui.SaltTheme
import com.moriafly.salt.ui.UnstableSaltUiApi
import com.yakiquiz.app.audio.TtsController
import com.yakiquiz.app.data.CorpusRepository
import com.yakiquiz.app.data.ProgressStore
import com.yakiquiz.app.ui.dictionary.DictionaryScreen
import com.yakiquiz.app.ui.learn.LearnScreen
import com.yakiquiz.app.ui.practice.PracticeMode
import com.yakiquiz.app.ui.practice.PracticeScreen
import com.yakiquiz.app.ui.settings.SettingsScreen
import com.yakiquiz.app.ui.theme.YakiTheme

class MainActivity : ComponentActivity() {

    private lateinit var repository: CorpusRepository
    private lateinit var progressStore: ProgressStore
    private lateinit var ttsController: TtsController

    override fun onCreate(savedInstanceState: Bundle?) {
        installSplashScreen()
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()

        repository = CorpusRepository(this)
        progressStore = ProgressStore(this)
        ttsController = TtsController(this).apply { warmUp() }

        setContent {
            YakiQuizApp(
                repository = repository,
                progressStore = progressStore,
                tts = ttsController
            )
        }
    }

    override fun onDestroy() {
        ttsController.release()
        super.onDestroy()
    }
}

@OptIn(UnstableSaltUiApi::class)
@Composable
private fun YakiQuizApp(
    repository: CorpusRepository,
    progressStore: ProgressStore,
    tts: TtsController
) {
    val progress by progressStore.progress.collectAsState()
    LaunchedEffect(progress.settings.voiceStyleId) {
        tts.setStyleId(progress.settings.voiceStyleId)
    }
    var selectedTab by remember { mutableIntStateOf(0) }
    var pendingPracticeMode by remember { mutableStateOf<PracticeMode?>(null) }
    var pendingCustomVocabIds by remember { mutableStateOf<List<String>?>(null) }
    var pendingCustomTitle by remember { mutableStateOf<String?>(null) }

    YakiTheme(
        themeMode = progress.settings.themeMode,
        fontScale = progress.settings.fontScale
    ) {
        BackHandler(enabled = selectedTab != 0) {
            selectedTab = 0
        }

        Column(
            modifier = Modifier
                .fillMaxSize()
                .background(SaltTheme.colors.background)
                .systemBarsPadding()
        ) {
            Box(modifier = Modifier.weight(1f)) {
                when (selectedTab) {
                    0 -> LearnScreen(
                        repository = repository,
                        progressStore = progressStore,
                        tts = tts,
                        onOpenFsrsReview = {
                            pendingPracticeMode = PracticeMode.FSRS_VOCAB
                            pendingCustomVocabIds = null
                            pendingCustomTitle = null
                            selectedTab = 2
                        },
                        onPracticeLessonVocab = { title, vocabIds ->
                            pendingPracticeMode = PracticeMode.FSRS_VOCAB
                            pendingCustomVocabIds = vocabIds
                            pendingCustomTitle = title
                            selectedTab = 2
                        }
                    )

                    1 -> DictionaryScreen(
                        repository = repository,
                        progressStore = progressStore,
                        tts = tts
                    )

                    2 -> PracticeScreen(
                        repository = repository,
                        progressStore = progressStore,
                        tts = tts,
                        initialMode = pendingPracticeMode,
                        initialCustomVocabIds = pendingCustomVocabIds,
                        initialCustomTitle = pendingCustomTitle,
                        onConsumeInitialMode = {
                            pendingPracticeMode = null
                            pendingCustomVocabIds = null
                            pendingCustomTitle = null
                        }
                    )

                    3 -> SettingsScreen(
                        progressStore = progressStore,
                        tts = tts
                    )
                }
            }

            BottomBar {
                BottomBarItem(
                    state = selectedTab == 0,
                    onClick = { selectedTab = 0 },
                    painter = rememberVectorPainter(Icons.Rounded.AutoStories),
                    text = "学习"
                )
                BottomBarItem(
                    state = selectedTab == 1,
                    onClick = { selectedTab = 1 },
                    painter = rememberVectorPainter(Icons.Rounded.MenuBook),
                    text = "词典"
                )
                BottomBarItem(
                    state = selectedTab == 2,
                    onClick = { selectedTab = 2 },
                    painter = rememberVectorPainter(Icons.Rounded.Quiz),
                    text = "练习"
                )
                BottomBarItem(
                    state = selectedTab == 3,
                    onClick = { selectedTab = 3 },
                    painter = rememberVectorPainter(Icons.Rounded.Settings),
                    text = "设置"
                )
            }
        }
    }
}
