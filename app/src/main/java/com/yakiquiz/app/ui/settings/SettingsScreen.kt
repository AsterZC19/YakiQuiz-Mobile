package com.yakiquiz.app.ui.settings

import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.AutoStories
import androidx.compose.material.icons.rounded.BugReport
import androidx.compose.material.icons.rounded.ColorLens
import androidx.compose.material.icons.rounded.DeleteForever
import androidx.compose.material.icons.rounded.FormatSize
import androidx.compose.material.icons.rounded.Restore
import androidx.compose.material.icons.rounded.Upload
import androidx.compose.material.icons.rounded.VolumeUp
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.rememberVectorPainter
import androidx.compose.ui.platform.LocalClipboardManager
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.AnnotatedString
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
import com.moriafly.salt.ui.dialog.YesNoDialog
import com.yakiquiz.app.audio.TtsController
import com.yakiquiz.app.data.ProgressStore
import com.yakiquiz.app.model.FontScale
import com.yakiquiz.app.model.ThemeMode

private val TARGET_LEVELS = listOf("S0", "N5", "N4", "N3", "N2", "N1")
private val SESSION_SIZE_OPTIONS = listOf(10, 20, 30, 50)
private val DAILY_GOAL_OPTIONS = listOf(10, 20, 30, 50, 100)

