package com.yakiquiz.app.ui.practice

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.AutoAwesome
import androidx.compose.material.icons.rounded.Quiz
import androidx.compose.material.icons.rounded.Translate
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.vector.rememberVectorPainter
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.moriafly.salt.ui.Item
import com.moriafly.salt.ui.ItemOuterTitle
import com.moriafly.salt.ui.ItemValue
import com.moriafly.salt.ui.RoundedColumn
import com.moriafly.salt.ui.SaltTheme
import com.moriafly.salt.ui.Text
import com.moriafly.salt.ui.TitleBar
import com.moriafly.salt.ui.UnstableSaltUiApi
import com.yakiquiz.app.audio.TtsController
import com.yakiquiz.app.data.CorpusRepository
import com.yakiquiz.app.data.FsrsEngine
import com.yakiquiz.app.data.ProgressStore
import java.time.LocalDate

enum class PracticeMode {
    HUB,
    FSRS_VOCAB,
    KANA_DRILL,
    GRAMMAR_QUIZ
}

private val PRACTICE_LEVELS = listOf("全部", "N5", "N4", "N3", "N2", "N1")

private fun mapTargetToJlptLevel(targetLevel: String): String =
    when (val upper = targetLevel.trim().uppercase()) {
        "N5", "N4", "N3", "N2", "N1" -> upper
        else -> "N5"
    }

@OptIn(UnstableSaltUiApi::class)
@Composable
fun PracticeScreen(
    repository: CorpusRepository,
    progressStore: ProgressStore,
    tts: TtsController,
    initialMode: PracticeMode? = null,
    onConsumeInitialMode: () -> Unit = {}
) {
    val progress by progressStore.progress.collectAsState()
    var mode by rememberSaveable { mutableStateOf(PracticeMode.HUB) }
    var selectedLevel by rememberSaveable { mutableStateOf(mapTargetToJlptLevel(progress.settings.targetLevel)) }

    LaunchedEffect(progress.settings.targetLevel) {
        selectedLevel = mapTargetToJlptLevel(progress.settings.targetLevel)
    }

    LaunchedEffect(initialMode) {
        if (initialMode != null) {
            mode = initialMode
            onConsumeInitialMode()
        }
    }

    val handleSelectLevel: (String) -> Unit = { lv ->
        selectedLevel = lv
        if (lv != "全部") {
            progressStore.setTargetLevel(lv)
        }
    }

    BackHandler(enabled = mode != PracticeMode.HUB) {
        mode = PracticeMode.HUB
    }

    when (mode) {
        PracticeMode.HUB -> PracticeHub(
            repository = repository,
            progressStore = progressStore,
            selectedLevel = selectedLevel,
            onSelectLevel = handleSelectLevel,
            onOpenMode = { mode = it }
        )

        PracticeMode.FSRS_VOCAB -> VocabDrillScreen(
            repository = repository,
            progressStore = progressStore,
            tts = tts,
            level = selectedLevel,
            onSelectLevel = handleSelectLevel,
            onBack = { mode = PracticeMode.HUB }
        )

        PracticeMode.KANA_DRILL -> KanaDrillScreen(
            repository = repository,
            progressStore = progressStore,
            tts = tts,
            onBack = { mode = PracticeMode.HUB }
        )

        PracticeMode.GRAMMAR_QUIZ -> GrammarQuizScreen(
            repository = repository,
            progressStore = progressStore,
            tts = tts,
            level = selectedLevel,
            onSelectLevel = handleSelectLevel,
            onBack = { mode = PracticeMode.HUB }
        )
    }
}

