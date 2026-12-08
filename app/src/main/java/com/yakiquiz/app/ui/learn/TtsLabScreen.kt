package com.yakiquiz.app.ui.learn

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.VolumeUp
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.vector.rememberVectorPainter
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.moriafly.salt.ui.Button
import com.moriafly.salt.ui.Item
import com.moriafly.salt.ui.ItemEdit
import com.moriafly.salt.ui.ItemOuterTitle
import com.moriafly.salt.ui.ItemValue
import com.moriafly.salt.ui.RoundedColumn
import com.moriafly.salt.ui.SaltTheme
import com.moriafly.salt.ui.Text
import com.moriafly.salt.ui.TextButton
import com.moriafly.salt.ui.TitleBar
import com.moriafly.salt.ui.UnstableSaltUiApi
import com.yakiquiz.app.audio.TtsController
import com.yakiquiz.app.data.ProgressStore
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

                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(horizontal = SaltTheme.dimens.padding, vertical = 8.dp),
                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    Button(
                        onClick = { tts.speak(inputText, rate = speed) },
                        text = "朗读一次",
                        enabled = inputText.isNotBlank(),
                        modifier = Modifier.weight(1f)
                    )
                    TextButton(
                        onClick = { tts.speakLoop(inputText, rate = speed, times = 3) },
                        text = "3× 跟读",
                        textColor = SaltTheme.colors.text,
                        backgroundColor = SaltTheme.colors.subBackground,
                        enabled = inputText.isNotBlank(),
                        modifier = Modifier.weight(1f)
                    )
                    TextButton(
                        onClick = { tts.stop() },
                        text = "停止",
                        textColor = SaltTheme.colors.text,
                        backgroundColor = SaltTheme.colors.subBackground,
                        enabled = ttsStatus.isSpeaking,
                        modifier = Modifier.weight(0.8f)
                    )
                }
            }

            item {
                ItemOuterTitle(text = "示范例句（点击即读）")
                RoundedColumn {
                    SAMPLE_SENTENCES.forEach { (ja, zh) ->
                        Item(
                            onClick = {
                                inputText = ja
                                tts.speak(ja, rate = speed)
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
