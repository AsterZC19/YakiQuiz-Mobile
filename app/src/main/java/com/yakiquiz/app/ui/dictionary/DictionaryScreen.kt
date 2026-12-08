package com.yakiquiz.app.ui.dictionary

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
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
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.moriafly.salt.ui.ItemEdit
import com.moriafly.salt.ui.RoundedColumn
import com.moriafly.salt.ui.SaltTheme
import com.moriafly.salt.ui.Text
import com.moriafly.salt.ui.TitleBar
import com.moriafly.salt.ui.UnstableSaltUiApi
import com.moriafly.salt.ui.dialog.BasicDialog
import com.yakiquiz.app.audio.TtsController
import com.yakiquiz.app.data.CorpusRepository
import com.yakiquiz.app.data.FsrsEngine
import com.yakiquiz.app.data.ProgressStore
import com.yakiquiz.app.model.KanjiItem
import com.yakiquiz.app.model.VocabItem
import com.yakiquiz.app.ui.components.CompactActionButton
import com.yakiquiz.app.ui.components.DrawingCanvas
import com.yakiquiz.app.ui.components.EmptyStateCard
import com.yakiquiz.app.ui.components.FilterChipRow
import com.yakiquiz.app.ui.components.SpeakerIconButton

private val DICT_FILTERS = listOf(
    "ALL" to "全部",
    "N5" to "N5",
    "N4" to "N4",
    "N3" to "N3",
    "N2" to "N2",
    "N1" to "N1",
    "LEARNED" to "已学",
    "FAV" to "收藏"
)

