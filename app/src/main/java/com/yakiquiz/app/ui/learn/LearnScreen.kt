package com.yakiquiz.app.ui.learn

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.AutoStories
import androidx.compose.material.icons.rounded.GraphicEq
import androidx.compose.material.icons.rounded.Translate
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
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
import com.moriafly.salt.ui.RoundedColumn
import com.moriafly.salt.ui.SaltTheme
import com.moriafly.salt.ui.Text
import com.moriafly.salt.ui.TitleBar
import com.moriafly.salt.ui.UnstableSaltUiApi
import com.yakiquiz.app.audio.TtsController
import com.yakiquiz.app.data.CorpusRepository
import com.yakiquiz.app.data.FsrsEngine
import com.yakiquiz.app.data.ProgressStore
import com.yakiquiz.app.model.LessonItem
import com.yakiquiz.app.ui.components.CompactActionButton
import com.yakiquiz.app.ui.components.FilterChipRow
import com.yakiquiz.app.ui.components.StatBadge
import java.time.LocalDate

private sealed interface LearnDestination {
    data object Hub : LearnDestination
    data object Kana : LearnDestination
    data object TtsLab : LearnDestination
    data class LessonDetail(val lesson: LessonItem) : LearnDestination
}

private val STAGE_ORDER = listOf("S0", "N5", "N4", "N3", "N2", "N1")
private val STAGE_OPTIONS = STAGE_ORDER.map { it to it }

