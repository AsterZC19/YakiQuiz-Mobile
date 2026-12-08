package com.yakiquiz.app.ui.practice

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Check
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.Shuffle
import androidx.compose.material.icons.rounded.Star
import androidx.compose.material.icons.rounded.StarBorder
import androidx.compose.material.icons.rounded.VolumeUp
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.ColorFilter
import androidx.compose.ui.graphics.vector.rememberVectorPainter
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.foundation.Image
import kotlinx.coroutines.delay
import com.moriafly.salt.ui.Button
import com.moriafly.salt.ui.ItemOuterTitle
import com.moriafly.salt.ui.RoundedColumn
import com.moriafly.salt.ui.SaltTheme
import com.moriafly.salt.ui.Text
import com.moriafly.salt.ui.TextButton
import com.moriafly.salt.ui.TitleBar
import com.moriafly.salt.ui.UnstableSaltUiApi
import com.yakiquiz.app.audio.TtsController
import com.yakiquiz.app.data.CorpusRepository
import com.yakiquiz.app.data.FsrsEngine
import com.yakiquiz.app.data.ProgressStore
import com.yakiquiz.app.model.FsrsCard
import com.yakiquiz.app.model.FsrsRating
import com.yakiquiz.app.model.VocabItem
import com.yakiquiz.app.ui.components.FilterChipRow
import com.yakiquiz.app.ui.components.SpeakerIconButton
import com.yakiquiz.app.ui.components.StatBadge
import java.time.LocalDate

private val VOCAB_LEVEL_OPTIONS = listOf("全部", "N5", "N4", "N3", "N2", "N1").map { it to it }
private val OPTION_LABELS = listOf("A", "B", "C", "D")

enum class VocabPoolMode(val label: String) {
    NORMAL("常规"),
    WRONG("错词本"),
    FAVORITE("收藏词"),
    CUSTOM("本课词汇")
}

private enum class VocabQuizMode(val label: String) {
    WORD_TO_MEANING("看词选义"),
    BLIND_AUDIO("听音盲听"),
    MEANING_TO_WORD("看义选词")
}

private data class VocabChoiceOption(
    val text: String,
    val isCorrect: Boolean
)

private fun formatWordWithReading(item: VocabItem): String {
    val word = item.w.ifBlank { item.r }
    return if (item.r.isNotBlank() && item.r != word) {
        "$word（${item.r}）"
    } else {
        word
    }
}

