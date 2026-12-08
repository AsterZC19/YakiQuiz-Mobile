package com.yakiquiz.app.ui.practice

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
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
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
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.rememberVectorPainter
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.moriafly.salt.ui.Button
import com.moriafly.salt.ui.Item
import com.moriafly.salt.ui.ItemEdit
import com.moriafly.salt.ui.ItemOuterTitle
import com.moriafly.salt.ui.ItemSwitcher
import com.moriafly.salt.ui.ItemValue
import com.moriafly.salt.ui.RoundedColumn
import com.moriafly.salt.ui.SaltTheme
import com.moriafly.salt.ui.Text
import com.moriafly.salt.ui.TextButton
import com.moriafly.salt.ui.TitleBar
import com.moriafly.salt.ui.UnstableSaltUiApi
import com.moriafly.salt.ui.dialog.BasicDialog
import com.yakiquiz.app.audio.TtsController
import com.yakiquiz.app.data.CorpusRepository
import com.yakiquiz.app.data.ProgressStore
import com.yakiquiz.app.model.GrammarItem
import com.yakiquiz.app.model.QuestionItem

private enum class GrammarSubTab(val label: String) {
    QUIZ("刷题"),
    REFERENCE("语法库")
}

private val GRAMMAR_LEVELS = listOf("N5", "N4", "N3", "N2", "N1", "全部")

@OptIn(UnstableSaltUiApi::class)
@Composable
fun GrammarQuizScreen(
    repository: CorpusRepository,
    progressStore: ProgressStore,
    tts: TtsController,
    level: String,
    onSelectLevel: (String) -> Unit = {},
    onBack: () -> Unit
) {
    val progress by progressStore.progress.collectAsState()

    var subTab by remember { mutableStateOf(GrammarSubTab.QUIZ) }
    var selectedLevel by remember { mutableStateOf(level.ifBlank { "N5" }) }

    LaunchedEffect(level) {
        selectedLevel = level.ifBlank { "N5" }
    }

    var allQuestions by remember { mutableStateOf<List<QuestionItem>>(emptyList()) }
    var allGrammars by remember { mutableStateOf<List<GrammarItem>>(emptyList()) }

    LaunchedEffect(Unit) {
        allQuestions = repository.getQuestions()
        allGrammars = repository.getGrammars()
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(SaltTheme.colors.background)
    ) {
        TitleBar(
            onBack = onBack,
            text = "JLPT 语法"
        )

        RoundedColumn(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 16.dp, vertical = 6.dp)
        ) {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 10.dp, vertical = 8.dp),
                horizontalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                GrammarSubTab.entries.forEach { tab ->
                    val active = tab == subTab
                    Box(
                        modifier = Modifier
                            .weight(1f)
                            .clip(RoundedCornerShape(10.dp))
                            .background(
                                if (active) SaltTheme.colors.highlight
                                else SaltTheme.colors.background
                            )
                            .clickable { subTab = tab }
                            .padding(vertical = 8.dp),
                        contentAlignment = Alignment.Center
                    ) {
                        Text(
                            text = tab.label,
                            fontSize = 14.sp,
                            fontWeight = if (active) FontWeight.Bold else FontWeight.Medium,
                            color = if (active) SaltTheme.colors.onHighlight else SaltTheme.colors.text,
                            maxLines = 1,
                            softWrap = false
                        )
                    }
                }
            }

            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 10.dp, vertical = 6.dp),
                horizontalArrangement = Arrangement.spacedBy(6.dp)
            ) {
                GRAMMAR_LEVELS.forEach { lv ->
                    val active = lv == selectedLevel
                    Box(
                        modifier = Modifier
                            .weight(1f)
                            .clip(RoundedCornerShape(8.dp))
                            .background(
                                if (active) SaltTheme.colors.highlight
                                else SaltTheme.colors.background
                            )
                            .clickable {
                                selectedLevel = lv
                                onSelectLevel(lv)
                            }
                            .padding(vertical = 6.dp),
                        contentAlignment = Alignment.Center
                    ) {
                        Text(
                            text = lv,
                            fontSize = 12.sp,
                            fontWeight = if (active) FontWeight.Bold else FontWeight.Medium,
                            color = if (active) SaltTheme.colors.onHighlight else SaltTheme.colors.text,
                            maxLines = 1,
                            softWrap = false
                        )
                    }
                }
            }
        }

        when (subTab) {
            GrammarSubTab.QUIZ -> QuizContent(
                questions = allQuestions,
                selectedLevel = selectedLevel,
                ttsRate = progress.settings.ttsRate,
                initialShuffle = progress.settings.shuffleVocab,
                completedIds = progress.completedQuestionIds,
                tts = tts,
                onMarkDone = { id, correct -> progressStore.markQuestionDone(id, correct) }
            )

            GrammarSubTab.REFERENCE -> GrammarReferenceContent(
                grammars = allGrammars,
                selectedLevel = selectedLevel,
                learnedIds = progress.learnedGrammarIds,
                favoriteIds = progress.favoriteGrammarIds,
                ttsRate = progress.settings.ttsRate,
                tts = tts,
                onToggleLearned = { id, learned -> progressStore.markGrammarLearned(id, learned) },
                onToggleFavorite = { id -> progressStore.toggleGrammarFavorite(id) }
            )
        }
    }
}