@OptIn(UnstableSaltUiApi::class)
@Composable
fun LearnScreen(
    repository: CorpusRepository,
    progressStore: ProgressStore,
    tts: TtsController,
    onOpenFsrsReview: () -> Unit,
    onPracticeLessonVocab: (title: String, vocabIds: List<String>) -> Unit,
    modifier: Modifier = Modifier
) {
    var destination by remember { mutableStateOf<LearnDestination>(LearnDestination.Hub) }
    var lessons by remember { mutableStateOf<List<LessonItem>>(emptyList()) }
    val progress by progressStore.progress.collectAsState()

    LaunchedEffect(Unit) {
        lessons = repository.getLessons()
    }

    BackHandler(enabled = destination != LearnDestination.Hub) {
        destination = LearnDestination.Hub
    }

    when (val current = destination) {
        LearnDestination.Kana -> {
            KanaScreen(
                repository = repository,
                progressStore = progressStore,
                tts = tts,
                onBack = { destination = LearnDestination.Hub },
                modifier = modifier
            )
            return
        }

        LearnDestination.TtsLab -> {
            TtsLabScreen(
                progressStore = progressStore,
                tts = tts,
                onBack = { destination = LearnDestination.Hub },
                modifier = modifier
            )
            return
        }

        is LearnDestination.LessonDetail -> {
            LessonDetailScreen(
                lesson = current.lesson,
                repository = repository,
                progressStore = progressStore,
                tts = tts,
                onBack = { destination = LearnDestination.Hub },
                onPracticeLessonVocab = onPracticeLessonVocab,
                modifier = modifier
            )
            return
        }

        LearnDestination.Hub -> Unit
    }

    val todayEpochDay = remember { LocalDate.now().toEpochDay() }
    val dueCount = remember(progress.fsrsCards, todayEpochDay) {
        FsrsEngine.dueCardIds(progress.fsrsCards, todayEpochDay).size
    }
    val todayReviewed = progressStore.todayReviewCount(progress, todayEpochDay)
    val dailyGoal = progress.settings.dailyGoal.coerceAtLeast(1)
    val goalFraction = (todayReviewed.toFloat() / dailyGoal.toFloat()).coerceIn(0f, 1f)
    val activeStage = progress.settings.targetLevel.uppercase().takeIf { it in STAGE_ORDER } ?: "N5"
    val lessonsByStage = remember(lessons) {
        lessons.groupBy { it.lv.ifBlank { "S0" }.uppercase() }
    }
    val stageLessons = lessonsByStage[activeStage].orEmpty()
    val stageDoneCount = remember(stageLessons, progress.completedLessonIds) {
        stageLessons.count { it.i in progress.completedLessonIds }
    }

    Column(
        modifier = modifier
            .fillMaxSize()
            .background(SaltTheme.colors.background)
    ) {
        TitleBar(
            onBack = {},
            text = "学习",
            showBackBtn = false
        )

        FilterChipRow(
            options = STAGE_OPTIONS,
            selectedKey = activeStage,
            onSelect = { progressStore.setTargetLevel(it) }
        )

        LazyColumn(
            modifier = Modifier.fillMaxSize(),
            verticalArrangement = Arrangement.spacedBy(4.dp)
        ) {
            item {
                Spacer(modifier = Modifier.height(4.dp))
                RoundedColumn {
                    Column(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(horizontal = 16.dp, vertical = 14.dp),
                        verticalArrangement = Arrangement.spacedBy(12.dp)
                    ) {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Column(
                                modifier = Modifier
                                    .weight(1f)
                                    .padding(end = 12.dp),
                                verticalArrangement = Arrangement.spacedBy(2.dp)
                            ) {
                                Text(
                                    text = if (dueCount > 0) "今日词汇复习" else "每日词汇训练",
                                    color = SaltTheme.colors.text,
                                    fontSize = 16.sp,
                                    fontWeight = FontWeight.SemiBold
                                )
                                Text(
                                    text = if (dueCount > 0) {
                                        "$dueCount 词待巩固 · 四选一记忆复习"
                                    } else {
                                        "待复习已清空 · 开始新词四选一训练"
                                    },
                                    color = SaltTheme.colors.subText,
                                    fontSize = 12.sp
                                )
                            }
                            CompactActionButton(
                                text = if (dueCount > 0) "今日复习" else "开始背词",
                                onClick = onOpenFsrsReview,
                                primary = true
                            )
                        }
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.spacedBy(8.dp)
                        ) {
                            StatBadge(
                                label = "连续打卡",
                                value = "${progress.streakDays}天",
                                modifier = Modifier.weight(1f)
                            )
                            StatBadge(
                                label = "已学词汇",
                                value = "${progress.learnedVocabIds.size}",
                                modifier = Modifier.weight(1f)
                            )
                            StatBadge(
                                label = "已完成课程",
                                value = "${progress.completedLessonIds.size}/${lessons.size.coerceAtLeast(30)}",
                                modifier = Modifier.weight(1f)
                            )
                        }
                        Column(
                            modifier = Modifier.fillMaxWidth(),
                            verticalArrangement = Arrangement.spacedBy(6.dp)
                        ) {
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.SpaceBetween,
                                verticalAlignment = Alignment.CenterVertically
                            ) {
                                Text(
                                    text = "今日目标",
                                    color = SaltTheme.colors.subText,
                                    fontSize = 12.sp
                                )
                                Text(
                                    text = "今日 $todayReviewed / $dailyGoal 词",
                                    color = if (todayReviewed >= dailyGoal) {
                                        SaltTheme.colors.highlight
                                    } else {
                                        SaltTheme.colors.subText
                                    },
                                    fontSize = 12.sp,
                                    fontWeight = if (todayReviewed >= dailyGoal) {
                                        FontWeight.SemiBold
                                    } else {
                                        FontWeight.Normal
                                    }
                                )
                            }
                            Box(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .height(4.dp)
                                    .clip(RoundedCornerShape(2.dp))
                                    .background(SaltTheme.colors.background)
                            ) {
                                if (goalFraction > 0f) {
                                    Box(
                                        modifier = Modifier
                                            .fillMaxWidth(goalFraction)
                                            .fillMaxHeight()
                                            .clip(RoundedCornerShape(2.dp))
                                            .background(SaltTheme.colors.highlight)
                                    )
                                }
                            }
                        }
                    }
                }
            }

            item {
                ItemOuterTitle(text = "基础工具")
                RoundedColumn {
                    Item(
                        onClick = { destination = LearnDestination.Kana },
                        text = "五十音图",
                        sub = "平假名 · 片假名 · 原声发音 · 笔顺描红 (${progress.masteredKana.size} 已掌握)",
                        iconPainter = rememberVectorPainter(Icons.Rounded.Translate)
                    )
                    Item(
                        onClick = { destination = LearnDestination.TtsLab },
                        text = "朗读实验室",
                        sub = "VOICEVOX 离线合成 · 0.72× 慢速 · 3× 跟读",
                        iconPainter = rememberVectorPainter(Icons.Rounded.GraphicEq)
                    )
                }
            }

            item(key = "header_$activeStage") {
                ItemOuterTitle(text = "$activeStage 阶段课程 · 已学 $stageDoneCount / ${stageLessons.size} 课")
            }
            if (stageLessons.isNotEmpty()) {
                item(key = "group_$activeStage") {
                    RoundedColumn {
                        stageLessons.forEach { lesson ->
                            val isDone = lesson.i in progress.completedLessonIds
                            val title = buildString {
                                if (lesson.unitCode.isNotBlank()) {
                                    append(lesson.unitCode)
                                    append(" · ")
                                }
                                append(lesson.t.ifBlank { lesson.stdTitle })
                            }
                            val subtitle = buildString {
                                if (lesson.sub.isNotBlank()) append(lesson.sub)
                                if (lesson.mins > 0) {
                                    if (isNotEmpty()) append(" · ")
                                    append("${lesson.mins} 分钟")
                                }
                            }
                            Item(
                                onClick = { destination = LearnDestination.LessonDetail(lesson) },
                                text = title,
                                sub = subtitle.ifBlank { null },
                                tag = if (isDone) "已完成" else lesson.tag.ifBlank { null },
                                iconPainter = rememberVectorPainter(Icons.Rounded.AutoStories)
                            )
                        }
                    }
                }
            }

            item {
                Spacer(modifier = Modifier.height(16.dp))
            }
        }
    }
}