@OptIn(UnstableSaltUiApi::class)
@Composable
fun VocabDrillScreen(
    repository: CorpusRepository,
    progressStore: ProgressStore,
    tts: TtsController,
    level: String,
    initialPoolMode: VocabPoolMode = VocabPoolMode.NORMAL,
    customVocabIds: List<String>? = null,
    customTitle: String? = null,
    onSelectLevel: (String) -> Unit = {},
    onBack: () -> Unit
) {
    val progress by progressStore.progress.collectAsState()
    val ttsStatus by tts.status.collectAsState()
    val todayEpochDay = remember { LocalDate.now().toEpochDay() }

    var activeLevel by remember { mutableStateOf(level.ifBlank { "N5" }) }
    LaunchedEffect(level) {
        activeLevel = level.ifBlank { "N5" }
    }

    val hasCustomDeck = !customVocabIds.isNullOrEmpty()
    var poolMode by remember {
        mutableStateOf(
            if (hasCustomDeck) VocabPoolMode.CUSTOM else initialPoolMode
        )
    }
    LaunchedEffect(initialPoolMode, customVocabIds) {
        poolMode = if (!customVocabIds.isNullOrEmpty()) VocabPoolMode.CUSTOM else initialPoolMode
    }

    var quizMode by remember {
        mutableStateOf(
            if (progress.settings.autoPlayAudio) VocabQuizMode.WORD_TO_MEANING
            else VocabQuizMode.BLIND_AUDIO
        )
    }
    var sessionKey by remember { mutableIntStateOf(0) }
    var allVocab by remember { mutableStateOf<List<VocabItem>>(emptyList()) }
    var queue by remember { mutableStateOf<List<VocabItem>>(emptyList()) }
    var cardIndex by remember { mutableIntStateOf(0) }
    var answered by remember { mutableStateOf(false) }
    var lastAnswerCorrect by remember { mutableStateOf(false) }
    var selectedOptionIndex by remember { mutableStateOf<Int?>(null) }
    var correctCount by remember { mutableIntStateOf(0) }
    var sessionCompleted by remember { mutableIntStateOf(0) }
    var missedItems by remember { mutableStateOf<List<VocabItem>>(emptyList()) }

    LaunchedEffect(
        activeLevel,
        poolMode,
        customVocabIds,
        progress.settings.shuffleVocab,
        progress.settings.sessionSize,
        sessionKey
    ) {
        val loaded = repository.getVocab()
        allVocab = loaded
        val sessionSize = progress.settings.sessionSize.coerceIn(10, 50)
        val shuffle = progress.settings.shuffleVocab

        val builtQueue = when (poolMode) {
            VocabPoolMode.NORMAL -> {
                val levelList = if (activeLevel == "全部") {
                    loaded
                } else {
                    loaded.filter { it.lv.equals(activeLevel, ignoreCase = true) }
                }
                val pool = levelList.ifEmpty { loaded }
                val byId = pool.associateBy { it.id }

                val dueIds = FsrsEngine.dueCardIds(progress.fsrsCards, todayEpochDay)
                val rawDueItems = dueIds.mapNotNull { byId[it] }
                val dueSet = rawDueItems.map { it.id }.toSet()
                val rawNewItems = pool.filter { it.id !in dueSet && it.id !in progress.fsrsCards }

                val dueOrdered = if (shuffle) rawDueItems.shuffled() else rawDueItems
                val newOrdered = (if (shuffle) rawNewItems.shuffled() else rawNewItems)
                    .take((sessionSize - dueOrdered.size).coerceAtLeast(5))

                val combined = (dueOrdered + newOrdered).take(sessionSize)
                if (shuffle) combined.shuffled() else combined
            }

            VocabPoolMode.WRONG -> {
                val wrongSet = progress.wrongVocabIds
                val matched = loaded.filter { it.id in wrongSet }
                (if (shuffle) matched.shuffled() else matched).take(sessionSize)
            }

            VocabPoolMode.FAVORITE -> {
                val favSet = progress.favoriteVocabIds
                val matched = loaded.filter { it.id in favSet }
                (if (shuffle) matched.shuffled() else matched).take(sessionSize)
            }

            VocabPoolMode.CUSTOM -> {
                val byId = loaded.associateBy { it.id }
                val matched = customVocabIds.orEmpty().mapNotNull { byId[it] }.distinctBy { it.id }
                if (shuffle) matched.shuffled() else matched
            }
        }

        queue = builtQueue
        cardIndex = 0
        answered = false
        lastAnswerCorrect = false
        selectedOptionIndex = null
        correctCount = 0
        sessionCompleted = 0
        missedItems = emptyList()
    }

    val currentItem = queue.getOrNull(cardIndex)

    fun advanceToNextCard() {
        cardIndex += 1
        answered = false
        lastAnswerCorrect = false
        selectedOptionIndex = null
    }

    // Auto-play TTS for new cards in WORD_TO_MEANING and BLIND_AUDIO modes
    LaunchedEffect(currentItem?.id, quizMode, ttsStatus.isReady) {
        if (currentItem != null && !answered) {
            val shouldSpeak = when (quizMode) {
                VocabQuizMode.WORD_TO_MEANING -> progress.settings.autoPlayAudio
                VocabQuizMode.BLIND_AUDIO -> true
                VocabQuizMode.MEANING_TO_WORD -> false
            }
            if (shouldSpeak) {
                tts.speak(currentItem.w.ifBlank { currentItem.r }, rate = progress.settings.ttsRate)
            }
        }
    }

    // VOICEVOX pre-synthesis for the next card (#7)
    LaunchedEffect(cardIndex, queue, progress.settings.ttsRate, ttsStatus.isReady) {
        val nextCard = queue.getOrNull(cardIndex + 1)
        if (nextCard != null && ttsStatus.isReady) {
            val nextText = nextCard.w.ifBlank { nextCard.r }
            tts.preSynthesize(nextText, progress.settings.ttsRate, false)
        }
    }

    // Auto-advance on correct answer (#1)
    LaunchedEffect(answered, lastAnswerCorrect, currentItem?.id, progress.settings.autoAdvanceOnCorrect) {
        if (answered && lastAnswerCorrect && currentItem != null && progress.settings.autoAdvanceOnCorrect) {
            delay(600L)
            progressStore.recordFsrsReview(currentItem.id, FsrsRating.GOOD, todayEpochDay)
            sessionCompleted += 1
            advanceToNextCard()
        }
    }

    val titleText = when (poolMode) {
        VocabPoolMode.NORMAL -> "单词速记 ($activeLevel)"
        VocabPoolMode.WRONG -> "错词本复习"
        VocabPoolMode.FAVORITE -> "收藏词复习"
        VocabPoolMode.CUSTOM -> customTitle?.takeIf { it.isNotBlank() } ?: "本课词汇"
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(SaltTheme.colors.background)
            .verticalScroll(rememberScrollState())
    ) {
        TitleBar(
            onBack = onBack,
            text = titleText
        )

        // Pool selector row
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .horizontalScroll(rememberScrollState())
                .padding(horizontal = SaltTheme.dimens.padding, vertical = 4.dp),
            horizontalArrangement = Arrangement.spacedBy(8.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            CompactChip(
                label = VocabPoolMode.NORMAL.label,
                selected = poolMode == VocabPoolMode.NORMAL,
                onClick = { poolMode = VocabPoolMode.NORMAL }
            )
            CompactChip(
                label = "${VocabPoolMode.WRONG.label} (${progress.wrongVocabIds.size})",
                selected = poolMode == VocabPoolMode.WRONG,
                onClick = { poolMode = VocabPoolMode.WRONG }
            )
            CompactChip(
                label = "${VocabPoolMode.FAVORITE.label} (${progress.favoriteVocabIds.size})",
                selected = poolMode == VocabPoolMode.FAVORITE,
                onClick = { poolMode = VocabPoolMode.FAVORITE }
            )
            if (hasCustomDeck) {
                CompactChip(
                    label = customTitle?.takeIf { it.isNotBlank() } ?: VocabPoolMode.CUSTOM.label,
                    selected = poolMode == VocabPoolMode.CUSTOM,
                    onClick = { poolMode = VocabPoolMode.CUSTOM }
                )
            }
        }

        if (poolMode == VocabPoolMode.NORMAL) {
            FilterChipRow(
                options = VOCAB_LEVEL_OPTIONS,
                selectedKey = activeLevel,
                onSelect = { lv ->
                    activeLevel = lv
                    onSelectLevel(lv)
                }
            )
        }

        // Mode & Shuffle compact chip row
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .horizontalScroll(rememberScrollState())
                .padding(horizontal = SaltTheme.dimens.padding, vertical = 4.dp),
            horizontalArrangement = Arrangement.spacedBy(8.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            VocabQuizMode.entries.forEach { mode ->
                val selected = mode == quizMode
                CompactChip(
                    label = mode.label,
                    selected = selected,
                    onClick = {
                        if (quizMode != mode) {
                            quizMode = mode
                            answered = false
                            selectedOptionIndex = null
                        }
                    }
                )
            }

            val isShuffled = progress.settings.shuffleVocab
            Box(
                modifier = Modifier
                    .clip(RoundedCornerShape(18.dp))
                    .background(
                        if (isShuffled) SaltTheme.colors.highlight.copy(alpha = 0.14f)
                        else SaltTheme.colors.subBackground
                    )
                    .border(
                        width = 0.5.dp,
                        color = if (isShuffled) SaltTheme.colors.highlight else SaltTheme.colors.stroke,
                        shape = RoundedCornerShape(18.dp)
                    )
                    .clickable { progressStore.setShuffleVocab(!isShuffled) }
                    .padding(horizontal = 12.dp, vertical = 7.dp)
            ) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(4.dp)
                ) {
                    Image(
                        painter = rememberVectorPainter(Icons.Rounded.Shuffle),
                        contentDescription = null,
                        colorFilter = ColorFilter.tint(
                            if (isShuffled) SaltTheme.colors.highlight else SaltTheme.colors.subText
                        ),
                        modifier = Modifier.size(14.dp)
                    )
                    Text(
                        text = if (isShuffled) "乱序" else "顺序",
                        color = if (isShuffled) SaltTheme.colors.highlight else SaltTheme.colors.text,
                        fontSize = 13.sp,
                        fontWeight = if (isShuffled) FontWeight.SemiBold else FontWeight.Normal,
                        maxLines = 1,
                        softWrap = false
                    )
                }
            }

            CompactChip(
                label = "自动切题",
                selected = progress.settings.autoAdvanceOnCorrect,
                onClick = {
                    progressStore.setAutoAdvanceOnCorrect(!progress.settings.autoAdvanceOnCorrect)
                }
            )
        }

        if (queue.isEmpty()) {
            val emptyMessage = when (poolMode) {
                VocabPoolMode.WRONG -> "错词本暂无单词，答错的单词会自动加入这里"
                VocabPoolMode.FAVORITE -> "收藏词暂无单词，点击星标即可收藏"
                VocabPoolMode.CUSTOM -> "本课暂无可练习的词汇"
                VocabPoolMode.NORMAL -> "正在加载词库或当前等级暂无可复习词汇"
            }
            RoundedColumn(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(16.dp)
            ) {
                Text(
                    text = emptyMessage,
                    fontSize = 15.sp,
                    color = SaltTheme.colors.subText,
                    modifier = Modifier.padding(16.dp)
                )
            }
            return@Column
        }

        // Session Summary Card
        if (currentItem == null) {
            val total = queue.size
            val accuracy = if (total > 0) (correctCount * 100 / total) else 0

            ItemOuterTitle(text = "本轮完成")
            RoundedColumn(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 16.dp)
            ) {
                Column(modifier = Modifier.padding(16.dp)) {
                    Text(
                        text = "本轮记忆完成",
                        fontSize = 20.sp,
                        fontWeight = FontWeight.Bold,
                        color = SaltTheme.colors.text
                    )
                    Spacer(modifier = Modifier.height(12.dp))
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(8.dp)
                    ) {
                        StatBadge(
                            label = "本轮词数",
                            value = "$total",
                            modifier = Modifier.weight(1f)
                        )
                        StatBadge(
                            label = "一次答对",
                            value = "$correctCount",
                            modifier = Modifier.weight(1f)
                        )
                        StatBadge(
                            label = "正确率",
                            value = "$accuracy%",
                            modifier = Modifier.weight(1f)
                        )
                    }
                    Spacer(modifier = Modifier.height(16.dp))
                    Button(
                        onClick = { sessionKey += 1 },
                        text = "再来一轮",
                        modifier = Modifier.fillMaxWidth()
                    )
                    Spacer(modifier = Modifier.height(8.dp))
                    TextButton(
                        onClick = onBack,
                        text = "返回练习中心",
                        textColor = SaltTheme.colors.text,
                        backgroundColor = SaltTheme.colors.background,
                        modifier = Modifier.fillMaxWidth()
                    )
                }
            }

            if (missedItems.isNotEmpty()) {
                ItemOuterTitle(text = "本轮错词 (${missedItems.size})")
                RoundedColumn(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(horizontal = 16.dp)
                ) {
                    missedItems.forEach { missed ->
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .clickable {
                                    tts.speak(
                                        missed.w.ifBlank { missed.r },
                                        rate = progress.settings.ttsRate
                                    )
                                }
                                .padding(horizontal = 16.dp, vertical = 12.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.SpaceBetween
                        ) {
                            Column(modifier = Modifier.weight(1f)) {
                                Text(
                                    text = formatWordWithReading(missed),
                                    fontSize = 15.sp,
                                    fontWeight = FontWeight.SemiBold,
                                    color = SaltTheme.colors.text
                                )
                                Text(
                                    text = missed.m,
                                    fontSize = 13.sp,
                                    color = SaltTheme.colors.subText,
                                    maxLines = 2,
                                    overflow = TextOverflow.Ellipsis
                                )
                            }
                            Spacer(modifier = Modifier.width(8.dp))
                            SpeakerIconButton(
                                onClick = {
                                    tts.speak(
                                        missed.w.ifBlank { missed.r },
                                        rate = progress.settings.ttsRate
                                    )
                                }
                            )
                        }
                    }
                }
            }

            Spacer(modifier = Modifier.height(24.dp))
            return@Column
        }

        // Progress header + progress bar
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 16.dp, vertical = 6.dp)
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Text(
                    text = "进度 ${cardIndex + 1} / ${queue.size}",
                    fontSize = 13.sp,
                    fontWeight = FontWeight.Medium,
                    color = SaltTheme.colors.subText
                )
                Text(
                    text = "已对 $correctCount · 已评分 $sessionCompleted",
                    fontSize = 12.sp,
                    color = SaltTheme.colors.subText
                )
            }
            Spacer(modifier = Modifier.height(6.dp))
            val fraction = ((cardIndex + 1).toFloat() / queue.size.coerceAtLeast(1).toFloat()).coerceIn(0f, 1f)
            Box(
                modifier = Modifier
                    .fillMaxWidth()
                    .height(4.dp)
                    .clip(RoundedCornerShape(2.dp))
                    .background(SaltTheme.colors.subBackground)
            ) {
                Box(
                    modifier = Modifier
                        .fillMaxWidth(fraction)
                        .height(4.dp)
                        .clip(RoundedCornerShape(2.dp))
                        .background(SaltTheme.colors.highlight)
                )
            }
        }

        // Prompt Card
        RoundedColumn(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 16.dp, vertical = 4.dp)
        ) {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(18.dp)
            ) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Row(
                        horizontalArrangement = Arrangement.spacedBy(6.dp),
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        if (currentItem.lv.isNotBlank()) {
                            Box(
                                modifier = Modifier
                                    .clip(RoundedCornerShape(6.dp))
                                    .background(SaltTheme.colors.highlight.copy(alpha = 0.12f))
                                    .padding(horizontal = 8.dp, vertical = 3.dp)
                            ) {
                                Text(
                                    text = currentItem.lv,
                                    fontSize = 11.sp,
                                    fontWeight = FontWeight.SemiBold,
                                    color = SaltTheme.colors.highlight
                                )
                            }
                        }
                        if (currentItem.p.isNotBlank()) {
                            Box(
                                modifier = Modifier
                                    .clip(RoundedCornerShape(6.dp))
                                    .background(SaltTheme.colors.background)
                                    .padding(horizontal = 8.dp, vertical = 3.dp)
                            ) {
                                Text(
                                    text = currentItem.p,
                                    fontSize = 11.sp,
                                    color = SaltTheme.colors.subText
                                )
                            }
                        }
                    }

                    Row(
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Box(
                            modifier = Modifier
                                .clip(RoundedCornerShape(14.dp))
                                .background(Color(0xFF2E7D32).copy(alpha = 0.12f))
                                .border(
                                    width = 0.5.dp,
                                    color = Color(0xFF2E7D32).copy(alpha = 0.35f),
                                    shape = RoundedCornerShape(14.dp)
                                )
                                .clickable {
                                    progressStore.markVocabMastered(currentItem.id, todayEpochDay)
                                    if (!answered) {
                                        correctCount += 1
                                    }
                                    sessionCompleted += 1
                                    advanceToNextCard()
                                }
                                .padding(horizontal = 10.dp, vertical = 6.dp)
                        ) {
                            Text(
                                text = "已熟",
                                fontSize = 12.sp,
                                fontWeight = FontWeight.SemiBold,
                                color = Color(0xFF2E7D32),
                                maxLines = 1,
                                softWrap = false
                            )
                        }

                        if (quizMode != VocabQuizMode.MEANING_TO_WORD || answered) {
                            Box(
                                modifier = Modifier
                                    .clip(RoundedCornerShape(14.dp))
                                    .background(SaltTheme.colors.background)
                                    .clickable {
                                        tts.speak(currentItem.w.ifBlank { currentItem.r }, rate = 0.7f)
                                    }
                                    .padding(horizontal = 10.dp, vertical = 6.dp)
                            ) {
                                Text(
                                    text = "0.7x",
                                    fontSize = 12.sp,
                                    fontWeight = FontWeight.Medium,
                                    color = SaltTheme.colors.subText
                                )
                            }
                            SpeakerIconButton(
                                onClick = {
                                    tts.speak(
                                        currentItem.w.ifBlank { currentItem.r },
                                        rate = progress.settings.ttsRate
                                    )
                                }
                            )
                        }
                    }
                }

                Spacer(modifier = Modifier.height(14.dp))

                when (quizMode) {
                    VocabQuizMode.WORD_TO_MEANING -> {
                        Text(
                            text = currentItem.w.ifBlank { currentItem.r },
                            fontSize = 30.sp,
                            fontWeight = FontWeight.Bold,
                            color = SaltTheme.colors.text
                        )
                        if (currentItem.r.isNotBlank() && currentItem.r != currentItem.w) {
                            Spacer(modifier = Modifier.height(4.dp))
                            Text(
                                text = currentItem.r,
                                fontSize = 16.sp,
                                color = SaltTheme.colors.subText
                            )
                        }
                    }

                    VocabQuizMode.BLIND_AUDIO -> {
                        if (answered) {
                            Text(
                                text = currentItem.w.ifBlank { currentItem.r },
                                fontSize = 30.sp,
                                fontWeight = FontWeight.Bold,
                                color = SaltTheme.colors.text
                            )
                            if (currentItem.r.isNotBlank() && currentItem.r != currentItem.w) {
                                Spacer(modifier = Modifier.height(4.dp))
                                Text(
                                    text = currentItem.r,
                                    fontSize = 16.sp,
                                    color = SaltTheme.colors.subText
                                )
                            }
                        } else {
                            Text(
                                text = "听音辨义",
                                fontSize = 22.sp,
                                fontWeight = FontWeight.Bold,
                                color = SaltTheme.colors.text
                            )
                            Spacer(modifier = Modifier.height(4.dp))
                            Text(
                                text = "点击右上角喇叭可重播发音，选出对应中文释义",
                                fontSize = 13.sp,
                                color = SaltTheme.colors.subText
                            )
                        }
                    }

                    VocabQuizMode.MEANING_TO_WORD -> {
                        Text(
                            text = currentItem.m,
                            fontSize = 22.sp,
                            fontWeight = FontWeight.Bold,
                            color = SaltTheme.colors.text,
                            lineHeight = 28.sp
                        )
                    }
                }
            }
        }

        // Build 4 options for current card & mode
        val options = remember(currentItem.id, quizMode, allVocab.size) {
            if (quizMode == VocabQuizMode.MEANING_TO_WORD) {
                val target = formatWordWithReading(currentItem)
                val distractors = allVocab
                    .asSequence()
                    .filter { it.id != currentItem.id }
                    .map { formatWordWithReading(it) }
                    .filter { it.isNotBlank() && it != target }
                    .distinct()
                    .shuffled()
                    .take(3)
                    .map { VocabChoiceOption(text = it, isCorrect = false) }
                    .toList()
                (listOf(VocabChoiceOption(text = target, isCorrect = true)) + distractors).shuffled()
            } else {
                val target = currentItem.m
                val distractors = allVocab
                    .asSequence()
                    .filter { it.id != currentItem.id && it.m.isNotBlank() && it.m != target }
                    .map { it.m }
                    .distinct()
                    .shuffled()
                    .take(3)
                    .map { VocabChoiceOption(text = it, isCorrect = false) }
                    .toList()
                (listOf(VocabChoiceOption(text = target, isCorrect = true)) + distractors).shuffled()
            }
        }

        // 4 full-width option cards
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 16.dp, vertical = 10.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp)
        ) {
            options.forEachIndexed { idx, opt ->
                val badge = OPTION_LABELS.getOrElse(idx) { "${idx + 1}" }
                val isSelected = selectedOptionIndex == idx
                VocabOptionCard(
                    badge = badge,
                    text = opt.text,
                    answered = answered,
                    isSelected = isSelected,
                    isCorrect = opt.isCorrect,
                    onClick = {
                        if (!answered) {
                            selectedOptionIndex = idx
                            answered = true
                            lastAnswerCorrect = opt.isCorrect
                            if (opt.isCorrect) {
                                correctCount += 1
                            } else {
                                progressStore.recordVocabWrong(currentItem.id)
                                if (missedItems.none { it.id == currentItem.id }) {
                                    missedItems = missedItems + currentItem
                                }
                            }
                            tts.speak(
                                currentItem.w.ifBlank { currentItem.r },
                                rate = progress.settings.ttsRate
                            )
                        }
                    }
                )
            }
        }

        // Instant Detail Strip + FSRS Rating Bar
        AnimatedVisibility(visible = answered) {
            Column(modifier = Modifier.fillMaxWidth()) {
                val isFav = currentItem.id in progress.favoriteVocabIds

                RoundedColumn(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(horizontal = 16.dp, vertical = 4.dp)
                ) {
                    Column(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(16.dp)
                    ) {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Column(modifier = Modifier.weight(1f)) {
                                Text(
                                    text = formatWordWithReading(currentItem),
                                    fontSize = 18.sp,
                                    fontWeight = FontWeight.Bold,
                                    color = SaltTheme.colors.text
                                )
                                Spacer(modifier = Modifier.height(2.dp))
                                Text(
                                    text = currentItem.m,
                                    fontSize = 14.sp,
                                    color = SaltTheme.colors.subText
                                )
                            }
                            Spacer(modifier = Modifier.width(8.dp))
                            Box(
                                modifier = Modifier
                                    .clip(RoundedCornerShape(10.dp))
                                    .background(
                                        if (isFav) Color(0xFFFFB300).copy(alpha = 0.16f)
                                        else SaltTheme.colors.background
                                    )
                                    .clickable { progressStore.toggleVocabFavorite(currentItem.id) }
                                    .padding(horizontal = 10.dp, vertical = 6.dp)
                            ) {
                                Row(
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.spacedBy(4.dp)
                                ) {
                                    Image(
                                        painter = rememberVectorPainter(
                                            if (isFav) Icons.Rounded.Star else Icons.Rounded.StarBorder
                                        ),
                                        contentDescription = "收藏",
                                        colorFilter = ColorFilter.tint(
                                            if (isFav) Color(0xFFFFA000) else SaltTheme.colors.subText
                                        ),
                                        modifier = Modifier.size(16.dp)
                                    )
                                    Text(
                                        text = if (isFav) "已收藏" else "收藏",
                                        fontSize = 12.sp,
                                        fontWeight = FontWeight.Medium,
                                        color = if (isFav) Color(0xFFE65100) else SaltTheme.colors.subText,
                                        maxLines = 1,
                                        softWrap = false
                                    )
                                }
                            }
                        }

                        if (currentItem.ex.isNotBlank()) {
                            Spacer(modifier = Modifier.height(10.dp))
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .clip(RoundedCornerShape(10.dp))
                                    .background(SaltTheme.colors.background)
                                    .clickable {
                                        tts.speak(currentItem.ex, rate = progress.settings.ttsRate)
                                    }
                                    .padding(horizontal = 12.dp, vertical = 10.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(8.dp)
                            ) {
                                Image(
                                    painter = rememberVectorPainter(Icons.Rounded.VolumeUp),
                                    contentDescription = "朗读例句",
                                    colorFilter = ColorFilter.tint(SaltTheme.colors.highlight),
                                    modifier = Modifier.size(16.dp)
                                )
                                Text(
                                    text = currentItem.ex,
                                    fontSize = 13.sp,
                                    color = SaltTheme.colors.text,
                                    modifier = Modifier.weight(1f)
                                )
                            }
                        }
                    }
                }

                // 4-column compact FSRS Rating Bar
                val existingCard = progress.fsrsCards[currentItem.id] ?: FsrsCard(id = currentItem.id)
                val previews = remember(currentItem.id, todayEpochDay) {
                    FsrsEngine.previewIntervals(existingCard, todayEpochDay)
                }

                ItemOuterTitle(text = "记忆评分 · 选择后自动下一词")
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(horizontal = 16.dp),
                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    FsrsRatingChip(
                        label = "重来",
                        days = previews[FsrsRating.AGAIN] ?: 0L,
                        tint = Color(0xFFD32F2F),
                        modifier = Modifier.weight(1f),
                        onClick = {
                            progressStore.recordFsrsReview(currentItem.id, FsrsRating.AGAIN, todayEpochDay)
                            sessionCompleted += 1
                            advanceToNextCard()
                        }
                    )
                    FsrsRatingChip(
                        label = "困难",
                        days = previews[FsrsRating.HARD] ?: 1L,
                        tint = Color(0xFFEF6C00),
                        modifier = Modifier.weight(1f),
                        onClick = {
                            progressStore.recordFsrsReview(currentItem.id, FsrsRating.HARD, todayEpochDay)
                            sessionCompleted += 1
                            advanceToNextCard()
                        }
                    )
                    FsrsRatingChip(
                        label = "良好",
                        days = previews[FsrsRating.GOOD] ?: 3L,
                        tint = SaltTheme.colors.highlight,
                        modifier = Modifier.weight(1f),
                        onClick = {
                            progressStore.recordFsrsReview(currentItem.id, FsrsRating.GOOD, todayEpochDay)
                            sessionCompleted += 1
                            advanceToNextCard()
                        }
                    )
                    FsrsRatingChip(
                        label = "简单",
                        days = previews[FsrsRating.EASY] ?: 6L,
                        tint = Color(0xFF2E7D32),
                        modifier = Modifier.weight(1f),
                        onClick = {
                            progressStore.recordFsrsReview(currentItem.id, FsrsRating.EASY, todayEpochDay)
                            sessionCompleted += 1
                            advanceToNextCard()
                        }
                    )
                }
            }
        }

        Spacer(modifier = Modifier.height(28.dp))
    }
}

