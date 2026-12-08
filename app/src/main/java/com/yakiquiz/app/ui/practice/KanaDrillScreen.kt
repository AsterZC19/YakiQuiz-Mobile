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
import com.moriafly.salt.ui.ItemOuterTitle
import com.moriafly.salt.ui.ItemSwitcher
import com.moriafly.salt.ui.ItemValue
import com.moriafly.salt.ui.RoundedColumn
import com.moriafly.salt.ui.SaltTheme
import com.moriafly.salt.ui.Text
import com.moriafly.salt.ui.TitleBar
import com.moriafly.salt.ui.UnstableSaltUiApi
import com.yakiquiz.app.audio.TtsController
import com.yakiquiz.app.data.CorpusRepository
import com.yakiquiz.app.data.ProgressStore
import com.yakiquiz.app.model.KanaFlatItem

private enum class KanaScriptFilter(val label: String) {
    ALL("全部"),
    HIRA("平假名"),
    KATA("片假名")
}

private enum class KanaDrillMode(val label: String) {
    AUDIO_TO_KANA("听音选假名"),
    KANA_TO_ROMAJI("假名选罗马音")
}

@OptIn(UnstableSaltUiApi::class)
@Composable
fun KanaDrillScreen(
    repository: CorpusRepository,
    progressStore: ProgressStore,
    tts: TtsController,
    onBack: () -> Unit
) {
    val progress by progressStore.progress.collectAsState()

    var hiraList by remember { mutableStateOf<List<KanaFlatItem>>(emptyList()) }
    var kataList by remember { mutableStateOf<List<KanaFlatItem>>(emptyList()) }
    var scriptFilter by remember { mutableStateOf(KanaScriptFilter.ALL) }
    var drillMode by remember { mutableStateOf(KanaDrillMode.AUDIO_TO_KANA) }

    var deckSeed by remember { mutableIntStateOf(0) }
    var deckIndex by remember { mutableIntStateOf(0) }
    var answered by remember { mutableStateOf(false) }
    var selectedOption by remember { mutableStateOf<String?>(null) }
    var correctCount by remember { mutableIntStateOf(0) }
    var totalCount by remember { mutableIntStateOf(0) }

    LaunchedEffect(Unit) {
        val data = repository.getKanaFlat()
        hiraList = data.hira
        kataList = data.kata
    }

    val pool = remember(hiraList, kataList, scriptFilter) {
        when (scriptFilter) {
            KanaScriptFilter.ALL -> hiraList + kataList
            KanaScriptFilter.HIRA -> hiraList
            KanaScriptFilter.KATA -> kataList
        }.filter { it.k.isNotBlank() && it.r.isNotBlank() }
    }

    val shuffledDeck = remember(pool, deckSeed) {
        pool.shuffled()
    }

    val currentItem = shuffledDeck.getOrNull(deckIndex)

    val options = remember(currentItem, pool, drillMode, deckSeed, deckIndex) {
        if (currentItem == null) {
            emptyList()
        } else {
            val targetValue = if (drillMode == KanaDrillMode.AUDIO_TO_KANA) currentItem.k else currentItem.r
            val distractors = pool
                .asSequence()
                .map { if (drillMode == KanaDrillMode.AUDIO_TO_KANA) it.k else it.r }
                .filter { it != targetValue }
                .distinct()
                .shuffled()
                .take(3)
                .toList()
            (listOf(targetValue) + distractors).distinct().shuffled()
        }
    }

    LaunchedEffect(currentItem, drillMode, deckSeed, deckIndex) {
        if (currentItem != null && drillMode == KanaDrillMode.AUDIO_TO_KANA) {
            tts.speakKana(currentItem.r, currentItem.k)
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
            text = "五十音练习"
        )

        ItemOuterTitle(text = "练习设置")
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
                KanaScriptFilter.entries.forEach { filter ->
                    val active = filter == scriptFilter
                    Box(
                        modifier = Modifier
                            .weight(1f)
                            .clip(RoundedCornerShape(10.dp))
                            .background(
                                if (active) SaltTheme.colors.highlight
                                else SaltTheme.colors.background
                            )
                            .clickable {
                                scriptFilter = filter
                                answered = false
                                selectedOption = null
                                deckIndex = 0
                                deckSeed += 1
                            }
                            .padding(vertical = 8.dp),
                        contentAlignment = Alignment.Center
                    ) {
                        Text(
                            text = filter.label,
                            fontSize = 13.sp,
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
                    .padding(horizontal = 12.dp, vertical = 6.dp),
                horizontalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                KanaDrillMode.entries.forEach { m ->
                    val active = m == drillMode
                    Box(
                        modifier = Modifier
                            .weight(1f)
                            .clip(RoundedCornerShape(10.dp))
                            .background(
                                if (active) SaltTheme.colors.highlight
                                else SaltTheme.colors.background
                            )
                            .clickable {
                                drillMode = m
                                answered = false
                                selectedOption = null
                                deckIndex = 0
                                deckSeed += 1
                            }
                            .padding(vertical = 8.dp),
                        contentAlignment = Alignment.Center
                    ) {
                        Text(
                            text = m.label,
                            fontSize = 13.sp,
                            fontWeight = if (active) FontWeight.Bold else FontWeight.Medium,
                            color = if (active) SaltTheme.colors.onHighlight else SaltTheme.colors.text,
                            maxLines = 1,
                            softWrap = false
                        )
                    }
                }
            }

            ItemValue(
                text = "本次正确率 / 已掌握假名",
                sub = if (totalCount == 0) {
                    "尚未答题 · 已掌握 ${progress.masteredKana.size} 个"
                } else {
                    "$correctCount / $totalCount · 已掌握 ${progress.masteredKana.size} 个"
                }
            )
        }

        if (currentItem != null) {
            val correctAnswer = if (drillMode == KanaDrillMode.AUDIO_TO_KANA) currentItem.k else currentItem.r
            val isMastered = currentItem.k in progress.masteredKana

            ItemOuterTitle(text = "${currentItem.groupName} · ${drillMode.label}")
            RoundedColumn(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 16.dp)
            ) {
                Column(modifier = Modifier.padding(16.dp)) {
                    if (drillMode == KanaDrillMode.AUDIO_TO_KANA) {
                        Text(
                            text = if (answered) "${currentItem.k}（${currentItem.r}）" else "请听音并选择对应假名",
                            fontSize = if (answered) 28.sp else 16.sp,
                            fontWeight = FontWeight.Bold,
                            color = SaltTheme.colors.text
                        )
                    } else {
                        Text(
                            text = currentItem.k,
                            fontSize = 40.sp,
                            fontWeight = FontWeight.Bold,
                            color = SaltTheme.colors.text
                        )
                    }
                }

                Item(
                    onClick = { tts.speakKana(currentItem.r, currentItem.k) },
                    text = "播放读音",
                    iconPainter = rememberVectorPainter(Icons.Rounded.VolumeUp)
                )

                options.forEach { opt ->
                    val prefix = when {
                        !answered -> ""
                        opt == correctAnswer -> "[正确] "
                        opt == selectedOption -> "[错误] "
                        else -> ""
                    }
                    Item(
                        onClick = {
                            if (!answered) {
                                answered = true
                                selectedOption = opt
                                totalCount += 1
                                if (opt == correctAnswer) {
                                    correctCount += 1
                                }
                            }
                        },
                        text = prefix + opt,
                        textColor = when {
                            answered && opt == correctAnswer -> Color(0xFF2E7D32)
                            answered && opt == selectedOption -> Color(0xFFD32F2F)
                            else -> SaltTheme.colors.text
                        }
                    )
                }

                ItemSwitcher(
                    state = isMastered,
                    onChange = { progressStore.toggleKanaMastered(currentItem.k) },
                    text = "标记为已掌握"
                )
            }

            if (answered) {
                Spacer(modifier = Modifier.height(12.dp))
                Button(
                    onClick = {
                        answered = false
                        selectedOption = null
                        if (deckIndex + 1 < shuffledDeck.size) {
                            deckIndex += 1
                        } else {
                            deckIndex = 0
                            deckSeed += 1
                        }
                    },
                    text = "下一题",
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(horizontal = 16.dp)
                )
            }
        }

        Spacer(modifier = Modifier.height(24.dp))
    }
}