@OptIn(UnstableSaltUiApi::class, ExperimentalLayoutApi::class)
@Composable
fun DictionaryScreen(
    repository: CorpusRepository,
    progressStore: ProgressStore,
    tts: TtsController,
    modifier: Modifier = Modifier
) {
    var vocabList by remember { mutableStateOf<List<VocabItem>>(emptyList()) }
    var kanjiList by remember { mutableStateOf<List<KanjiItem>>(emptyList()) }
    var mode by remember { mutableStateOf("vocab") }
    var query by remember { mutableStateOf("") }
    var filter by remember { mutableStateOf("ALL") }

    var selectedVocab by remember { mutableStateOf<VocabItem?>(null) }
    var selectedKanji by remember { mutableStateOf<KanjiItem?>(null) }

    val progress by progressStore.progress.collectAsState()
    val rate = progress.settings.ttsRate

    LaunchedEffect(Unit) {
        vocabList = repository.getVocab()
        kanjiList = repository.getKanji()
    }

    val vocabRomajiList = remember(vocabList) {
        vocabList.map { item ->
            item to FsrsEngine.kanaToRomaji(item.r).lowercase()
        }
    }

    val kanjiRomajiList = remember(kanjiList) {
        kanjiList.map { item ->
            item to (item.on + item.kun).map { FsrsEngine.kanaToRomaji(it).lowercase() }
        }
    }

    val filteredVocab = remember(vocabRomajiList, query, filter, progress.learnedVocabIds, progress.favoriteVocabIds) {
        val q = query.trim().lowercase()
        vocabRomajiList.mapNotNull { (item, romaji) ->
            val matchFilter = when (filter) {
                "ALL" -> true
                "LEARNED" -> item.id in progress.learnedVocabIds
                "FAV" -> item.id in progress.favoriteVocabIds
                else -> item.lv.equals(filter, ignoreCase = true)
            }
            if (!matchFilter) return@mapNotNull null
            if (q.isEmpty()) return@mapNotNull item
            val matches = item.w.lowercase().contains(q) ||
                item.r.lowercase().contains(q) ||
                item.m.lowercase().contains(q) ||
                romaji.contains(q)
            if (matches) item else null
        }
    }

    val filteredKanji = remember(kanjiRomajiList, query, filter, progress.learnedKanjiChars, progress.favoriteKanjiChars) {
        val q = query.trim().lowercase()
        kanjiRomajiList.mapNotNull { (item, romajis) ->
            val matchFilter = when (filter) {
                "ALL" -> true
                "LEARNED" -> item.c in progress.learnedKanjiChars
                "FAV" -> item.c in progress.favoriteKanjiChars
                else -> item.lv.equals(filter, ignoreCase = true)
            }
            if (!matchFilter) return@mapNotNull null
            if (q.isEmpty()) return@mapNotNull item
            val matches = item.c.contains(q) ||
                item.on.any { it.lowercase().contains(q) } ||
                item.kun.any { it.lowercase().contains(q) } ||
                item.ws.any { it.lowercase().contains(q) } ||
                romajis.any { it.contains(q) }
            if (matches) item else null
        }
    }

    Column(
        modifier = modifier
            .fillMaxSize()
            .background(SaltTheme.colors.background)
    ) {
        TitleBar(
            onBack = {},
            text = "词典",
            showBackBtn = false
        )

        FilterChipRow(
            options = listOf(
                "vocab" to "词汇 (${vocabList.size})",
                "kanji" to "汉字 (${kanjiList.size})"
            ),
            selectedKey = mode,
            onSelect = { mode = it }
        )

        RoundedColumn(modifier = Modifier.padding(top = 4.dp)) {
            ItemEdit(
                text = query,
                onChange = { query = it },
                hint = if (mode == "vocab") "搜索单词、假名、罗马音或释义" else "搜索汉字、音训读、罗马音或组词..."
            )
        }

        FilterChipRow(
            options = DICT_FILTERS,
            selectedKey = filter,
            onSelect = { filter = it }
        )

        val resultCount = if (mode == "vocab") filteredVocab.size else filteredKanji.size
        Text(
            text = "共 $resultCount 条结果",
            color = SaltTheme.colors.subText,
            fontSize = 12.sp,
            modifier = Modifier.padding(horizontal = SaltTheme.dimens.padding, vertical = 4.dp)
        )

        if (resultCount == 0) {
            EmptyStateCard(
                title = "没有匹配的结果",
                subtitle = "尝试更换关键词或切换筛选条件"
            )
        } else {
            LazyColumn(
                modifier = Modifier.fillMaxSize(),
                verticalArrangement = Arrangement.spacedBy(6.dp)
            ) {
                if (mode == "vocab") {
                    items(
                        items = filteredVocab,
                        key = { it.id }
                    ) { item ->
                        val isLearned = item.id in progress.learnedVocabIds
                        val isFav = item.id in progress.favoriteVocabIds
                        VocabRow(
                            item = item,
                            isLearned = isLearned,
                            isFav = isFav,
                            onClick = { selectedVocab = item },
                            onSpeak = { tts.speak(item.w, rate = rate) }
                        )
                    }
                } else {
                    items(
                        items = filteredKanji,
                        key = { it.c }
                    ) { item ->
                        val isLearned = item.c in progress.learnedKanjiChars
                        val isFav = item.c in progress.favoriteKanjiChars
                        KanjiRow(
                            item = item,
                            isLearned = isLearned,
                            isFav = isFav,
                            onClick = { selectedKanji = item },
                            onSpeak = { tts.speak(item.c, rate = rate) }
                        )
                    }
                }
                item { Spacer(modifier = Modifier.height(16.dp)) }
            }
        }
    }

    selectedVocab?.let { item ->
        val isLearned = item.id in progress.learnedVocabIds
        val isFav = item.id in progress.favoriteVocabIds

        BasicDialog(onDismissRequest = { selectedVocab = null }) {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(18.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp)
            ) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Column(modifier = Modifier.weight(1f)) {
                        Text(
                            text = item.w,
                            color = SaltTheme.colors.text,
                            fontSize = 26.sp,
                            fontWeight = FontWeight.Bold
                        )
                        if (item.r.isNotBlank()) {
                            Text(
                                text = item.r,
                                color = SaltTheme.colors.highlight,
                                fontSize = 14.sp
                            )
                        }
                    }
                    SpeakerIconButton(onClick = { tts.speak(item.w, rate = rate) })
                }

                val meta = listOfNotNull(
                    item.lv.takeIf { it.isNotBlank() },
                    item.p.takeIf { it.isNotBlank() }
                ).joinToString(" · ")
                if (meta.isNotBlank()) {
                    Text(
                        text = meta,
                        color = SaltTheme.colors.subText,
                        fontSize = 12.sp
                    )
                }

                Text(
                    text = item.m,
                    color = SaltTheme.colors.text,
                    fontSize = 15.sp
                )

                if (item.ex.isNotBlank()) {
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(10.dp))
                            .background(SaltTheme.colors.background)
                            .clickable { tts.speak(item.ex, rate = rate) }
                            .padding(10.dp),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Text(
                            text = item.ex,
                            color = SaltTheme.colors.text,
                            fontSize = 13.sp,
                            modifier = Modifier
                                .weight(1f)
                                .padding(end = 8.dp)
                        )
                        SpeakerIconButton(onClick = { tts.speak(item.ex, rate = rate) })
                    }
                }

                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    CompactActionButton(
                        text = if (isLearned) "已学 ✓" else "标记已学",
                        onClick = { progressStore.markVocabLearned(item.id, !isLearned) },
                        primary = !isLearned,
                        containerColor = if (isLearned) SaltTheme.colors.background else SaltTheme.colors.highlight,
                        contentColor = if (isLearned) SaltTheme.colors.text else SaltTheme.colors.onHighlight,
                        modifier = Modifier.weight(1f)
                    )
                    CompactActionButton(
                        text = if (isFav) "已收藏 ★" else "收藏",
                        onClick = { progressStore.toggleVocabFavorite(item.id) },
                        containerColor = SaltTheme.colors.background,
                        modifier = Modifier.weight(1f)
                    )
                }
                CompactActionButton(
                    text = "关闭",
                    onClick = { selectedVocab = null },
                    containerColor = SaltTheme.colors.background,
                    modifier = Modifier.fillMaxWidth()
                )
            }
        }
    }

    selectedKanji?.let { kanji ->
        val isLearned = kanji.c in progress.learnedKanjiChars
        val isFav = kanji.c in progress.favoriteKanjiChars

        BasicDialog(onDismissRequest = { selectedKanji = null }) {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .verticalScroll(rememberScrollState())
                    .padding(18.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp)
            ) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Row(
                        horizontalArrangement = Arrangement.spacedBy(12.dp),
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Text(
                            text = kanji.c,
                            color = SaltTheme.colors.text,
                            fontSize = 38.sp,
                            fontWeight = FontWeight.Bold
                        )
                        Column {
                            Text(
                                text = "${kanji.lv} · ${kanji.s} 画",
                                color = SaltTheme.colors.highlight,
                                fontSize = 13.sp,
                                fontWeight = FontWeight.Medium
                            )
                            if (kanji.on.isNotEmpty()) {
                                Text(
                                    text = "音读：${kanji.on.joinToString("、")}",
                                    color = SaltTheme.colors.text,
                                    fontSize = 12.sp
                                )
                            }
                            if (kanji.kun.isNotEmpty()) {
                                Text(
                                    text = "训读：${kanji.kun.joinToString("、")}",
                                    color = SaltTheme.colors.subText,
                                    fontSize = 12.sp
                                )
                            }
                        }
                    }
                    SpeakerIconButton(onClick = { tts.speak(kanji.c, rate = rate) })
                }

                if (kanji.ws.isNotEmpty()) {
                    Text(
                        text = "常用组词（点击朗读）",
                        color = SaltTheme.colors.subText,
                        fontSize = 12.sp
                    )
                    FlowRow(
                        horizontalArrangement = Arrangement.spacedBy(6.dp),
                        verticalArrangement = Arrangement.spacedBy(6.dp)
                    ) {
                        kanji.ws.forEach { word ->
                            Text(
                                text = word,
                                color = SaltTheme.colors.text,
                                fontSize = 13.sp,
                                modifier = Modifier
                                    .clip(RoundedCornerShape(8.dp))
                                    .background(SaltTheme.colors.background)
                                    .clickable { tts.speak(word, rate = rate) }
                                    .padding(horizontal = 10.dp, vertical = 6.dp)
                            )
                        }
                    }
                }

                DrawingCanvas(
                    guideChar = kanji.c,
                    showGrid = true
                )

                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    CompactActionButton(
                        text = if (isLearned) "已学 ✓" else "标记已学",
                        onClick = { progressStore.markKanjiLearned(kanji.c, !isLearned) },
                        primary = !isLearned,
                        containerColor = if (isLearned) SaltTheme.colors.background else SaltTheme.colors.highlight,
                        contentColor = if (isLearned) SaltTheme.colors.text else SaltTheme.colors.onHighlight,
                        modifier = Modifier.weight(1f)
                    )
                    CompactActionButton(
                        text = if (isFav) "已收藏 ★" else "收藏",
                        onClick = { progressStore.toggleKanjiFavorite(kanji.c) },
                        containerColor = SaltTheme.colors.background,
                        modifier = Modifier.weight(1f)
                    )
                }
                CompactActionButton(
                    text = "关闭",
                    onClick = { selectedKanji = null },
                    containerColor = SaltTheme.colors.background,
                    modifier = Modifier.fillMaxWidth()
                )
            }
        }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun VocabRow(
    item: VocabItem,
    isLearned: Boolean,
    isFav: Boolean,
    onClick: () -> Unit,
    onSpeak: () -> Unit
) {
    RoundedColumn(modifier = Modifier.padding(horizontal = SaltTheme.dimens.padding)) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .clickable(onClick = onClick)
                .padding(horizontal = 14.dp, vertical = 10.dp),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically
        ) {
            Column(
                modifier = Modifier
                    .weight(1f)
                    .padding(end = 8.dp),
                verticalArrangement = Arrangement.spacedBy(2.dp)
            ) {
                FlowRow(
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                    verticalArrangement = Arrangement.spacedBy(2.dp)
                ) {
                    Text(
                        text = item.w,
                        color = SaltTheme.colors.text,
                        fontSize = 16.sp,
                        fontWeight = FontWeight.SemiBold
                    )
                    if (item.r.isNotBlank() && item.r != item.w) {
                        Text(
                            text = item.r,
                            color = SaltTheme.colors.highlight,
                            fontSize = 13.sp
                        )
                    }
                    if (item.lv.isNotBlank()) {
                        Text(
                            text = item.lv,
                            color = SaltTheme.colors.subText,
                            fontSize = 11.sp
                        )
                    }
                    if (isLearned) {
                        Text(text = "✓", color = SaltTheme.colors.highlight, fontSize = 12.sp)
                    }
                    if (isFav) {
                        Text(text = "★", color = SaltTheme.colors.highlight, fontSize = 12.sp)
                    }
                }
                Text(
                    text = item.m,
                    color = SaltTheme.colors.subText,
                    fontSize = 13.sp,
                    maxLines = 2
                )
            }
            SpeakerIconButton(onClick = onSpeak)
        }
    }
}