@OptIn(UnstableSaltUiApi::class)
@Composable
private fun QuizContent(
    questions: List<QuestionItem>,
    selectedLevel: String,
    ttsRate: Float,
    initialShuffle: Boolean,
    completedIds: Set<String>,
    tts: TtsController,
    onMarkDone: (String, Boolean) -> Unit
) {
    var shuffleOrder by remember { mutableStateOf(initialShuffle) }
    val filtered = remember(questions, selectedLevel, shuffleOrder) {
        val base = if (selectedLevel == "全部") questions
        else questions.filter { it.l.equals(selectedLevel, ignoreCase = true) }
        if (shuffleOrder) base.shuffled() else base
    }

    var index by remember(selectedLevel, shuffleOrder) { mutableIntStateOf(0) }
    var answered by remember(selectedLevel, shuffleOrder) { mutableStateOf(false) }
    var isCorrect by remember(selectedLevel, shuffleOrder) { mutableStateOf(false) }
    var selectedChoiceIndex by remember(selectedLevel, shuffleOrder) { mutableStateOf<Int?>(null) }
    var selectedOrder by remember(selectedLevel, shuffleOrder) { mutableStateOf<List<Int>>(emptyList()) }

    val current = filtered.getOrNull(index)

    Column(
        modifier = Modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
    ) {
        if (current == null) {
            RoundedColumn(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(16.dp)
            ) {
                Text(
                    text = if (questions.isEmpty()) "正在加载题库..." else "当前筛选暂无题目",
                    fontSize = 15.sp,
                    color = SaltTheme.colors.subText,
                    modifier = Modifier.padding(16.dp)
                )
            }
            return@Column
        }

        val typeLabel = when (current.t) {
            "order" -> "排序题"
            "star" -> "★ 位置题"
            else -> "单选题"
        }

        ItemOuterTitle(
            text = "${current.l} · $typeLabel · 第 ${index + 1}/${filtered.size} 题 (已做 ${completedIds.size})"
        )

        RoundedColumn(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 16.dp, vertical = 4.dp)
        ) {
            ItemSwitcher(
                state = shuffleOrder,
                onChange = { shuffleOrder = it },
                text = "乱序出题",
                sub = if (shuffleOrder) "随机打乱当前题库顺序" else "按题库默认顺序"
            )
        }

        RoundedColumn(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 16.dp)
        ) {
            Column(modifier = Modifier.padding(16.dp)) {
                if (current.s.isNotBlank()) {
                    Text(
                        text = current.s,
                        fontSize = 17.sp,
                        fontWeight = FontWeight.Medium,
                        color = SaltTheme.colors.text
                    )
                    Spacer(modifier = Modifier.height(6.dp))
                }
                if (current.p.isNotBlank()) {
                    Text(
                        text = current.p,
                        fontSize = 14.sp,
                        color = SaltTheme.colors.subText
                    )
                }
            }

            val speakTarget = current.s.ifBlank { current.p }
            if (speakTarget.isNotBlank()) {
                Item(
                    onClick = { tts.speak(speakTarget, rate = ttsRate) },
                    text = "朗读例句",
                    iconPainter = rememberVectorPainter(Icons.Rounded.VolumeUp)
                )
            }

            val options = current.optionTexts
            if (current.isOrderType) {
                val chosenPreview = if (selectedOrder.isEmpty()) {
                    "请按顺序点击下方选项（需选 ${current.a.size} 项）"
                } else {
                    selectedOrder.joinToString(" → ") { idx -> options.getOrElse(idx) { "" } }
                }
                ItemValue(text = "当前排序", sub = chosenPreview)

                options.forEachIndexed { idx, optText ->
                    if (optText.isNotBlank()) {
                        val orderPos = selectedOrder.indexOf(idx)
                        val prefix = if (orderPos >= 0) "[${orderPos + 1}] " else ""
                        Item(
                            onClick = {
                                if (!answered) {
                                    val nextOrder = if (idx in selectedOrder) {
                                        selectedOrder - idx
                                    } else {
                                        selectedOrder + idx
                                    }
                                    selectedOrder = nextOrder
                                    if (nextOrder.size == current.a.size) {
                                        answered = true
                                        isCorrect = (nextOrder == current.a)
                                        onMarkDone(current.i, isCorrect)
                                    }
                                }
                            },
                            text = prefix + optText,
                            textColor = if (orderPos >= 0) SaltTheme.colors.highlight else SaltTheme.colors.text
                        )
                    }
                }

                if (!answered && selectedOrder.isNotEmpty()) {
                    TextButton(
                        onClick = { selectedOrder = emptyList() },
                        text = "清空重选",
                        textColor = SaltTheme.colors.text,
                        backgroundColor = SaltTheme.colors.background,
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(horizontal = 16.dp, vertical = 8.dp)
                    )
                }
            } else {
                val correctIdx = current.a.firstOrNull()
                options.forEachIndexed { idx, optText ->
                    if (optText.isNotBlank()) {
                        val prefix = when {
                            !answered -> ""
                            idx == correctIdx -> "[正确] "
                            idx == selectedChoiceIndex -> "[错误] "
                            else -> ""
                        }
                        Item(
                            onClick = {
                                if (!answered) {
                                    selectedChoiceIndex = idx
                                    answered = true
                                    isCorrect = (idx == correctIdx)
                                    onMarkDone(current.i, isCorrect)
                                }
                            },
                            text = prefix + optText,
                            textColor = when {
                                answered && idx == correctIdx -> Color(0xFF2E7D32)
                                answered && idx == selectedChoiceIndex -> Color(0xFFD32F2F)
                                else -> SaltTheme.colors.text
                            }
                        )
                    }
                }
            }
        }

        if (answered) {
            ItemOuterTitle(text = if (isCorrect) "回答正确" else "回答错误")
            RoundedColumn(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 16.dp)
            ) {
                Column(modifier = Modifier.padding(16.dp)) {
                    if (current.isOrderType) {
                        val answerSeq = current.a.joinToString(" → ") { idx ->
                            current.optionTexts.getOrElse(idx) { "" }
                        }
                        Text(
                            text = "正确顺序：$answerSeq",
                            fontSize = 14.sp,
                            fontWeight = FontWeight.SemiBold,
                            color = Color(0xFF2E7D32)
                        )
                        Spacer(modifier = Modifier.height(6.dp))
                    }
                    Text(
                        text = current.e.ifBlank { "暂无解析" },
                        fontSize = 14.sp,
                        color = SaltTheme.colors.text
                    )
                }
            }

            Spacer(modifier = Modifier.height(12.dp))
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 16.dp),
                horizontalArrangement = Arrangement.spacedBy(10.dp)
            ) {
                TextButton(
                    onClick = {
                        index = if (index > 0) index - 1 else filtered.lastIndex
                        answered = false
                        selectedChoiceIndex = null
                        selectedOrder = emptyList()
                    },
                    text = "上一题",
                    textColor = SaltTheme.colors.text,
                    backgroundColor = SaltTheme.colors.subBackground,
                    modifier = Modifier.weight(1f)
                )
                Button(
                    onClick = {
                        index = if (index + 1 < filtered.size) index + 1 else 0
                        answered = false
                        selectedChoiceIndex = null
                        selectedOrder = emptyList()
                    },
                    text = "下一题",
                    modifier = Modifier.weight(1f)
                )
            }
        }

        Spacer(modifier = Modifier.height(24.dp))
    }
}

