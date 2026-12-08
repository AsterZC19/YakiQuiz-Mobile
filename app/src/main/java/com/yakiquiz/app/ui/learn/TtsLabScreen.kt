package com.yakiquiz.app.ui.learn

import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.ExpandLess
import androidx.compose.material.icons.rounded.ExpandMore
import androidx.compose.material.icons.rounded.Star
import androidx.compose.material.icons.rounded.VolumeUp
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.ColorFilter
import androidx.compose.ui.graphics.vector.rememberVectorPainter
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.moriafly.salt.ui.Item
import com.moriafly.salt.ui.ItemEdit
import com.moriafly.salt.ui.ItemOuterTitle
import com.moriafly.salt.ui.ItemValue
import com.moriafly.salt.ui.RoundedColumn
import com.moriafly.salt.ui.SaltTheme
import com.moriafly.salt.ui.Text
import com.moriafly.salt.ui.TitleBar
import com.moriafly.salt.ui.UnstableSaltUiApi
import com.yakiquiz.app.audio.TtsController
import com.yakiquiz.app.data.ProgressStore
import com.yakiquiz.app.ui.components.CompactActionButton
import com.yakiquiz.app.ui.components.FilterChipRow

private val SAMPLE_SENTENCES = listOf(
    "おはようございます。今日もよろしくお願いします。" to "早上好，今天也请多关照。",
    "すみません、東京駅はどちらですか。" to "请问，东京站在哪边？",
    "日本語の勉強はとても楽しいです。" to "学习日语非常有趣。",
    "この料理は辛すぎず、ちょうどいい味です。" to "这道菜不太辣，味道刚刚好。",
    "明日までにレポートを提出しなければなりません。" to "明天之前必须提交报告。"
)

