# YakiQuiz

An offline Japanese study app (JLPT N5–N1) for Android, built natively with Kotlin, Jetpack Compose, [Moriafly/SaltUI](https://github.com/Moriafly/SaltUI), and bundled VOICEVOX Core & OpenJTalk neural speech synthesis.

## Features

- **Learn**: Kana syllabary chart (104 hiragana / 119 katakana with native-speaker audio and KanjiVG stroke animations) and 30 structured lessons (S0–N1) with inline quizzes.
- **Dictionary**: Offline search across 8,564 vocabulary entries, 2,383 kanji (on/kun readings, stroke counts, compounds), and 904 JLPT grammar points.
- **Practice**: Active-recall drills across 2,432 JLPT questions (`choice`, `star`, `order`), FSRS-lite spaced repetition scheduling, kana/kanji handwriting canvas, and 9-key flick input drills.
- **Settings**: Offline VOICEVOX Core 0.17.1 (`0.vvm`, 四国めたん / 九州そら) & OpenJTalk TTS configuration, theme preferences, study data management, and diagnostics.

## Building

Large third-party native binaries and models (VOICEVOX Core 0.17.1, `voicevox_onnxruntime` 1.17.3, `0.vvm`, and OpenJTalk dictionary 1.11) are excluded from Git and fetched at build time.

### GitHub Actions

1. Open the **Actions** tab and run **Build Android APK** ([`.github/workflows/build-android-apk.yml`](./.github/workflows/build-android-apk.yml)), or push changes to `main`/`master` touching `app/**`, `gradle/**`, or `*.gradle.kts`.
2. Download the signed `arm64-v8a` APK (`YakiQuiz-Android.apk`) from the workflow run artifacts.
3. Pushing a `v*` tag (e.g. `v5.0.0`) automatically builds, signs, and attaches `YakiQuiz-Android.apk` to a GitHub Release.

## Project Layout

```text
.
├── app/                      # Native Android module (Kotlin, Compose, SaltUI, VOICEVOX JNI, offline corpus)
├── gradle/                   # Gradle wrapper & version catalog
├── .github/workflows/        # CI workflow for unit tests, APK build, signing, and GitHub Releases
├── build.gradle.kts          # Root Gradle configuration
├── settings.gradle.kts       # Gradle project settings
├── CREDITS.md                # Third-party licenses and attributions
└── LICENSE                   # MIT License
```

## License & Credits

Source code in this repository is licensed under the [MIT License](./LICENSE). Bundled dictionaries, corpora, UI libraries, and TTS components are governed by their respective licenses; see [CREDITS.md](./CREDITS.md) for details.