@OptIn(UnstableSaltUiApi::class)
@Composable
fun SettingsScreen(
    progressStore: ProgressStore,
    tts: TtsController
) {
    val progress by progressStore.progress.collectAsState()
    val ttsStatus by tts.status.collectAsState()
    val clipboard = LocalClipboardManager.current
    val context = LocalContext.current
    val appVersion = remember(context) {
        runCatching {
            context.packageManager.getPackageInfo(context.packageName, 0).versionName
        }.getOrNull() ?: "4.0.4"
    }

    var showTargetLevelDialog by remember { mutableStateOf(false) }
    var showSessionSizeDialog by remember { mutableStateOf(false) }
    var showDailyGoalDialog by remember { mutableStateOf(false) }
    var showThemeDialog by remember { mutableStateOf(false) }
    var showFontDialog by remember { mutableStateOf(false) }
    var showVoiceStyleDialog by remember { mutableStateOf(false) }
    var showExportDialog by remember { mutableStateOf(false) }
    var exportedJson by remember { mutableStateOf("") }
    var showImportDialog by remember { mutableStateOf(false) }
    var importText by remember { mutableStateOf("") }
    var importStatus by remember { mutableStateOf<String?>(null) }
    var safStatus by remember { mutableStateOf<Pair<Boolean, String>?>(null) }
    var showResetDialog by remember { mutableStateOf(false) }
    var showDiagDialog by remember { mutableStateOf(false) }
    var diagReport by remember { mutableStateOf("") }

    val exportDocumentLauncher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.CreateDocument("application/json")
    ) { uri ->
        if (uri == null) return@rememberLauncherForActivityResult
        runCatching {
            val payload = progressStore.exportJson().toByteArray(Charsets.UTF_8)
            context.contentResolver.openOutputStream(uri)?.use { out ->
                out.write(payload)
                out.flush()
            } ?: error("无法打开目标文件写入")
        }.onSuccess {
            safStatus = false to "已成功导出学习数据到文件"
        }.onFailure { err ->
            safStatus = true to "文件导出失败：${err.message ?: "未知错误"}"
        }
    }

    val importDocumentLauncher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.OpenDocument()
    ) { uri ->
        if (uri == null) return@rememberLauncherForActivityResult
        runCatching {
            val text = context.contentResolver.openInputStream(uri)
                ?.bufferedReader(Charsets.UTF_8)
                ?.use { it.readText() }
                ?: error("无法读取所选文件")
            progressStore.importJson(text).getOrThrow()
        }.onSuccess {
            safStatus = false to "已成功从文件恢复学习数据"
        }.onFailure { err ->
            safStatus = true to "文件导入失败：${err.message ?: "JSON 格式错误"}"
        }
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(SaltTheme.colors.background)
            .verticalScroll(rememberScrollState())
    ) {
        TitleBar(
            onBack = {},
            text = "设置",
            showBackBtn = false
        )

        ItemOuterTitle(text = "学习")
        RoundedColumn(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 16.dp)
        ) {
            Item(
                onClick = { showTargetLevelDialog = true },
                text = "当前学习阶段",
                sub = stageLabel(progress.settings.targetLevel),
                iconPainter = rememberVectorPainter(Icons.Rounded.AutoStories)
            )
            ItemSwitcher(
                state = progress.settings.shuffleVocab,
                onChange = { progressStore.setShuffleVocab(it) },
                text = "单词乱序复习",
                sub = "开启后随机打乱待复习与新词顺序"
            )
            ItemSwitcher(
                state = progress.settings.autoAdvanceOnCorrect,
                onChange = { progressStore.setAutoAdvanceOnCorrect(it) },
                text = "答对自动切下一题",
                sub = "选对后自动记为良好并进入下一词"
            )
            Item(
                onClick = { showSessionSizeDialog = true },
                text = "每轮词数",
                sub = "${progress.settings.sessionSize} 词 / 轮"
            )
            Item(
                onClick = { showDailyGoalDialog = true },
                text = "每日目标",
                sub = "${progress.settings.dailyGoal} 词 / 天"
            )
        }

        ItemOuterTitle(text = "外观")
        RoundedColumn(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 16.dp)
        ) {
            Item(
                onClick = { showThemeDialog = true },
                text = "主题模式",
                sub = themeLabel(progress.settings.themeMode),
                iconPainter = rememberVectorPainter(Icons.Rounded.ColorLens)
            )
            Item(
                onClick = { showFontDialog = true },
                text = "字体大小",
                sub = fontScaleLabel(progress.settings.fontScale),
                iconPainter = rememberVectorPainter(Icons.Rounded.FormatSize)
            )
        }

        ItemOuterTitle(text = "离线语音")
        RoundedColumn(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 16.dp)
        ) {
            ItemValue(
                text = "VOICEVOX 引擎状态",
                sub = if (ttsStatus.isReady) {
                    "就绪 (${ttsStatus.state})"
                } else {
                    "${ttsStatus.state}${ttsStatus.lastError?.let { " · $it" } ?: ""}"
                }
            )
            Item(
                onClick = { tts.warmUp() },
                text = "初始化 / 预热语音引擎",
                sub = "加载离线日文语音模型"
            )
            Item(
                onClick = { showVoiceStyleDialog = true },
                text = "朗读音色",
                sub = TtsController.voiceLabel(progress.settings.voiceStyleId)
            )
            Item(
                onClick = {
                    tts.speak(
                        "こんにちは、日本語の勉強を頑張りましょう。",
                        rate = progress.settings.ttsRate
                    )
                },
                text = "试听测试",
                sub = "播放日语示例语音 (${progress.settings.ttsRate}x)",
                iconPainter = rememberVectorPainter(Icons.Rounded.VolumeUp)
            )
            ItemSwitcher(
                state = progress.settings.ttsRate < 0.9f,
                onChange = { slow ->
                    progressStore.updateSettings {
                        it.copy(ttsRate = if (slow) 0.75f else 1.0f)
                    }
                },
                text = "默认慢速朗读",
                sub = "开启后默认使用 0.75x 语速"
            )
            ItemSwitcher(
                state = !progress.settings.autoPlayAudio,
                onChange = { blind ->
                    progressStore.updateSettings {
                        it.copy(autoPlayAudio = !blind)
                    }
                },
                text = "默认盲听模式",
                sub = "单词练习默认使用听音盲听模式"
            )
        }

        ItemOuterTitle(text = "数据与备份")
        if (safStatus != null) {
            val (isError, message) = safStatus!!
            RoundedColumn(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 16.dp, vertical = 4.dp)
            ) {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clickable { safStatus = null }
                        .padding(horizontal = 16.dp, vertical = 12.dp),
                    horizontalArrangement = Arrangement.SpaceBetween
                ) {
                    Text(
                        text = message,
                        fontSize = 13.sp,
                        fontWeight = FontWeight.Medium,
                        color = if (isError) Color(0xFFD32F2F) else Color(0xFF2E7D32),
                        modifier = Modifier.weight(1f)
                    )
                    Text(
                        text = "关闭",
                        fontSize = 12.sp,
                        color = SaltTheme.colors.subText
                    )
                }
            }
        }
        RoundedColumn(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 16.dp)
        ) {
            Item(
                onClick = {
                    safStatus = null
                    exportDocumentLauncher.launch("yakiquiz-backup.json")
                },
                text = "导出学习数据到文件",
                sub = "通过系统文件选择器保存 .json 备份",
                iconPainter = rememberVectorPainter(Icons.Rounded.Upload)
            )
            Item(
                onClick = {
                    safStatus = null
                    importDocumentLauncher.launch(arrayOf("application/json", "text/plain", "*/*"))
                },
                text = "从文件导入恢复",
                sub = "选择本地 .json 备份文件恢复进度",
                iconPainter = rememberVectorPainter(Icons.Rounded.Restore)
            )
            Item(
                onClick = {
                    val json = progressStore.exportJson()
                    clipboard.setText(AnnotatedString(json))
                    exportedJson = json
                    showExportDialog = true
                },
                text = "导出到剪贴板",
                sub = "复制备份 JSON 到剪贴板并预览"
            )
            Item(
                onClick = {
                    importText = ""
                    importStatus = null
                    showImportDialog = true
                },
                text = "从剪贴板 / 文本恢复",
                sub = "粘贴 JSON 文本恢复学习记录"
            )
            Item(
                onClick = { showResetDialog = true },
                text = "重置全部进度",
                textColor = Color(0xFFD32F2F),
                sub = "清空单词、语法、五十音与刷题进度（保留设置）",
                iconPainter = rememberVectorPainter(Icons.Rounded.DeleteForever),
                iconColor = Color(0xFFD32F2F)
            )
        }

        ItemOuterTitle(text = "诊断与关于")
        RoundedColumn(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 16.dp)
        ) {
            Item(
                onClick = {
                    diagReport = tts.buildDiagnosticsReport()
                    showDiagDialog = true
                },
                text = "诊断报告",
                sub = "查看或复制 TTS 与运行日志",
                iconPainter = rememberVectorPainter(Icons.Rounded.BugReport)
            )
            ItemValue(
                text = "版本",
                sub = appVersion
            )
        }

        Spacer(modifier = Modifier.height(24.dp))
    }

    if (showTargetLevelDialog) {
        BasicDialog(onDismissRequest = { showTargetLevelDialog = false }) {
            Column(modifier = Modifier.padding(16.dp)) {
                Text(
                    text = "选择当前学习阶段",
                    fontSize = 18.sp,
                    fontWeight = FontWeight.Bold,
                    color = SaltTheme.colors.text
                )
                Spacer(modifier = Modifier.height(8.dp))
                TARGET_LEVELS.forEach { lv ->
                    Item(
                        onClick = {
                            progressStore.setTargetLevel(lv)
                            showTargetLevelDialog = false
                        },
                        text = stageLabel(lv),
                        tag = if (progress.settings.targetLevel.equals(lv, ignoreCase = true)) "当前" else null
                    )
                }
            }
        }
    }

    if (showSessionSizeDialog) {
        BasicDialog(onDismissRequest = { showSessionSizeDialog = false }) {
            Column(modifier = Modifier.padding(16.dp)) {
                Text(
                    text = "选择每轮词数",
                    fontSize = 18.sp,
                    fontWeight = FontWeight.Bold,
                    color = SaltTheme.colors.text
                )
                Spacer(modifier = Modifier.height(8.dp))
                SESSION_SIZE_OPTIONS.forEach { size ->
                    Item(
                        onClick = {
                            progressStore.setSessionSize(size)
                            showSessionSizeDialog = false
                        },
                        text = "$size 词 / 轮",
                        tag = if (progress.settings.sessionSize == size) "当前" else null
                    )
                }
            }
        }
    }

    if (showDailyGoalDialog) {
        BasicDialog(onDismissRequest = { showDailyGoalDialog = false }) {
            Column(modifier = Modifier.padding(16.dp)) {
                Text(
                    text = "选择每日目标",
                    fontSize = 18.sp,
                    fontWeight = FontWeight.Bold,
                    color = SaltTheme.colors.text
                )
                Spacer(modifier = Modifier.height(8.dp))
                DAILY_GOAL_OPTIONS.forEach { goal ->
                    Item(
                        onClick = {
                            progressStore.setDailyGoal(goal)
                            showDailyGoalDialog = false
                        },
                        text = "$goal 词 / 天",
                        tag = if (progress.settings.dailyGoal == goal) "当前" else null
                    )
                }
            }
        }
    }

    if (showThemeDialog) {
        BasicDialog(onDismissRequest = { showThemeDialog = false }) {
            Column(modifier = Modifier.padding(16.dp)) {
                Text(
                    text = "选择主题模式",
                    fontSize = 18.sp,
                    fontWeight = FontWeight.Bold,
                    color = SaltTheme.colors.text
                )
                Spacer(modifier = Modifier.height(8.dp))
                ThemeMode.entries.forEach { mode ->
                    Item(
                        onClick = {
                            progressStore.updateSettings { it.copy(themeMode = mode) }
                            showThemeDialog = false
                        },
                        text = themeLabel(mode),
                        tag = if (progress.settings.themeMode == mode) "当前" else null
                    )
                }
            }
        }
    }

    if (showFontDialog) {
        BasicDialog(onDismissRequest = { showFontDialog = false }) {
            Column(modifier = Modifier.padding(16.dp)) {
                Text(
                    text = "选择字体大小",
                    fontSize = 18.sp,
                    fontWeight = FontWeight.Bold,
                    color = SaltTheme.colors.text
                )
                Spacer(modifier = Modifier.height(8.dp))
                FontScale.entries.forEach { scale ->
                    Item(
                        onClick = {
                            progressStore.updateSettings { it.copy(fontScale = scale) }
                            showFontDialog = false
                        },
                        text = fontScaleLabel(scale),
                        tag = if (progress.settings.fontScale == scale) "当前" else null
                    )
                }
            }
        }
    }

    if (showVoiceStyleDialog) {
        BasicDialog(onDismissRequest = { showVoiceStyleDialog = false }) {
            Column(modifier = Modifier.padding(16.dp)) {
                Text(
                    text = "选择朗读音色",
                    fontSize = 18.sp,
                    fontWeight = FontWeight.Bold,
                    color = SaltTheme.colors.text
                )
                Spacer(modifier = Modifier.height(8.dp))
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .heightIn(max = 360.dp)
                        .verticalScroll(rememberScrollState())
                ) {
                    TtsController.availableVoices.forEach { opt ->
                        Item(
                            onClick = {
                                progressStore.setVoiceStyleId(opt.styleId)
                                tts.setStyleId(opt.styleId)
                                showVoiceStyleDialog = false
                                tts.speak(
                                    "こんにちは、よろしくね",
                                    rate = progress.settings.ttsRate
                                )
                            },
                            text = opt.label,
                            tag = if (progress.settings.voiceStyleId == opt.styleId) "当前" else null
                        )
                    }
                }
            }
        }
    }

    if (showExportDialog) {
        BasicDialog(onDismissRequest = { showExportDialog = false }) {
            Column(modifier = Modifier.padding(16.dp)) {
                Text(
                    text = "学习数据已复制到剪贴板",
                    fontSize = 17.sp,
                    fontWeight = FontWeight.Bold,
                    color = SaltTheme.colors.text
                )
                Spacer(modifier = Modifier.height(8.dp))
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .heightIn(max = 240.dp)
                        .verticalScroll(rememberScrollState())
                        .background(SaltTheme.colors.background)
                        .padding(10.dp)
                ) {
                    Text(
                        text = exportedJson,
                        fontSize = 12.sp,
                        color = SaltTheme.colors.subText
                    )
                }
                Spacer(modifier = Modifier.height(12.dp))
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    TextButton(
                        onClick = { clipboard.setText(AnnotatedString(exportedJson)) },
                        text = "再次复制",
                        textColor = SaltTheme.colors.text,
                        backgroundColor = SaltTheme.colors.background,
                        modifier = Modifier.weight(1f)
                    )
                    Button(
                        onClick = { showExportDialog = false },
                        text = "关闭",
                        modifier = Modifier.weight(1f)
                    )
                }
            }
        }
    }

    if (showImportDialog) {
        BasicDialog(onDismissRequest = { showImportDialog = false }) {
            Column(modifier = Modifier.padding(16.dp)) {
                Text(
                    text = "导入恢复 JSON",
                    fontSize = 17.sp,
                    fontWeight = FontWeight.Bold,
                    color = SaltTheme.colors.text
                )
                Spacer(modifier = Modifier.height(8.dp))
                ItemEdit(
                    text = importText,
                    onChange = {
                        importText = it
                        importStatus = null
                    },
                    hint = "粘贴导出的 JSON 内容"
                )
                if (importStatus != null) {
                    Spacer(modifier = Modifier.height(6.dp))
                    Text(
                        text = importStatus.orEmpty(),
                        fontSize = 13.sp,
                        color = Color(0xFFD32F2F)
                    )
                }
                Spacer(modifier = Modifier.height(12.dp))
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    TextButton(
                        onClick = { showImportDialog = false },
                        text = "取消",
                        textColor = SaltTheme.colors.text,
                        backgroundColor = SaltTheme.colors.background,
                        modifier = Modifier.weight(1f)
                    )
                    Button(
                        onClick = {
                            progressStore.importJson(importText)
                                .onSuccess { showImportDialog = false }
                                .onFailure { err ->
                                    importStatus = "导入失败：${err.message ?: "JSON 格式错误"}"
                                }
                        },
                        text = "确认恢复",
                        enabled = importText.isNotBlank(),
                        modifier = Modifier.weight(1f)
                    )
                }
            }
        }
    }

    if (showResetDialog) {
        YesNoDialog(
            onDismissRequest = { showResetDialog = false },
            onConfirm = {
                progressStore.resetProgress()
                showResetDialog = false
            },
            title = "重置全部进度",
            content = "此操作将清空所有已学单词、FSRS 调度记录、语法进度与错题记录，且无法撤销。是否继续？"
        )
    }

    if (showDiagDialog) {
        BasicDialog(onDismissRequest = { showDiagDialog = false }) {
            Column(modifier = Modifier.padding(16.dp)) {
                Text(
                    text = "诊断报告",
                    fontSize = 17.sp,
                    fontWeight = FontWeight.Bold,
                    color = SaltTheme.colors.text
                )
                Spacer(modifier = Modifier.height(8.dp))
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .heightIn(max = 260.dp)
                        .verticalScroll(rememberScrollState())
                        .background(SaltTheme.colors.background)
                        .padding(10.dp)
                ) {
                    Text(
                        text = diagReport,
                        fontSize = 12.sp,
                        color = SaltTheme.colors.subText
                    )
                }
                Spacer(modifier = Modifier.height(12.dp))
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    TextButton(
                        onClick = { clipboard.setText(AnnotatedString(diagReport)) },
                        text = "复制报告",
                        textColor = SaltTheme.colors.text,
                        backgroundColor = SaltTheme.colors.background,
                        modifier = Modifier.weight(1f)
                    )
                    Button(
                        onClick = { showDiagDialog = false },
                        text = "关闭",
                        modifier = Modifier.weight(1f)
                    )
                }
            }
        }
    }
}

private fun stageLabel(level: String): String = when (level.trim().uppercase()) {
    "S0" -> "S0 · 五十音入门"
    "N5" -> "N5 · 初级基础"
    "N4" -> "N4 · 初级进阶"
    "N3" -> "N3 · 中级过渡"
    "N2" -> "N2 · 中高级"
    "N1" -> "N1 · 高级精通"
    else -> level
}

private fun themeLabel(mode: ThemeMode): String = when (mode) {
    ThemeMode.SYSTEM -> "跟随系统"
    ThemeMode.LIGHT -> "浅色模式"
    ThemeMode.DARK -> "深色模式"
}

private fun fontScaleLabel(scale: FontScale): String = when (scale) {
    FontScale.SMALL -> "紧凑 (0.9x)"
    FontScale.NORMAL -> "标准 (1.0x)"
    FontScale.LARGE -> "偏大 (1.15x)"
}
