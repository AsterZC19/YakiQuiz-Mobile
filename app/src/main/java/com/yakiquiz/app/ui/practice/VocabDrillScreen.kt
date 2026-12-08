package com.yakiquiz.app.ui.practice

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.VolumeUp
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.rememberVectorPainter
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.moriafly.salt.ui.Button
import com.moriafly.salt.ui.Item
import com.moriafly.salt.ui.ItemEdit
import com.moriafly.salt.ui.ItemOuterTitle
import com.moriafly.salt.ui.ItemSwitcher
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
import com.yakiquiz.app.model.DrillRound
import com.yakiquiz.app.model.FsrsCard
import com.yakiquiz.app.model.FsrsRating
import com.yakiquiz.app.model.VocabItem
import com.yakiquiz.app.ui.components.FilterChipRow
import java.time.LocalDate

private val VOCAB_LEVEL_OPTIONS = listOf("全部", "N5", "N4", "N3", "N2", "N1").map { it to it }

@OptIn(UnstableSaltUiApi::class)
@Composable
fun VocabDrillScreen(
    repository: CorpusRepository,
    progressStore: ProgressStore,
    tts: TtsController,
    level: String,
    onSelectLevel: (String) -> Unit = {},
    onBack: () -> Unit
) {
    val progress by progressStore.progress.collectAsState()
    val todayEpochDay = remember { LocalDate.now().toEpochDay() }

    var activeLevel by remember { mutableStateOf(level.ifBlank { "N5" }) }
    LaunchedEffect(level) {
        activeLevel = level.ifBlank { "N5" }
    }

    var allVocab by remember { mutableStateOf<List<VocabItem>>(emptyList()) }
    var queue by remember { mutableStateOf<List<VocabItem>>(emptyList()) }
    var cardIndex by remember { mutableIntStateOf(0) }
    var currentRound by remember { mutableStateOf(DrillRound.AUDIO_TO_MEANING) }
    var blindListening by remember { mutableStateOf(!progress.settings.autoPlayAudio) }
    var answeredRound by remember { mutableStateOf(false) }
    var lastRoundCorrect by remember { mutableStateOf(false) }
    var selectedChoice by remember { mutableStateOf<String?>(null) }
    var userInput by remember { mutableStateOf("") }
    var awaitingRating by remember { mutableStateOf(false) }
    var sessionCompleted by remember { mutableIntStateOf(0) }

    LaunchedEffect(activeLevel) {
        val loaded = repository.getVocab()
        allVocab = loaded
        val levelList = if (activeLevel == "全部") {
            loaded
        } else {
            loaded.filter { it.lv.equals(activeLevel, ignoreCase = true) }
        }
        val pool = levelList.ifEmpty { loaded }
        val byId = pool.associateBy { it.id }

        val dueIds = FsrsEngine.dueCardIds(progress.fsrsCards, todayEpochDay)
        val dueItems = dueIds.mapNotNull { byId[it] }
        val dueSet = dueItems.map { it.id }.toSet()
        val newItems = pool
            .filter { it.id !in dueSet && it.id !in progress.fsrsCards }
            .take((20 - dueItems.size).coerceAtLeast(5))

        queue = (dueItems + newItems).take(20)
        cardIndex = 0
        currentRound = DrillRound.AUDIO_TO_MEANING
        answeredRound = false
        lastRoundCorrect = false
        awaitingRating = false
        selectedChoice = null
        userInput = ""
    }

    val currentItem = queue.getOrNull(cardIndex)

    LaunchedEffect(currentItem?.id, currentRound) {
        if (currentItem != null && currentRound == DrillRound.AUDIO_TO_MEANING && progress.settings.autoPlayAudio) {
            tts.speak(currentItem.w.ifBlank { currentItem.r }, rate = progress.settings.ttsRate)
        }
    }

    fun resetForNextCard() {
        cardIndex += 1
        currentRound = DrillRound.AUDIO_TO_MEANING
        answeredRound = false
        lastRoundCorrect = false
        selectedChoice = null
        userInput = ""
        awaitingRating = false
    }

    fun advanceAfterCorrect() {
        val next = FsrsEngine.nextRound(currentRound, true)
        if (next != null) {
            currentRound = next
            answeredRound = false
            lastRoundCorrect = false
            selectedChoice = null
            userInput = ""
        } else {
            awaitingRating = true
        }
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(SaltTheme.colors.background)
            .verticalScroll(rememberScrollState())
    ) {
        TitleBar(
            onBack = onBack,
            text = "FSRS 单词复习 ($activeLevel)"
        )

        FilterChipRow(
            options = VOCAB_LEVEL_OPTIONS,
            selectedKey = activeLevel,
            onSelect = { lv ->
                activeLevel = lv
                onSelectLevel(lv)
            }
        )

        if (queue.isEmpty()) {
            RoundedColumn(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(16.dp)
            ) {
                Text(
                    text = "正在加载词库或当前等级暂无可复习词汇",
                    fontSize = 15.sp,
                    color = SaltTheme.colors.subText,
                    modifier = Modifier.padding(16.dp)
                )
            }
            return@Column
        }

        if (currentItem == null) {
            ItemOuterTitle(text = "本轮完成")
            RoundedColumn(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 16.dp)
            ) {
                Text(
                    text = "已完成 $sessionCompleted 个单词的三轮主动回忆与 FSRS 调度。",
                    fontSize = 15.sp,
                    color = SaltTheme.colors.text,
                    modifier = Modifier.padding(16.dp)
                )
                Button(
                    onClick = onBack,
                    text = "返回练习中心",
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(horizontal = 16.dp, vertical = 12.dp)
                )
            }
            return@Column
        }

        ItemOuterTitle(
            text = "进度 ${cardIndex + 1}/${queue.size} · 第 ${currentRound.roundNumber}/3 轮"
        )

        RoundedColumn(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 16.dp)
        ) {
            ItemSwitcher(
                state = blindListening,
                onChange = { blindListening = it },
                text = "盲听模式",
                sub = "第 1 轮答题前隐藏日文拼写"
            )
            Item(
                onClick = {
                    tts.speak(currentItem.w.ifBlank { currentItem.r }, rate = progress.settings.ttsRate)
                },
                text = "播放发音",
                sub = "语速 ${progress.settings.ttsRate}x",
                iconPainter = rememberVectorPainter(Icons.Rounded.VolumeUp)
            )
            Item(
                onClick = {
                    tts.speak(currentItem.w.ifBlank { currentItem.r }, rate = 0.7f)
                },
                text = "慢速重听 (0.7x)",
                iconPainter = rememberVectorPainter(Icons.Rounded.VolumeUp)
            )
        }

        if (awaitingRating) {
            val existingCard = progress.fsrsCards[currentItem.id] ?: FsrsCard(id = currentItem.id)
            val previews = remember(currentItem.id, todayEpochDay) {
                FsrsEngine.previewIntervals(existingCard, todayEpochDay)
            }

            ItemOuterTitle(text = "记忆评分 (FSRS)")
            RoundedColumn(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 16.dp)
            ) {
                Column(modifier = Modifier.padding(16.dp)) {
                    Text(
                        text = currentItem.w,
                        fontSize = 24.sp,
                        fontWeight = FontWeight.Bold,
                        color = SaltTheme.colors.text
                    )
                    if (currentItem.r.isNotBlank() && currentItem.r != currentItem.w) {
                        Text(
                            text = currentItem.r,
                            fontSize = 15.sp,
                            color = SaltTheme.colors.subText
                        )
                    }
                    Spacer(modifier = Modifier.height(6.dp))
                    Text(
                        text = currentItem.m,
                        fontSize = 16.sp,
                        color = SaltTheme.colors.text
                    )
                    if (currentItem.ex.isNotBlank()) {
                        Spacer(modifier = Modifier.height(6.dp))
                        Text(
                            text = currentItem.ex,
                            fontSize = 13.sp,
                            color = SaltTheme.colors.subText
                        )
                    }
                    Spacer(modifier = Modifier.height(14.dp))
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(8.dp)
                    ) {
                        RatingButton(
                            label = "重来",
                            days = previews[FsrsRating.AGAIN] ?: 0L,
                            color = Color(0xFFD32F2F),
                            modifier = Modifier.weight(1f),
                            onClick = {
                                progressStore.recordFsrsReview(currentItem.id, FsrsRating.AGAIN, todayEpochDay)
                                sessionCompleted += 1
                                resetForNextCard()
                            }
                        )
                        RatingButton(
                            label = "困难",
                            days = previews[FsrsRating.HARD] ?: 1L,
                            color = Color(0xFFF57C00),
                            modifier = Modifier.weight(1f),
                            onClick = {
                                progressStore.recordFsrsReview(currentItem.id, FsrsRating.HARD, todayEpochDay)
                                sessionCompleted += 1
                                resetForNextCard()
                            }
                        )
                        RatingButton(
                            label = "良好",
                            days = previews[FsrsRating.GOOD] ?: 3L,
                            color = SaltTheme.colors.highlight,
                            modifier = Modifier.weight(1f),
                            onClick = {
                                progressStore.recordFsrsReview(currentItem.id, FsrsRating.GOOD, todayEpochDay)
                                sessionCompleted += 1
                                resetForNextCard()
                            }
                        )
                        RatingButton(
                            label = "简单",
                            days = previews[FsrsRating.EASY] ?: 6L,
                            color = Color(0xFF2E7D32),
                            modifier = Modifier.weight(1f),
                            onClick = {
                                progressStore.recordFsrsReview(currentItem.id, FsrsRating.EASY, todayEpochDay)
                                sessionCompleted += 1
                                resetForNextCard()
                            }
                        )
                    }
                }
            }
            Spacer(modifier = Modifier.height(24.dp))
            return@Column
        }

        when (currentRound) {
            DrillRound.AUDIO_TO_MEANING -> {
                val options = remember(currentItem.id, allVocab.size) {
                    val distractors = allVocab
                        .asSequence()
                        .filter { it.id != currentItem.id && it.m.isNotBlank() && it.m != currentItem.m }
                        .shuffled()
                        .take(3)
                        .map { it.m }
                        .toList()
                    (listOf(currentItem.m) + distractors).distinct().shuffled()
                }

                ItemOuterTitle(text = "第 1 轮：听音选义")
                RoundedColumn(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(horizontal = 16.dp)
                ) {
                    Column(modifier = Modifier.padding(16.dp)) {
                        if (!blindListening || answeredRound) {
                            Text(
                                text = currentItem.w,
                                fontSize = 26.sp,
                                fontWeight = FontWeight.Bold,
                                color = SaltTheme.colors.text
                            )
                            if (currentItem.r.isNotBlank() && currentItem.r != currentItem.w) {
                                Text(
                                    text = currentItem.r,
                                    fontSize = 15.sp,
                                    color = SaltTheme.colors.subText
                                )
                            }
                        } else {
                            Text(
                                text = "盲听中：请先点击播放发音并选择词义",
                                fontSize = 15.sp,
                                color = SaltTheme.colors.subText
                            )
                        }
                    }

                    options.forEach { opt ->
                        val prefix = when {
                            !answeredRound -> ""
                            opt == currentItem.m -> "[正确] "
                            opt == selectedChoice -> "[错误] "
                            else -> ""
                        }
                        Item(
                            onClick = {
                                if (!answeredRound) {
                                    selectedChoice = opt
                                    answeredRound = true
                                    lastRoundCorrect = (opt == currentItem.m)
                                }
                            },
                            text = prefix + opt,
                            textColor = when {
                                answeredRound && opt == currentItem.m -> Color(0xFF2E7D32)
                                answeredRound && opt == selectedChoice -> Color(0xFFD32F2F)
                                else -> SaltTheme.colors.text
                            }
                        )
                    }
                }
            }

            DrillRound.KANJI_TO_KANA -> {
                val hasKanji = currentItem.w.isNotBlank() && currentItem.w != currentItem.r && currentItem.r.isNotBlank()
                val correctAnswer = if (hasKanji) currentItem.r else FsrsEngine.kanaToRomaji(currentItem.r.ifBlank { currentItem.w })
                val options = remember(currentItem.id, allVocab.size, hasKanji) {
                    val distractors = allVocab
                        .asSequence()
                        .filter { it.id != currentItem.id }
                        .map { v ->
                            if (hasKanji) v.r else FsrsEngine.kanaToRomaji(v.r.ifBlank { v.w })
                        }
                        .filter { it.isNotBlank() && it != correctAnswer }
                        .distinct()
                        .shuffled()
                        .take(3)
                        .toList()
                    (listOf(correctAnswer) + distractors).distinct().shuffled()
                }

                ItemOuterTitle(
                    text = if (hasKanji) "第 2 轮：看汉字选读音" else "第 2 轮：看假名选罗马音"
                )
                RoundedColumn(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(horizontal = 16.dp)
                ) {
                    Text(
                        text = if (hasKanji) currentItem.w else currentItem.r.ifBlank { currentItem.w },
                        fontSize = 26.sp,
                        fontWeight = FontWeight.Bold,
                        color = SaltTheme.colors.text,
                        modifier = Modifier.padding(16.dp)
                    )
                    options.forEach { opt ->
                        val prefix = when {
                            !answeredRound -> ""
                            opt == correctAnswer -> "[正确] "
                            opt == selectedChoice -> "[错误] "
                            else -> ""
                        }
                        Item(
                            onClick = {
                                if (!answeredRound) {
                                    selectedChoice = opt
                                    answeredRound = true
                                    lastRoundCorrect = (opt == correctAnswer)
                                }
                            },
                            text = prefix + opt,
                            textColor = when {
                                answeredRound && opt == correctAnswer -> Color(0xFF2E7D32)
                                answeredRound && opt == selectedChoice -> Color(0xFFD32F2F)
                                else -> SaltTheme.colors.text
                            }
                        )
                    }
                }
            }

            DrillRound.TYPING_SPELLING -> {
                ItemOuterTitle(text = "第 3 轮：拼写回忆")
                RoundedColumn(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(horizontal = 16.dp)
                ) {
                    Column(modifier = Modifier.padding(16.dp)) {
                        Text(
                            text = "释义：${currentItem.m}",
                            fontSize = 17.sp,
                            fontWeight = FontWeight.Medium,
                            color = SaltTheme.colors.text
                        )
                        if (currentItem.p.isNotBlank()) {
                            Text(
                                text = "词性：${currentItem.p}",
                                fontSize = 13.sp,
                                color = SaltTheme.colors.subText
                            )
                        }
                    }

                    ItemEdit(
                        text = userInput,
                        onChange = { userInput = it },
                        hint = "输入假名、汉字或罗马音",
                        keyboardOptions = KeyboardOptions(imeAction = ImeAction.Done),
                        keyboardActions = KeyboardActions(
                            onDone = {
                                if (!answeredRound && userInput.isNotBlank()) {
                                    answeredRound = true
                                    lastRoundCorrect = FsrsEngine.matchVocabDrill(
                                        userInput,
                                        currentItem,
                                        DrillRound.TYPING_SPELLING
                                    )
                                }
                            }
                        )
                    )

                    if (!answeredRound) {
                        Button(
                            onClick = {
                                answeredRound = true
                                lastRoundCorrect = FsrsEngine.matchVocabDrill(
                                    userInput,
                                    currentItem,
                                    DrillRound.TYPING_SPELLING
                                )
                            },
                            text = "检查拼写",
                            enabled = userInput.isNotBlank(),
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(horizontal = 16.dp, vertical = 10.dp)
                        )
                    } else {
                        Text(
                            text = if (lastRoundCorrect) {
                                "拼写正确：${currentItem.w}（${currentItem.r}）"
                            } else {
                                "正确答案：${currentItem.w}（${currentItem.r}）"
                            },
                            fontSize = 15.sp,
                            fontWeight = FontWeight.SemiBold,
                            color = if (lastRoundCorrect) Color(0xFF2E7D32) else Color(0xFFD32F2F),
                            modifier = Modifier.padding(horizontal = 16.dp, vertical = 10.dp)
                        )
                    }
                }
            }
        }

        if (answeredRound) {
            Spacer(modifier = Modifier.height(12.dp))
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 16.dp),
                horizontalArrangement = Arrangement.spacedBy(10.dp)
            ) {
                if (!lastRoundCorrect) {
                    TextButton(
                        onClick = {
                            answeredRound = false
                            selectedChoice = null
                            userInput = ""
                        },
                        text = "重做本轮",
                        textColor = SaltTheme.colors.text,
                        backgroundColor = SaltTheme.colors.subBackground,
                        modifier = Modifier.weight(1f)
                    )
                }
                Button(
                    onClick = { advanceAfterCorrect() },
                    text = if (currentRound == DrillRound.TYPING_SPELLING) "进入 FSRS 评分" else "下一轮",
                    modifier = Modifier.weight(1f)
                )
            }
        }

        Spacer(modifier = Modifier.height(24.dp))
    }
}

@Composable
private fun RatingButton(
    label: String,
    days: Long,
    color: Color,
    modifier: Modifier = Modifier,
    onClick: () -> Unit
) {
    val intervalText = if (days <= 0L) "今天" else "${days}天"
    TextButton(
        onClick = onClick,
        text = "$label\n$intervalText",
        textColor = Color.White,
        backgroundColor = color,
        modifier = modifier
    )
}