@OptIn(UnstableSaltUiApi::class)
@Composable
private fun GrammarReferenceContent(
    grammars: List<GrammarItem>,
    selectedLevel: String,
    learnedIds: Set<String>,
    favoriteIds: Set<String>,
    ttsRate: Float,
    tts: TtsController,
    onToggleLearned: (String, Boolean) -> Unit,
    onToggleFavorite: (String) -> Unit
) {
    var query by remember { mutableStateOf("") }
    var activeGrammar by remember { mutableStateOf<GrammarItem?>(null) }

    val filtered = remember(grammars, selectedLevel, query) {
        val q = query.trim().lowercase()
        grammars.filter { item ->
            val levelMatch = selectedLevel == "全部" || item.l.equals(selectedLevel, ignoreCase = true)
            val queryMatch = q.isEmpty() ||
                item.p.lowercase().contains(q) ||
                item.m.lowercase().contains(q) ||
                item.r.lowercase().contains(q)
            levelMatch && queryMatch
        }
    }

    Column(modifier = Modifier.fillMaxSize()) {
        RoundedColumn(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 16.dp, vertical = 4.dp)
        ) {
            ItemEdit(
                text = query,
                onChange = { query = it },
                hint = "搜索语法条目、接续或中文释义"
            )
        }

        ItemOuterTitle(text = "共 ${filtered.size} 条语法")

        LazyColumn(
            modifier = Modifier
                .fillMaxSize()
                .padding(horizontal = 16.dp),
            verticalArrangement = Arrangement.spacedBy(8.dp)
        ) {
            items(filtered, key = { it.i }) { item ->
                RoundedColumn(modifier = Modifier.fillMaxWidth()) {
                    Item(
                        onClick = { activeGrammar = item },
                        text = item.p,
                        sub = "${item.l} · ${item.m}",
                        tag = when {
                            item.i in favoriteIds -> "★"
                            item.i in learnedIds -> "已学"
                            else -> null
                        }
                    )
                }
            }
            item {
                Spacer(modifier = Modifier.height(20.dp))
            }
        }
    }

    val detail = activeGrammar
    if (detail != null) {
        BasicDialog(onDismissRequest = { activeGrammar = null }) {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(16.dp)
                    .verticalScroll(rememberScrollState())
            ) {
                Text(
                    text = detail.p,
                    fontSize = 20.sp,
                    fontWeight = FontWeight.Bold,
                    color = SaltTheme.colors.text
                )
                Spacer(modifier = Modifier.height(4.dp))
                Text(
                    text = "${detail.l} · ${detail.r}",
                    fontSize = 13.sp,
                    color = SaltTheme.colors.subText
                )
                Spacer(modifier = Modifier.height(10.dp))
                Text(
                    text = "意思：${detail.m}",
                    fontSize = 15.sp,
                    color = SaltTheme.colors.text
                )
                if (detail.u.isNotBlank()) {
                    Spacer(modifier = Modifier.height(6.dp))
                    Text(
                        text = "接续：${detail.u}",
                        fontSize = 14.sp,
                        color = SaltTheme.colors.subText
                    )
                }
                if (detail.e.isNotBlank()) {
                    Spacer(modifier = Modifier.height(8.dp))
                    Text(
                        text = "例句：${detail.e}",
                        fontSize = 14.sp,
                        color = SaltTheme.colors.text
                    )
                    Spacer(modifier = Modifier.height(6.dp))
                    TextButton(
                        onClick = { tts.speak(detail.e, rate = ttsRate) },
                        text = "朗读例句",
                        modifier = Modifier.fillMaxWidth()
                    )
                }
                if (detail.n.isNotBlank()) {
                    Spacer(modifier = Modifier.height(8.dp))
                    Text(
                        text = "说明：${detail.n}",
                        fontSize = 13.sp,
                        color = SaltTheme.colors.subText
                    )
                }
                Spacer(modifier = Modifier.height(10.dp))
                ItemSwitcher(
                    state = detail.i in learnedIds,
                    onChange = { onToggleLearned(detail.i, it) },
                    text = "标记为已掌握"
                )
                ItemSwitcher(
                    state = detail.i in favoriteIds,
                    onChange = { onToggleFavorite(detail.i) },
                    text = "收藏语法"
                )
                Spacer(modifier = Modifier.height(10.dp))
                Button(
                    onClick = { activeGrammar = null },
                    text = "关闭",
                    modifier = Modifier.fillMaxWidth()
                )
            }
        }
    }
}
