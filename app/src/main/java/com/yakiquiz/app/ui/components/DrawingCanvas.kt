package com.yakiquiz.app.ui.components

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.gestures.detectDragGestures
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.PathEffect
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.scale
import androidx.compose.ui.graphics.vector.PathParser
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.moriafly.salt.ui.SaltTheme
import com.moriafly.salt.ui.Text
import com.moriafly.salt.ui.TextButton

@Composable
fun DrawingCanvas(
    guideChar: String? = null,
    strokePaths: List<String> = emptyList(),
    showGrid: Boolean = true,
    modifier: Modifier = Modifier
) {
    val completedStrokes = remember(guideChar, strokePaths) { mutableStateListOf<List<Offset>>() }
    var activeStroke by remember(guideChar, strokePaths) { mutableStateOf<List<Offset>>(emptyList()) }
    var showGuide by remember(guideChar, strokePaths) { mutableStateOf(true) }

    val parsedGuidePaths = remember(strokePaths) {
        strokePaths.mapNotNull { d ->
            runCatching { PathParser().parsePathString(d).toPath() }.getOrNull()
        }
    }

    val highlightColor = SaltTheme.colors.highlight
    val textColor = SaltTheme.colors.text
    val gridColor = SaltTheme.colors.stroke
    val guideStrokeColor = SaltTheme.colors.subText.copy(alpha = 0.28f)

    Column(
        modifier = modifier,
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(10.dp)
    ) {
        Box(
            modifier = Modifier
                .fillMaxWidth()
                .aspectRatio(1f)
                .clip(RoundedCornerShape(16.dp))
                .background(SaltTheme.colors.background)
                .border(1.dp, SaltTheme.colors.stroke, RoundedCornerShape(16.dp)),
            contentAlignment = Alignment.Center
        ) {
            if (showGuide && parsedGuidePaths.isEmpty() && !guideChar.isNullOrBlank()) {
                Text(
                    text = guideChar,
                    color = SaltTheme.colors.subText.copy(alpha = 0.18f),
                    fontSize = 132.sp,
                    fontWeight = FontWeight.Normal
                )
            }

            Canvas(
                modifier = Modifier
                    .fillMaxSize()
                    .pointerInput(guideChar, strokePaths) {
                        detectDragGestures(
                            onDragStart = { offset ->
                                activeStroke = listOf(offset)
                            },
                            onDrag = { change, _ ->
                                change.consume()
                                activeStroke = activeStroke + change.position
                            },
                            onDragEnd = {
                                if (activeStroke.size > 1) {
                                    completedStrokes.add(activeStroke)
                                }
                                activeStroke = emptyList()
                            },
                            onDragCancel = {
                                activeStroke = emptyList()
                            }
                        )
                    }
            ) {
                if (showGrid) {
                    val dash = PathEffect.dashPathEffect(floatArrayOf(10f, 10f), 0f)
                    drawLine(
                        color = gridColor,
                        start = Offset(size.width / 2f, 0f),
                        end = Offset(size.width / 2f, size.height),
                        strokeWidth = 1.dp.toPx(),
                        pathEffect = dash
                    )
                    drawLine(
                        color = gridColor,
                        start = Offset(0f, size.height / 2f),
                        end = Offset(size.width, size.height / 2f),
                        strokeWidth = 1.dp.toPx(),
                        pathEffect = dash
                    )
                }

                if (showGuide && parsedGuidePaths.isNotEmpty()) {
                    val scaleX = size.width / 109f
                    val scaleY = size.height / 109f
                    scale(scaleX = scaleX, scaleY = scaleY, pivot = Offset.Zero) {
                        parsedGuidePaths.forEach { path ->
                            drawPath(
                                path = path,
                                color = guideStrokeColor,
                                style = Stroke(
                                    width = 4.5f,
                                    cap = StrokeCap.Round,
                                    join = StrokeJoin.Round
                                )
                            )
                        }
                    }
                }

                val strokeWidthPx = 7.dp.toPx()
                completedStrokes.forEach { points ->
                    drawStrokePoints(points, textColor, strokeWidthPx)
                }
                if (activeStroke.isNotEmpty()) {
                    drawStrokePoints(activeStroke, highlightColor, strokeWidthPx)
                }
            }
        }

        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 2.dp),
            horizontalArrangement = Arrangement.spacedBy(8.dp)
        ) {
            TextButton(
                onClick = {
                    if (completedStrokes.isNotEmpty()) {
                        completedStrokes.removeAt(completedStrokes.lastIndex)
                    }
                },
                text = "撤销",
                textColor = SaltTheme.colors.text,
                backgroundColor = SaltTheme.colors.subBackground,
                enabled = completedStrokes.isNotEmpty(),
                modifier = Modifier.weight(1f)
            )
            TextButton(
                onClick = {
                    completedStrokes.clear()
                    activeStroke = emptyList()
                },
                text = "重写",
                textColor = SaltTheme.colors.text,
                backgroundColor = SaltTheme.colors.subBackground,
                enabled = completedStrokes.isNotEmpty(),
                modifier = Modifier.weight(1f)
            )
            if (!guideChar.isNullOrBlank() || parsedGuidePaths.isNotEmpty()) {
                TextButton(
                    onClick = { showGuide = !showGuide },
                    text = if (showGuide) "隐藏描红" else "显示描红",
                    textColor = SaltTheme.colors.text,
                    backgroundColor = SaltTheme.colors.subBackground,
                    modifier = Modifier.weight(1f)
                )
            }
        }
    }
}

private fun androidx.compose.ui.graphics.drawscope.DrawScope.drawStrokePoints(
    points: List<Offset>,
    color: androidx.compose.ui.graphics.Color,
    strokeWidthPx: Float
) {
    if (points.size < 2) return
    val path = Path().apply {
        moveTo(points.first().x, points.first().y)
        for (i in 1 until points.size) {
            lineTo(points[i].x, points[i].y)
        }
    }
    drawPath(
        path = path,
        color = color,
        style = Stroke(
            width = strokeWidthPx,
            cap = StrokeCap.Round,
            join = StrokeJoin.Round
        )
    )
}
