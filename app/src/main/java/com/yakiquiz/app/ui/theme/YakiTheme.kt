package com.yakiquiz.app.ui.theme

import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.unit.Density
import com.moriafly.salt.ui.SaltColors
import com.moriafly.salt.ui.SaltConfigs
import com.moriafly.salt.ui.SaltDynamicColors
import com.moriafly.salt.ui.SaltTheme
import com.yakiquiz.app.model.FontScale
import com.yakiquiz.app.model.ThemeMode

@Composable
fun YakiTheme(
    themeMode: ThemeMode = ThemeMode.SYSTEM,
    fontScale: FontScale = FontScale.NORMAL,
    content: @Composable () -> Unit
) {
    val isDark = when (themeMode) {
        ThemeMode.SYSTEM -> isSystemInDarkTheme()
        ThemeMode.LIGHT -> false
        ThemeMode.DARK -> true
    }

    val currentDensity = LocalDensity.current
    val scaledDensity = Density(
        density = currentDensity.density,
        fontScale = currentDensity.fontScale * fontScale.multiplier
    )

    CompositionLocalProvider(LocalDensity provides scaledDensity) {
        SaltTheme(
            configs = SaltConfigs.default(isDarkTheme = isDark),
            dynamicColors = SaltDynamicColors(
                light = SaltColors.defaultLight(),
                dark = SaltColors.defaultDark()
            ),
            content = content
        )
    }
}