@Composable
private fun CompactChip(
    label: String,
    selected: Boolean,
    onClick: () -> Unit
) {
    Box(
        modifier = Modifier
            .clip(RoundedCornerShape(18.dp))
            .background(
                if (selected) SaltTheme.colors.highlight else SaltTheme.colors.subBackground
            )
            .border(
                width = 0.5.dp,
                color = if (selected) SaltTheme.colors.highlight else SaltTheme.colors.stroke,
                shape = RoundedCornerShape(18.dp)
            )
            .clickable(onClick = onClick)
            .padding(horizontal = 12.dp, vertical = 7.dp),
        contentAlignment = Alignment.Center
    ) {
        Text(
            text = label,
            color = if (selected) SaltTheme.colors.onHighlight else SaltTheme.colors.text,
            fontSize = 13.sp,
            fontWeight = if (selected) FontWeight.SemiBold else FontWeight.Normal,
            maxLines = 1,
            softWrap = false
        )
    }
}

@Composable
private fun VocabOptionCard(
    badge: String,
    text: String,
    answered: Boolean,
    isSelected: Boolean,
    isCorrect: Boolean,
    onClick: () -> Unit
) {
    val green = Color(0xFF2E7D32)
    val red = Color(0xFFD32F2F)

    val bgColor = when {
        answered && isCorrect -> green.copy(alpha = 0.12f)
        answered && isSelected && !isCorrect -> red.copy(alpha = 0.12f)
        else -> SaltTheme.colors.subBackground
    }
    val borderColor = when {
        answered && isCorrect -> green
        answered && isSelected && !isCorrect -> red
        else -> SaltTheme.colors.stroke
    }
    val badgeBg = when {
        answered && isCorrect -> green
        answered && isSelected && !isCorrect -> red
        else -> SaltTheme.colors.background
    }
    val badgeText = when {
        answered && (isCorrect || isSelected) -> Color.White
        else -> SaltTheme.colors.subText
    }
    val textColor = when {
        answered && isCorrect -> green
        answered && isSelected && !isCorrect -> red
        else -> SaltTheme.colors.text
    }

    Row(
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(12.dp))
            .background(bgColor)
            .border(width = 1.dp, color = borderColor, shape = RoundedCornerShape(12.dp))
            .clickable(enabled = !answered, onClick = onClick)
            .padding(horizontal = 14.dp, vertical = 13.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(12.dp)
    ) {
        Box(
            modifier = Modifier
                .size(28.dp)
                .clip(RoundedCornerShape(8.dp))
                .background(badgeBg),
            contentAlignment = Alignment.Center
        ) {
            Text(
                text = badge,
                fontSize = 13.sp,
                fontWeight = FontWeight.Bold,
                color = badgeText,
                maxLines = 1,
                softWrap = false
            )
        }

        Text(
            text = text,
            fontSize = 15.sp,
            fontWeight = if (answered && (isCorrect || isSelected)) FontWeight.SemiBold else FontWeight.Normal,
            color = textColor,
            maxLines = 2,
            overflow = TextOverflow.Ellipsis,
            lineHeight = 20.sp,
            modifier = Modifier.weight(1f)
        )

        if (answered && (isCorrect || isSelected)) {
            Image(
                painter = rememberVectorPainter(
                    if (isCorrect) Icons.Rounded.Check else Icons.Rounded.Close
                ),
                contentDescription = null,
                colorFilter = ColorFilter.tint(if (isCorrect) green else red),
                modifier = Modifier.size(18.dp)
            )
        }
    }
}

@Composable
private fun FsrsRatingChip(
    label: String,
    days: Long,
    tint: Color,
    modifier: Modifier = Modifier,
    onClick: () -> Unit
) {
    val intervalText = if (days <= 0L) "今天" else "${days}天"
    Column(
        modifier = modifier
            .clip(RoundedCornerShape(12.dp))
            .background(tint.copy(alpha = 0.12f))
            .border(width = 1.dp, color = tint.copy(alpha = 0.35f), shape = RoundedCornerShape(12.dp))
            .clickable(onClick = onClick)
            .padding(horizontal = 4.dp, vertical = 10.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.Center
    ) {
        Text(
            text = label,
            fontSize = 14.sp,
            fontWeight = FontWeight.SemiBold,
            color = tint,
            maxLines = 1,
            softWrap = false
        )
        Spacer(modifier = Modifier.height(2.dp))
        Text(
            text = intervalText,
            fontSize = 11.sp,
            color = SaltTheme.colors.subText,
            maxLines = 1,
            softWrap = false
        )
    }
}