@OptIn(UnstableSaltUiApi::class)
@Composable
private fun PracticeHub(
    repository: CorpusRepository,
    progressStore: ProgressStore,
    selectedLevel: String,
    onSelectLevel: (String) -> Unit,
    onOpenMode: (PracticeMode) -> Unit
) {
    val progress by progressStore.progress.collectAsState()
    var levelVocabCount by remember { mutableStateOf(0) }
    var levelQuestionCount by remember { mutableStateOf(0) }

    LaunchedEffect(selectedLevel) {
        val vocab = repository.getVocab()
        val questions = repository.getQuestions()
        levelVocabCount = if (selectedLevel == "全部") {
            vocab.size
        } else {
            vocab.count { it.lv.equals(selectedLevel, ignoreCase = true) }
        }
        levelQuestionCount = if (selectedLevel == "全部") {
            questions.size
        } else {
            questions.count { it.l.equals(selectedLevel, ignoreCase = true) }
        }
    }

    val todayEpochDay = remember { LocalDate.now().toEpochDay() }
    val dueCount = remember(progress.fsrsCards, todayEpochDay) {
        FsrsEngine.dueCardIds(progress.fsrsCards, todayEpochDay).size
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(SaltTheme.colors.background)
            .verticalScroll(rememberScrollState())
    ) {
        TitleBar(
            onBack = {},
            text = "练习",
            showBackBtn = false
        )

        ItemOuterTitle(text = "目标等级")
        RoundedColumn(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 16.dp)
        ) {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 12.dp, vertical = 10.dp),
                horizontalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                PRACTICE_LEVELS.forEach { lv ->
                    val active = lv == selectedLevel
                    Box(
                        modifier = Modifier
                            .weight(1f)
                            .clip(RoundedCornerShape(10.dp))
                            .background(
                                if (active) SaltTheme.colors.highlight
                                else SaltTheme.colors.background
                            )
                            .clickable { onSelectLevel(lv) }
                            .padding(vertical = 10.dp),
                        contentAlignment = Alignment.Center
                    ) {
                        Text(
                            text = lv,
                            fontSize = 13.sp,
                            fontWeight = if (active) FontWeight.Bold else FontWeight.Medium,
                            color = if (active) SaltTheme.colors.onHighlight else SaltTheme.colors.text,
                            maxLines = 1,
                            softWrap = false
                        )
                    }
                }
            }
        }

        ItemOuterTitle(text = "专项训练")
        RoundedColumn(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 16.dp)
        ) {
            Item(
                onClick = { onOpenMode(PracticeMode.FSRS_VOCAB) },
                text = "FSRS 单词复习",
                sub = "待复习 $dueCount 词 · $selectedLevel 词库 $levelVocabCount 词 · ${if (progress.settings.shuffleVocab) "乱序" else "顺序"}",
                iconPainter = rememberVectorPainter(Icons.Rounded.AutoAwesome),
                tag = if (dueCount > 0) "$dueCount" else null
            )
            Item(
                onClick = { onOpenMode(PracticeMode.KANA_DRILL) },
                text = "五十音练习",
                sub = "听音选假名与假名选罗马音 · 离线真人发音",
                iconPainter = rememberVectorPainter(Icons.Rounded.Translate)
            )
            Item(
                onClick = { onOpenMode(PracticeMode.GRAMMAR_QUIZ) },
                text = "JLPT 语法刷题 & 语法库",
                sub = "$selectedLevel 题库 $levelQuestionCount 题 · 904 条语法速查",
                iconPainter = rememberVectorPainter(Icons.Rounded.Quiz)
            )
        }

        ItemOuterTitle(text = "学习统计")
        RoundedColumn(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 16.dp)
        ) {
            ItemValue(
                text = "今日已复习 / 连续天数",
                sub = "${progress.todayReviewedCount} 次 · ${progress.streakDays} 天"
            )
            ItemValue(
                text = "已掌握单词",
                sub = "${progress.learnedVocabIds.size} 词"
            )
            ItemValue(
                text = "已完成语法题 / 错题",
                sub = "${progress.completedQuestionIds.size} 题 · 错题 ${progress.wrongQuestionIds.size}"
            )
        }

        Spacer(modifier = Modifier.height(24.dp))
    }
}
