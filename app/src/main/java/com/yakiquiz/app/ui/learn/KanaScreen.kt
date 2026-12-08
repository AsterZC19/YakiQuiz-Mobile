package com.yakiquiz.app.ui.learn

import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.combinedClickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.shape.RoundedCornerShape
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
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.moriafly.salt.ui.ItemOuterTitle
import com.moriafly.salt.ui.RoundedColumn
import com.moriafly.salt.ui.SaltTheme
import com.moriafly.salt.ui.Text
import com.moriafly.salt.ui.TitleBar
import com.moriafly.salt.ui.UnstableSaltUiApi
import com.moriafly.salt.ui.dialog.BasicDialog
import com.yakiquiz.app.audio.TtsController
import com.yakiquiz.app.data.CorpusRepository
import com.yakiquiz.app.data.ProgressStore
import com.yakiquiz.app.model.KanaAidData
import com.yakiquiz.app.model.KanaData
import com.yakiquiz.app.ui.components.CompactActionButton
import com.yakiquiz.app.ui.components.DrawingCanvas
import com.yakiquiz.app.ui.components.FilterChipRow
import com.yakiquiz.app.ui.components.SpeakerIconButton

@OptIn(UnstableSaltUiApi::class, ExperimentalFoundationApi::class)
@Composable
fun KanaScreen(
    repository: CorpusRepository,
    progressStore: ProgressStore,
    tts: TtsController,
    onBack: () -> Unit,
    modifier: Modifier = Modifier
) {
    var kanaData by remember { mutableStateOf<KanaData?>(null) }
    var kanaAid by remember { mutableStateOf<KanaAidData?>(null) }
    var strokesMap by remember { mutableStateOf<Map<String, List<String>>>(emptyMap()) }
    var selectedScript by remember { mutableStateOf("hira") }
    var selectedKanaPair by remember { mutableStateOf<Pair<String, String>?>(null) }
    var dialogKanaPair by remember { mutableStateOf<Pair<String, String>?>(null) }

    val progress by progressStore.progress.collectAsState()

    LaunchedEffect(Unit) {
        kanaData = repository.getKana()
        kanaAid = repository.getKanaAid()
        strokesMap = repository.getKanaStrokes()
    }

    val currentScript = remember(kanaData, selectedScript) {
        if (selectedScript == "hira") kanaData?.hira else kanaData?.kata
    }

    Column(
        modifier = modifier
            .fillMaxSize()
            .background(SaltTheme.colors.background)
    ) {
        TitleBar(
            onBack = onBack,
            text = "五十音图",
            showBackBtn = true
        )

        FilterChipRow(
            options = listOf("hira" to "平假名", "kata" to "片假名"),
            selectedKey = selectedScript,
            onSelect = { selectedScript = it }
        )

        selectedKanaPair?.let { (kana, romaji) ->
            RoundedColumn(modifier = Modifier.padding(top = 4.dp)) {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(horizontal = 16.dp, vertical = 10.dp),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Row(
                        modifier = Modifier
                            .weight(1f)
                            .padding(end = 8.dp),
                        horizontalArrangement = Arrangement.spacedBy(10.dp),
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Text(
                            text = kana,
                            color = SaltTheme.colors.highlight,
                            fontSize = 24.sp,
                            fontWeight = FontWeight.Bold
                        )
                        Column {
                            Text(
                                text = romaji,
                                color = SaltTheme.colors.text,
                                fontSize = 14.sp,
                                fontWeight = FontWeight.Medium
                            )
                            Text(
                                text = "点击发音 · 长按或点右侧描红",
                                color = SaltTheme.colors.subText,
                                fontSize = 11.sp
                            )
                        }
                    }
                    CompactActionButton(
                        text = "助记/描红",
                        onClick = { dialogKanaPair = kana to romaji },
                        containerColor = SaltTheme.colors.background
                    )
                }
            }
        }

        LazyColumn(
            modifier = Modifier.fillMaxSize(),
            verticalArrangement = Arrangement.spacedBy(4.dp)
        ) {
            currentScript?.let { script ->
                if (script.hint.isNotBlank()) {
                    item(key = "hint") {
                        Text(
                            text = script.hint,
                            color = SaltTheme.colors.subText,
                            fontSize = 12.sp,
                            modifier = Modifier.padding(horizontal = SaltTheme.dimens.padding, vertical = 6.dp)
                        )
                    }
                }

                script.groups.forEach { group ->
                    item(key = "group_title_${group.id}") {
                        ItemOuterTitle(text = group.name)
                    }
                    item(key = "group_body_${group.id}") {
                        RoundedColumn {
                            Column(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .padding(horizontal = 12.dp, vertical = 10.dp),
                                verticalArrangement = Arrangement.spacedBy(6.dp)
                            ) {
                                if (group.cols.isNotEmpty()) {
                                    Row(
                                        modifier = Modifier.fillMaxWidth(),
                                        horizontalArrangement = Arrangement.spacedBy(6.dp)
                                    ) {
                                        Spacer(modifier = Modifier.width(24.dp))
                                        group.cols.forEach { col ->
                                            Text(
                                                text = col,
                                                color = SaltTheme.colors.subText,
                                                fontSize = 11.sp,
                                                textAlign = TextAlign.Center,
                                                modifier = Modifier.weight(1f)
                                            )
                                        }
                                    }
                                }

                                group.rows.forEach { row ->
                                    Row(
                                        modifier = Modifier.fillMaxWidth(),
                                        horizontalArrangement = Arrangement.spacedBy(6.dp),
                                        verticalAlignment = Alignment.CenterVertically
                                    ) {
                                        Text(
                                            text = row.label,
                                            color = SaltTheme.colors.subText,
                                            fontSize = 11.sp,
                                            modifier = Modifier.width(24.dp)
                                        )
                                        row.cells.forEach { cell ->
                                            val kana = cell?.getOrNull(0).orEmpty()
                                            val romaji = cell?.getOrNull(1).orEmpty()
                                            if (kana.isBlank()) {
                                                Spacer(modifier = Modifier.weight(1f))
                                            } else {
                                                val mastered = kana in progress.masteredKana
                                                val isSelected = selectedKanaPair?.first == kana
                                                Column(
                                                    modifier = Modifier
                                                        .weight(1f)
                                                        .clip(RoundedCornerShape(10.dp))
                                                        .background(
                                                            when {
                                                                isSelected -> SaltTheme.colors.highlight.copy(alpha = 0.16f)
                                                                mastered -> SaltTheme.colors.highlight.copy(alpha = 0.08f)
                                                                else -> SaltTheme.colors.background
                                                            }
                                                        )
                                                        .border(
                                                            width = if (isSelected) 1.dp else 0.5.dp,
                                                            color = if (isSelected) SaltTheme.colors.highlight else SaltTheme.colors.stroke,
                                                            shape = RoundedCornerShape(10.dp)
                                                        )
                                                        .combinedClickable(
                                                            onClick = {
                                                                selectedKanaPair = kana to romaji
                                                                tts.speakKana(romaji, kana)
                                                            },
                                                            onLongClick = {
                                                                selectedKanaPair = kana to romaji
                                                                dialogKanaPair = kana to romaji
                                                            }
                                                        )
                                                        .padding(vertical = 8.dp),
                                                    horizontalAlignment = Alignment.CenterHorizontally
                                                ) {
                                                    Text(
                                                        text = kana,
                                                        color = if (mastered) SaltTheme.colors.highlight else SaltTheme.colors.text,
                                                        fontSize = 18.sp,
                                                        fontWeight = FontWeight.SemiBold
                                                    )
                                                    Text(
                                                        text = romaji,
                                                        color = SaltTheme.colors.subText,
                                                        fontSize = 10.sp
                                                    )
                                                }
                                            }
                                        }
                                    }
                                }
                            }
                        }
                    }
                }
            }

            val pairs = kanaAid?.minimalPairs.orEmpty()
            if (pairs.isNotEmpty()) {
                item(key = "pairs_title") {
                    ItemOuterTitle(text = "易混清浊/长短音对比 (${pairs.size})")
                }
                item(key = "pairs_list") {
                    RoundedColumn {
                        pairs.forEach { pair ->
                            Column(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .padding(horizontal = 16.dp, vertical = 10.dp),
                                verticalArrangement = Arrangement.spacedBy(6.dp)
                            ) {
                                Text(
                                    text = pair.cat,
                                    color = SaltTheme.colors.highlight,
                                    fontSize = 11.sp,
                                    fontWeight = FontWeight.SemiBold
                                )
                                Row(
                                    modifier = Modifier.fillMaxWidth(),
                                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                                ) {
                                    PairSideChip(
                                        ja = pair.a.ja,
                                        hira = pair.a.hira,
                                        zh = pair.a.zh,
                                        onClick = { tts.speak(pair.a.ja, rate = progress.settings.ttsRate) },
                                        modifier = Modifier.weight(1f)
                                    )
                                    PairSideChip(
                                        ja = pair.b.ja,
                                        hira = pair.b.hira,
                                        zh = pair.b.zh,
                                        onClick = { tts.speak(pair.b.ja, rate = progress.settings.ttsRate) },
                                        modifier = Modifier.weight(1f)
                                    )
                                }
                                if (pair.tip.isNotBlank()) {
                                    Text(
                                        text = pair.tip,
                                        color = SaltTheme.colors.subText,
                                        fontSize = 12.sp
                                    )
                                }
                            }
                        }
                    }
                }
            }

            item { Spacer(modifier = Modifier.height(20.dp)) }
        }
    }

    dialogKanaPair?.let { (kana, romaji) ->
        val aid = kanaAid?.aids?.get(kana)
        val strokes = strokesMap[kana].orEmpty()
        val isMastered = kana in progress.masteredKana

        BasicDialog(onDismissRequest = { dialogKanaPair = null }) {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(18.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp)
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
                            text = kana,
                            color = SaltTheme.colors.text,
                            fontSize = 36.sp,
                            fontWeight = FontWeight.Bold
                        )
                        Column {
                            Text(
                                text = "罗马音：$romaji",
                                color = SaltTheme.colors.highlight,
                                fontSize = 14.sp,
                                fontWeight = FontWeight.Medium
                            )
                            if (aid != null && aid.origin.isNotBlank()) {
                                Text(
                                    text = "字源：${aid.origin}",
                                    color = SaltTheme.colors.subText,
                                    fontSize = 12.sp
                                )
                            }
                        }
                    }
                    SpeakerIconButton(onClick = { tts.speakKana(romaji, kana) })
                }

                if (aid != null) {
                    if (aid.mnemonic.isNotBlank()) {
                        Text(
                            text = "记忆法：${aid.mnemonic}",
                            color = SaltTheme.colors.text,
                            fontSize = 13.sp
                        )
                    }
                    if (aid.tip.isNotBlank()) {
                        Text(
                            text = "发音要点：${aid.tip}",
                            color = SaltTheme.colors.subText,
                            fontSize = 12.sp
                        )
                    }
                    if (aid.confusables.isNotEmpty()) {
                        Text(
                            text = "易混假名：${aid.confusables.joinToString(" / ")}",
                            color = SaltTheme.colors.subText,
                            fontSize = 12.sp
                        )
                    }
                }

                DrawingCanvas(
                    guideChar = kana,
                    strokePaths = strokes,
                    showGrid = true
                )

                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    CompactActionButton(
                        text = if (isMastered) "已掌握 ✓" else "标记已掌握",
                        onClick = { progressStore.toggleKanaMastered(kana) },
                        primary = !isMastered,
                        containerColor = if (isMastered) SaltTheme.colors.background else SaltTheme.colors.highlight,
                        contentColor = if (isMastered) SaltTheme.colors.text else SaltTheme.colors.onHighlight,
                        modifier = Modifier.weight(1f)
                    )
                    CompactActionButton(
                        text = "关闭",
                        onClick = { dialogKanaPair = null },
                        containerColor = SaltTheme.colors.background,
                        modifier = Modifier.weight(1f)
                    )
                }
            }
        }
    }
}

@Composable
private fun PairSideChip(
    ja: String,
    hira: String,
    zh: String,
    onClick: () -> Unit,
    modifier: Modifier = Modifier
) {
    Column(
        modifier = modifier
            .clip(RoundedCornerShape(10.dp))
            .background(SaltTheme.colors.background)
            .clickable(onClick = onClick)
            .padding(horizontal = 10.dp, vertical = 8.dp),
        verticalArrangement = Arrangement.spacedBy(2.dp)
    ) {
        Text(
            text = ja,
            color = SaltTheme.colors.text,
            fontSize = 14.sp,
            fontWeight = FontWeight.Medium
        )
        Text(
            text = "$hira · $zh",
            color = SaltTheme.colors.subText,
            fontSize = 11.sp
        )
    }
}
