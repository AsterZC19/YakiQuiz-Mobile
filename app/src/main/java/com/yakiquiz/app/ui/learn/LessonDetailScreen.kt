package com.yakiquiz.app.ui.learn

import androidx.compose.foundation.background
import androidx.compose.foundation.border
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
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateMapOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.moriafly.salt.ui.Button
import com.moriafly.salt.ui.ItemOuterTitle
import com.moriafly.salt.ui.ItemValue
import com.moriafly.salt.ui.RoundedColumn
import com.moriafly.salt.ui.SaltTheme
import com.moriafly.salt.ui.Text
import com.moriafly.salt.ui.TextButton
import com.moriafly.salt.ui.TitleBar
import com.moriafly.salt.ui.UnstableSaltUiApi
import com.yakiquiz.app.audio.TtsController
import com.yakiquiz.app.data.CorpusRepository
import com.yakiquiz.app.data.ProgressStore
import com.yakiquiz.app.model.LessonExampleItem
import com.yakiquiz.app.model.LessonItem
import com.yakiquiz.app.model.VocabItem
import com.yakiquiz.app.ui.components.CompactActionButton
import com.yakiquiz.app.ui.components.SpeakerIconButton

@OptIn(UnstableSaltUiApi::class)
@Composable
fun LessonDetailScreen(
    lesson: LessonItem,
    repository: CorpusRepository,
    progressStore: ProgressStore,
    tts: TtsController,
    onBack: () -> Unit,
    onPracticeLessonVocab: (title: String, vocabIds: List<String>) -> Unit,
    modifier: Modifier = Modifier
) {
    val progress by progressStore.progress.collectAsState()
    val isDone = lesson.i in progress.completedLessonIds
    val rate = progress.settings.ttsRate
    val selectedQuizAnswers = remember(lesson.i) { mutableStateMapOf<Int, Int>() }
    var vocabList by remember { mutableStateOf<List<VocabItem>>(emptyList()) }

    LaunchedEffect(Unit) {
        vocabList = repository.getVocab()
    }

    val matchedVocabIds = remember(lesson.words, vocabList) {
        if (lesson.words.isEmpty() || vocabList.isEmpty()) {
            emptyList()
        } else {
            val byWord = vocabList.groupBy { it.w }
            val byReading = vocabList.groupBy { it.r }
            lesson.words.mapNotNull { word ->
                val surface = word.getOrNull(0).orEmpty().trim()
                val reading = word.getOrNull(1).orEmpty().trim()
                val exact = byWord[surface]?.firstOrNull {
                    reading.isBlank() || it.r == reading
                }
                val matched = exact
                    ?: byWord[surface]?.firstOrNull()
                    ?: if (reading.isNotBlank()) byReading[reading]?.firstOrNull() else null
                matched?.id
            }.distinct()
        }
    }

    Column(
        modifier = modifier
            .fillMaxSize()
            .background(SaltTheme.colors.background)
    ) {
        TitleBar(
            onBack = onBack,
            text = lesson.t.ifBlank { lesson.stdTitle },
            showBackBtn = true
        )

        LazyColumn(
            modifier = Modifier.fillMaxSize(),
            verticalArrangement = Arrangement.spacedBy(4.dp)
        ) {
            item {
                Spacer(modifier = Modifier.height(4.dp))
                RoundedColumn {
                    if (lesson.goal.isNotBlank()) {
                        ItemValue(text = "学习目标", sub = lesson.goal)
                    }
                    if (lesson.formula.isNotBlank()) {
                        ItemValue(text = "核心句型", sub = lesson.formula)
                    }
                    if (lesson.grammarPoints.isNotEmpty()) {
                        ItemValue(
                            text = "语法要点",
                            sub = lesson.grammarPoints.joinToString(" · ")
                        )
                    }
                }
            }

            if (lesson.secs.isNotEmpty()) {
                lesson.secs.forEachIndexed { idx, section ->
                    item(key = "rich_sec_$idx") {
                        ItemOuterTitle(text = section.h.ifBlank { "讲解 ${idx + 1}" })
                        RoundedColumn {
                            if (section.p.isNotBlank()) {
                                Text(
                                    text = section.p,
                                    color = SaltTheme.colors.text,
                                    fontSize = 14.sp,
                                    modifier = Modifier.padding(horizontal = 16.dp, vertical = 10.dp)
                                )
                            }
                            section.items.forEach { ex ->
                                ExampleRow(
                                    example = ex,
                                    onSpeak = { tts.speak(ex.jp, rate = rate) }
                                )
                            }
                        }
                    }
                }
            } else if (lesson.sec.isNotEmpty()) {
                lesson.sec.forEachIndexed { idx, section ->
                    item(key = "sec_$idx") {
                        ItemOuterTitle(text = section.h.ifBlank { "讲解 ${idx + 1}" })
                        RoundedColumn {
                            if (section.p.isNotBlank()) {
                                Text(
                                    text = section.p,
                                    color = SaltTheme.colors.text,
                                    fontSize = 14.sp,
                                    modifier = Modifier.padding(horizontal = 16.dp, vertical = 10.dp)
                                )
                            }
                            section.ex.forEach { row ->
                                val jp = row.getOrNull(0).orEmpty()
                                val rd = row.getOrNull(1).orEmpty()
                                val cn = row.getOrNull(2).orEmpty()
                                if (jp.isNotBlank()) {
                                    ExampleRow(
                                        example = LessonExampleItem(jp = jp, rd = rd, cn = cn),
                                        onSpeak = { tts.speak(jp, rate = rate) }
                                    )
                                }
                            }
                        }
                    }
                }
            }

            if (lesson.words.isNotEmpty()) {
                item(key = "words") {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Box(modifier = Modifier.weight(1f)) {
                            ItemOuterTitle(text = "本课词汇 (${lesson.words.size})")
                        }
                        if (matchedVocabIds.isNotEmpty()) {
                            CompactActionButton(
                                text = "练本课词汇",
                                onClick = {
                                    onPracticeLessonVocab(
                                        lesson.t.ifBlank { lesson.stdTitle },
                                        matchedVocabIds
                                    )
                                },
                                primary = true,
                                modifier = Modifier.padding(end = SaltTheme.dimens.padding)
                            )
                        }
                    }
                    RoundedColumn {
                        lesson.words.forEach { word ->
                            val surface = word.getOrNull(0).orEmpty()
                            val reading = word.getOrNull(1).orEmpty()
                            val meaning = word.getOrNull(2).orEmpty()
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .clickable {
                                        if (surface.isNotBlank()) tts.speak(surface, rate = rate)
                                    }
                                    .padding(horizontal = 16.dp, vertical = 10.dp),
                                horizontalArrangement = Arrangement.SpaceBetween,
                                verticalAlignment = Alignment.CenterVertically
                            ) {
                                Column(
                                    modifier = Modifier
                                        .weight(1f)
                                        .padding(end = 8.dp),
                                    verticalArrangement = Arrangement.spacedBy(2.dp)
                                ) {
                                    Row(
                                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                                        verticalAlignment = Alignment.CenterVertically
                                    ) {
                                        Text(
                                            text = surface,
                                            color = SaltTheme.colors.text,
                                            fontSize = 15.sp,
                                            fontWeight = FontWeight.Medium
                                        )
                                        if (reading.isNotBlank() && reading != surface) {
                                            Text(
                                                text = reading,
                                                color = SaltTheme.colors.subText,
                                                fontSize = 13.sp
                                            )
                                        }
                                    }
                                    if (meaning.isNotBlank()) {
                                        Text(
                                            text = meaning,
                                            color = SaltTheme.colors.subText,
                                            fontSize = 13.sp
                                        )
                                    }
                                }
                                SpeakerIconButton(
                                    onClick = {
                                        if (surface.isNotBlank()) tts.speak(surface, rate = rate)
                                    }
                                )
                            }
                        }
                    }
                }
            }

            if (lesson.quiz.isNotEmpty()) {
                item(key = "quiz") {
                    ItemOuterTitle(text = "随堂小测 (${lesson.quiz.size})")
                    RoundedColumn {
                        lesson.quiz.forEachIndexed { qIdx, quiz ->
                            val picked = selectedQuizAnswers[qIdx]
                            Column(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .padding(horizontal = 16.dp, vertical = 12.dp),
                                verticalArrangement = Arrangement.spacedBy(8.dp)
                            ) {
                                Text(
                                    text = "${qIdx + 1}. ${quiz.q}",
                                    color = SaltTheme.colors.text,
                                    fontSize = 14.sp,
                                    fontWeight = FontWeight.Medium
                                )
                                quiz.o.forEachIndexed { oIdx, option ->
                                    val isSelected = picked == oIdx
                                    val isCorrect = oIdx == quiz.a
                                    val highlighted = isSelected || (picked != null && isCorrect)
                                    val prefix = when {
                                        picked == null -> ""
                                        isCorrect -> "✓ "
                                        isSelected -> "✗ "
                                        else -> ""
                                    }
                                    val optionShape = RoundedCornerShape(10.dp)
                                    Box(
                                        modifier = Modifier
                                            .fillMaxWidth()
                                            .clip(optionShape)
                                            .background(
                                                if (highlighted) SaltTheme.colors.highlight else SaltTheme.colors.background
                                            )
                                            .border(
                                                width = 0.5.dp,
                                                color = if (highlighted) SaltTheme.colors.highlight else SaltTheme.colors.stroke,
                                                shape = optionShape
                                            )
                                            .clickable { selectedQuizAnswers[qIdx] = oIdx }
                                            .padding(horizontal = 14.dp, vertical = 10.dp)
                                    ) {
                                        Text(
                                            text = "$prefix$option",
                                            color = if (highlighted) SaltTheme.colors.onHighlight else SaltTheme.colors.text,
                                            fontSize = 14.sp,
                                            fontWeight = if (highlighted) FontWeight.Medium else FontWeight.Normal
                                        )
                                    }
                                }
                                if (picked != null && quiz.e.isNotBlank()) {
                                    Text(
                                        text = "解析：${quiz.e}",
                                        color = SaltTheme.colors.subText,
                                        fontSize = 12.sp
                                    )
                                }
                            }
                        }
                    }
                }
            }

            item(key = "done_action") {
                Spacer(modifier = Modifier.height(8.dp))
                if (isDone) {
                    TextButton(
                        onClick = { progressStore.markLessonDone(lesson.i, false) },
                        text = "已完成本课（点击取消）",
                        textColor = SaltTheme.colors.text,
                        backgroundColor = SaltTheme.colors.subBackground,
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(horizontal = SaltTheme.dimens.padding)
                    )
                } else {
                    Button(
                        onClick = { progressStore.markLessonDone(lesson.i, true) },
                        text = "标记本课已完成",
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(horizontal = SaltTheme.dimens.padding)
                    )
                }
                Spacer(modifier = Modifier.height(24.dp))
            }
        }
    }
}

@Composable
private fun ExampleRow(
    example: LessonExampleItem,
    onSpeak: () -> Unit
) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .clickable(onClick = onSpeak)
            .padding(horizontal = 16.dp, vertical = 10.dp),
        horizontalArrangement = Arrangement.SpaceBetween,
        verticalAlignment = Alignment.CenterVertically
    ) {
        Column(
            modifier = Modifier
                .weight(1f)
                .padding(end = 8.dp),
            verticalArrangement = Arrangement.spacedBy(2.dp)
        ) {
            Text(
                text = example.jp,
                color = SaltTheme.colors.text,
                fontSize = 15.sp,
                fontWeight = FontWeight.Medium
            )
            if (example.rd.isNotBlank() && example.rd != example.jp) {
                Text(
                    text = example.rd,
                    color = SaltTheme.colors.highlight,
                    fontSize = 12.sp
                )
            }
            if (example.cn.isNotBlank()) {
                Text(
                    text = example.cn,
                    color = SaltTheme.colors.subText,
                    fontSize = 13.sp
                )
            }
        }
        SpeakerIconButton(onClick = onSpeak)
    }
}
