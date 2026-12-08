# YakiQuiz Mobile

An offline Japanese study app (JLPT N5–N1) for Android, combining a local WebView frontend with bundled VOICEVOX neural speech synthesis.

## Features

- **Offline Japanese TTS**: Bundled VOICEVOX Core 0.17.1 (`0.vvm`, 四国めたん) and OpenJTalk for offline word, sentence, and kana playback, plus 104 native-speaker kana recordings.
- **JLPT N5–N1 Corpus**: 8,564 vocabulary entries, 2,383 kanji with readings and stroke data, 30 structured lessons (S0–N1), and 904 grammar points (2,432 practice questions).
- **Practice & Review**: Multi-step active recall with FSRS-lite scheduling, kana/kanji handwriting canvas, 9-key flick input drills, and a custom text TTS reader.

## Building the Android APK

The repository uses a zero-Gradle build pipeline. Large third-party binaries and models (VOICEVOX Core 0.17.1, `voicevox_onnxruntime` 1.17.3, `0.vvm`, and OpenJTalk dictionary 1.11) are excluded from Git and fetched at build time.

### GitHub Actions (Recommended)

1. Open the **Actions** tab in your GitHub repository.
2. Select the **Build Android APK** workflow ([`.github/workflows/build-android-apk.yml`](./.github/workflows/build-android-apk.yml)) and click **Run workflow** (it also runs automatically on pushes to `main` touching `android/**`).
3. Download the signed `arm64-v8a` APK from the workflow run artifacts.
4. Pushing a `v*` tag (e.g. `v4.0.3`) automatically publishes a GitHub Release with the built APK attached.

For local Windows builds without Gradle, see [`android/build.ps1`](./android/build.ps1).

## Project Layout

```text
.
├── android/                  # Android native shell, WebView assets, and build scripts
├── ios/                      # iOS native shell (Swift / WKWebView / XcodeGen)
├── .github/workflows/        # CI workflows (Android APK and iOS IPA)
├── docs/                     # Vector icons and design assets
├── CREDITS.md                # Third-party licenses and attributions
└── LICENSE                   # MIT License
```

## License & Credits

Source code in this repository is licensed under the [MIT License](./LICENSE). Bundled dictionaries, corpora, fonts, and TTS components are governed by their respective licenses; see [CREDITS.md](./CREDITS.md) for details.