@OptIn(UnstableSaltUiApi::class)
@Composable
fun TtsLabScreen(
    progressStore: ProgressStore,
    tts: TtsController,
    onBack: () -> Unit,
    modifier: Modifier = Modifier
) {
    val progress by progressStore.progress.collectAsState()
    val ttsStatus by tts.status.collectAsState()
    var inputText by remember { mutableStateOf(SAMPLE_SENTENCES.first().first) }
    var speed by remember(progress.settings.ttsRate) {
        mutableFloatStateOf(progress.settings.ttsRate)
    }
    var favoritesExpanded by remember { mutableStateOf(true) }
    var historyExpanded by remember { mutableStateOf(true) }

    val trimmedInput = inputText.trim()
    val isFavorite = trimmedInput.isNotEmpty() && trimmedInput in progress.labFavorites

    fun speakAndRecord(text: String, loop: Boolean = false) {
        val clean = text.trim()
        if (clean.isEmpty()) return
        progressStore.addLabHistory(clean)
        if (loop) {
            tts.speakLoop(clean, rate = speed, times = 3)
        } else {
            tts.speak(clean, rate = speed)
        }
    }

    Column(
        modifier = modifier
            .fillMaxSize()
            .background(SaltTheme.colors.background)
    ) {
        TitleBar(
            onBack = onBack,
            text = "朗读实验室",
            showBackBtn = true
        )

        LazyColumn(
            modifier = Modifier.fillMaxSize(),
            verticalArrangement = Arrangement.spacedBy(4.dp)
        ) {
            item {
                Spacer(modifier = Modifier.height(4.dp))
                RoundedColumn {
                    ItemValue(
                        text = "引擎状态",
                        sub = buildString {
                            append(ttsStatus.state)
                            if (ttsStatus.isSpeaking) append(" · 正在朗读")
                            ttsStatus.lastError?.let { append(" ($it)") }
                        }
                    )
                    ItemEdit(
                        text = inputText,
                        onChange = { inputText = it },
                        hint = "输入日文句子或单词..."
                    )
                }
            }

            item {
                ItemOuterTitle(text = "语速控制")
                FilterChipRow(
                    options = listOf("1.0" to "1.0× 常速", "0.72" to "0.72× 慢速"),
                    selectedKey = if (speed <= 0.8f) "0.72" else "1.0",
                    onSelect = { key -> speed = if (key == "0.72") 0.72f else 1.0f }
                )

                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(horizontal = SaltTheme.dimens.padding, vertical = 8.dp),
                    verticalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(8.dp)
                    ) {
                        CompactActionButton(
                            text = "朗读一次",
                            onClick = { speakAndRecord(inputText, loop = false) },
                            primary = true,
                            enabled = trimmedInput.isNotEmpty(),
                            modifier = Modifier.weight(1f)
                        )
                        CompactActionButton(
                            text = "3× 跟读",
                            onClick = { speakAndRecord(inputText, loop = true) },
                            enabled = trimmedInput.isNotEmpty(),
                            modifier = Modifier.weight(1f)
                        )
                    }
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(8.dp)
                    ) {
                        CompactActionButton(
                            text = if (isFavorite) "已收藏" else "收藏",
                            onClick = {
                                if (trimmedInput.isNotEmpty()) {
                                    progressStore.toggleLabFavorite(trimmedInput)
                                }
                            },
                            primary = isFavorite,
                            enabled = trimmedInput.isNotEmpty(),
                            modifier = Modifier.weight(1f)
                        )
                        CompactActionButton(
                            text = "停止",
                            onClick = { tts.stop() },
                            enabled = ttsStatus.isSpeaking,
                            modifier = Modifier.weight(1f)
                        )
                    }
                }
            }

            item {
                CollapsibleSectionHeader(
                    title = "收藏句子 (${progress.labFavorites.size})",
                    expanded = favoritesExpanded,
                    onToggle = { favoritesExpanded = !favoritesExpanded }
                )
                if (favoritesExpanded) {
                    if (progress.labFavorites.isEmpty()) {
                        Text(
                            text = "暂无收藏句子，点击上方「收藏」即可保存。",
                            color = SaltTheme.colors.subText,
                            fontSize = 12.sp,
                            modifier = Modifier.padding(
                                horizontal = SaltTheme.dimens.padding,
                                vertical = 6.dp
                            )
                        )
                    } else {
                        RoundedColumn {
                            progress.labFavorites.forEach { fav ->
                                Row(
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .clickable {
                                            inputText = fav
                                            speakAndRecord(fav)
                                        }
                                        .padding(horizontal = 16.dp, vertical = 12.dp),
                                    horizontalArrangement = Arrangement.SpaceBetween,
                                    verticalAlignment = Alignment.CenterVertically
                                ) {
                                    Text(
                                        text = fav,
                                        color = SaltTheme.colors.text,
                                        fontSize = 14.sp,
                                        maxLines = 2,
                                        overflow = TextOverflow.Ellipsis,
                                        modifier = Modifier
                                            .weight(1f)
                                            .padding(end = 12.dp)
                                    )
                                    Image(
                                        painter = rememberVectorPainter(Icons.Rounded.Star),
                                        contentDescription = "取消收藏",
                                        colorFilter = ColorFilter.tint(SaltTheme.colors.highlight),
                                        modifier = Modifier
                                            .size(20.dp)
                                            .clickable { progressStore.toggleLabFavorite(fav) }
                                    )
                                }
                            }
                        }
                    }
                }
            }

            item {
                CollapsibleSectionHeader(
                    title = "最近朗读 (${progress.labHistory.size})",
                    expanded = historyExpanded,
                    onToggle = { historyExpanded = !historyExpanded },
                    trailingActionText = if (progress.labHistory.isNotEmpty()) "清空" else null,
                    onTrailingAction = { progressStore.clearLabHistory() }
                )
                if (historyExpanded) {
                    if (progress.labHistory.isEmpty()) {
                        Text(
                            text = "暂无朗读记录。",
                            color = SaltTheme.colors.subText,
                            fontSize = 12.sp,
                            modifier = Modifier.padding(
                                horizontal = SaltTheme.dimens.padding,
                                vertical = 6.dp
                            )
                        )
                    } else {
                        RoundedColumn {
                            progress.labHistory.forEach { item ->
                                Item(
                                    onClick = {
                                        inputText = item
                                        speakAndRecord(item)
                                    },
                                    text = item,
                                    iconPainter = rememberVectorPainter(Icons.Rounded.VolumeUp)
                                )
                            }
                        }
                    }
                }
            }

            item {
                ItemOuterTitle(text = "示范例句（点击即读）")
                RoundedColumn {
                    SAMPLE_SENTENCES.forEach { (ja, zh) ->
                        Item(
                            onClick = {
                                inputText = ja
                                speakAndRecord(ja)
                            },
                            text = ja,
                            sub = zh,
                            iconPainter = rememberVectorPainter(Icons.Rounded.VolumeUp)
                        )
                    }
                }
                Text(
                    text = "提示：若离线 VOICEVOX 模型尚未预热完成，将自动回退到系统日语 TTS。",
                    color = SaltTheme.colors.subText,
                    fontSize = 12.sp,
                    modifier = Modifier.padding(horizontal = SaltTheme.dimens.padding, vertical = 10.dp)
                )
            }
        }
    }
}

@Composable
private fun CollapsibleSectionHeader(
    title: String,
    expanded: Boolean,
    onToggle: () -> Unit,
    trailingActionText: String? = null,
    onTrailingAction: (() -> Unit)? = null
) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .clickable(onClick = onToggle)
            .padding(horizontal = SaltTheme.dimens.padding, vertical = 8.dp),
        horizontalArrangement = Arrangement.SpaceBetween,
        verticalAlignment = Alignment.CenterVertically
    ) {
        Text(
            text = title,
            color = SaltTheme.colors.highlight,
            fontSize = 13.sp,
            fontWeight = FontWeight.SemiBold,
            modifier = Modifier.weight(1f)
        )
        Row(
            horizontalArrangement = Arrangement.spacedBy(12.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            if (trailingActionText != null && onTrailingAction != null) {
                Text(
                    text = trailingActionText,
                    color = SaltTheme.colors.subText,
                    fontSize = 12.sp,
                    modifier = Modifier.clickable(onClick = onTrailingAction)
                )
            }
            Image(
                painter = rememberVectorPainter(
                    if (expanded) Icons.Rounded.ExpandLess else Icons.Rounded.ExpandMore
                ),
                contentDescription = if (expanded) "收起" else "展开",
                colorFilter = ColorFilter.tint(SaltTheme.colors.subText),
                modifier = Modifier.size(18.dp)
            )
        }
    }
}