@Composable
private fun KanjiRow(
    item: KanjiItem,
    isLearned: Boolean,
    isFav: Boolean,
    onClick: () -> Unit,
    onSpeak: () -> Unit
) {
    RoundedColumn(modifier = Modifier.padding(horizontal = SaltTheme.dimens.padding)) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .clickable(onClick = onClick)
                .padding(horizontal = 14.dp, vertical = 10.dp),
            horizontalArrangement = Arrangement.spacedBy(14.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            Text(
                text = item.c,
                color = SaltTheme.colors.text,
                fontSize = 28.sp,
                fontWeight = FontWeight.Bold
            )
            Column(
                modifier = Modifier.weight(1f),
                verticalArrangement = Arrangement.spacedBy(2.dp)
            ) {
                Row(
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Text(
                        text = "${item.lv} · ${item.s} 画",
                        color = SaltTheme.colors.highlight,
                        fontSize = 12.sp,
                        fontWeight = FontWeight.Medium
                    )
                    if (isLearned) {
                        Text(text = "✓", color = SaltTheme.colors.highlight, fontSize = 12.sp)
                    }
                    if (isFav) {
                        Text(text = "★", color = SaltTheme.colors.highlight, fontSize = 12.sp)
                    }
                }
                val readings = buildList {
                    if (item.on.isNotEmpty()) add("音: ${item.on.joinToString("、")}")
                    if (item.kun.isNotEmpty()) add("训: ${item.kun.joinToString("、")}")
                }.joinToString("  |  ")
                if (readings.isNotBlank()) {
                    Text(
                        text = readings,
                        color = SaltTheme.colors.subText,
                        fontSize = 12.sp,
                        maxLines = 1
                    )
                }
                if (item.ws.isNotEmpty()) {
                    Text(
                        text = item.ws.take(4).joinToString(" · "),
                        color = SaltTheme.colors.text,
                        fontSize = 12.sp,
                        maxLines = 1
                    )
                }
            }
            SpeakerIconButton(onClick = onSpeak)
        }
    }
}
