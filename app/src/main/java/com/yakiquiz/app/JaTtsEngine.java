package com.yakiquiz.app;

import android.content.Context;
import android.content.res.AssetFileDescriptor;
import android.media.AudioAttributes;
import android.media.AudioFormat;
import android.media.AudioTrack;
import android.os.SystemClock;
import android.system.Os;
import android.util.Log;

import java.io.BufferedInputStream;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Comparator;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.RejectedExecutionException;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.regex.Pattern;
import java.util.zip.ZipEntry;
import java.util.zip.ZipInputStream;

import jp.hiroshiba.voicevoxcore.AccelerationMode;
import jp.hiroshiba.voicevoxcore.AccentPhrase;
import jp.hiroshiba.voicevoxcore.AudioQuery;
import jp.hiroshiba.voicevoxcore.CharacterMeta;
import jp.hiroshiba.voicevoxcore.Mora;
import jp.hiroshiba.voicevoxcore.OnExistingVoiceModelId;
import jp.hiroshiba.voicevoxcore.StyleMeta;
import jp.hiroshiba.voicevoxcore.StyleType;
import jp.hiroshiba.voicevoxcore.blocking.Onnxruntime;
import jp.hiroshiba.voicevoxcore.blocking.OpenJtalk;
import jp.hiroshiba.voicevoxcore.blocking.Synthesizer;
import jp.hiroshiba.voicevoxcore.blocking.VoiceModelFile;

/**
 * Offline Japanese speech synthesis through VOICEVOX Core 0.17.1 + VOICEVOX 0.vvm.
 *
 * <p>Both the 57 MB voice model ({@code 0.vvm}: 四国めたん / ずんだもん / 春日部つむぎ /
 * 雨晴はう) and the OpenJTalk dictionary are bundled in the APK and unpacked once into
 * {@code filesDir/tts_v16}. All inference happens on the device; nothing is sent over
 * the network.
 *
 * <p>The default voice is 四国めたん ノーマル (style 2). Her tight, clearly articulated
 * vowel and consonant onsets keep neighbouring morae apart; the previous Nemo 女声1
 * narrator (style 10005) glided two adjacent vowels together, so あお / 会う came out
 * sounding like the single Chinese diphthong "奥" (ào).
 *
 * <p>Requests are serialised on a single worker thread, an {@link AtomicInteger}
 * generation cancels a running request instantly, and finished clips are kept in a small
 * LRU PCM cache so tapping the same kana twice replays from memory.
 */
public final class JaTtsEngine {

    /** Completion callbacks, delivered from the synthesis worker thread. */
    public interface Callback {
        void onStart(int id);

        void onDone(int id);

        void onError(int id, String reason);

        /**
         * Optional karaoke hook, invoked from the playback thread right after AudioTrack
         * starts. {@code timingsJson} is a JSON array of {@code {"t","s","e"}} objects
         * (milliseconds). Never throw from this method; audio playback must not depend on it.
         */
        default void onTimings(int id, String timingsJson) {
        }
    }

    /**
     * How long a request waits for the model and dictionary to finish loading. The first
     * launch has to unpack a 57 MB model plus the OpenJTalk dictionary, which takes a few
     * seconds on real hardware; a shorter deadline silently dropped the first taps.
     */
    public static final long INIT_WAIT_MS = 25000L;

    private static final String TAG = "YakiQuizTts";
    private static final String TTS_DIR = "tts_v16";
    private static final String ASSET_VVM = "tts/0.vvm";
    private static final String ASSET_DICT = "tts/open_jtalk_dic.zip";
    private static final String VVM_NAME = "0.vvm";
    private static final String DICT_NAME = "open_jtalk_dic";
    /** Written once every extracted file is in place; bump the suffix with TTS_DIR. */
    private static final String MARKER_NAME = ".v16.ok";

    /** 四国めたん ノーマル (style 2 in 0.vvm): crispest vowel and consonant onsets. */
    private static final int PRIMARY_STYLE_ID = 2;
    /** 九州そら ノーマル (style 16), used only if the bundled VVM ever carries her. */
    private static final int SECONDARY_STYLE_ID = 16;
    private static final int OUTPUT_SAMPLE_RATE = 24000;
    private static final int CACHE_LIMIT = 64;
    /**
     * Persistent WAV + timings cache; survives process restarts. Bumped to v4 with the
     * long-vowel (長音) fix: v3 clips stretched every consecutive vowel pair, so せい was
     * rendered as two choppy beats "se - i" instead of a smooth long ē (and おう as
     * "o - u"). Those cached WAVs must never be replayed; v4 regenerates them with the
     * natural long-vowel flow.
     */
    private static final String DISK_CACHE_DIR = "tts_wav_cache_v4";
    private static final long DISK_CACHE_MAX_BYTES = 24L * 1024L * 1024L;
    private static final int DISK_EVICT_EVERY_WRITES = 20;
    private static final int DISK_WAV_MAX_BYTES = 8 * 1024 * 1024;
    private static final int DISK_JSON_MAX_BYTES = 512 * 1024;
    private static final int TAIL_SILENCE_MS = 100;
    /**
     * Silence prepended to every clip before {@code AudioTrack.play()}. A freshly created
     * track plus the phone's power-saving class-D amp (and Bluetooth codecs) needs
     * 80-140 ms to unmute and reach full gain; speech that starts inside that window
     * loses its first consonant, which is exactly why an isolated き sounded like a bare
     * い. 120 ms of silent head absorbs the ramp-up.
     */
    private static final int LEAD_WAKE_MS = 120;
    /** The first 90 ms of the lead-in carry the wake dither; the last 30 ms are clean zero. */
    private static final int LEAD_WAKE_DITHER_MS = 90;
    /**
     * ±2 LSB = -84 dBFS. Smart amps unmute as soon as they see a non-zero sample, so this
     * wakes the hardware during the lead-in while staying far below the audible threshold.
     */
    private static final short LEAD_WAKE_LSB = 2;
    private static final int WRITE_CHUNK_SHORTS = 2048;
    private static final int TEXT_CHUNK_CHARS = 90;

    /**
     * Words up to this many morae (あお, 会う, 家, 言う, あおい) get the learner-clear
     * treatment in {@link #tuneQueryForLearnerClarity(AudioQuery, boolean)}: a whole mora
     * beat per vowel, a wider pitch step and a slightly slower reading.
     */
    private static final int SHORT_WORD_MORAS = 4;
    private static final double HIATUS_PREV_VOWEL_SECONDS = 0.155;
    private static final double HIATUS_CURR_VOWEL_SECONDS = 0.165;
    private static final double SHORT_WORD_VOWEL_SECONDS = 0.140;
    private static final double SHORT_WORD_INTONATION_SCALE = 1.16;
    private static final double SHORT_WORD_MAX_SPEED = 0.90;

    /**
     * Isolated one-mora kana (き, か, ふ, きゃ, ...) get a dedicated articulation: the
     * onset burst is stretched so the phone speaker cannot swallow it, the vowel gets a
     * full beat and the reading slows down slightly. Measured on VOICEVOX Core 0.17.1 +
     * 0.vvm (style 2): consonantLength for き is 0.113 s, for ふ 0.061 s, for か 0.083 s,
     * so a plain max(length * 1.45, 0.115) capped at 0.150 lifts every burst into the
     * 115-150 ms range where /k/, /f/ and /p/ stay clearly audible on a phone speaker.
     */
    private static final double ISOLATED_CONSONANT_FACTOR = 1.45;
    private static final double ISOLATED_CONSONANT_MIN_SECONDS = 0.115;
    private static final double ISOLATED_CONSONANT_MAX_SECONDS = 0.150;
    private static final double ISOLATED_NASAL_FACTOR = 1.25;
    private static final double ISOLATED_NASAL_MIN_SECONDS = 0.090;
    private static final double ISOLATED_VOWEL_SECONDS = 0.240;
    private static final double ISOLATED_MAX_SPEED = 0.85;
    private static final double ISOLATED_VOLUME_SCALE = 1.12;
    /** VOICEVOX treats pitch <= 0 as unvoiced; 5.90 is 四国めたん's neutral contour. */
    private static final double ISOLATED_PITCH = 5.90;
    /**
     * Hard F0 floor for an isolated one-mora kana. 5.90 is the neutral contour, but the
     * vocoder can still land a lone え below it and fall into the breathy "息だけ"
     * (breath-only) register; 5.95 plus a small pitch-scale lift keeps the vowel voiced.
     * Studio kana MP3s normally play instead of TTS; this only guards the fallback.
     */
    private static final double ISOLATED_PITCH_FLOOR = 5.95f;
    private static final double ISOLATED_PITCH_SCALE_FLOOR = 1.02f;
    /** Word-initial onsets of longer words keep at least this much burst (きのう, きれい). */
    private static final double WORD_ONSET_MIN_SECONDS = 0.085;
    /** Kana / kanji: chunks without any of these cannot be spoken and are skipped. */
    private static final Pattern JAPANESE =
            Pattern.compile("[\\u3041-\\u3096\\u30A1-\\u30FA\\u4E00-\\u9FFF\\u3400-\\u4DBF]");

    private final Context context;
    /** Resolved lazily: the engine is created in an Activity field initializer, before attach(). */
    private volatile Context appContext;
    private final ExecutorService initExecutor = Executors.newSingleThreadExecutor(r -> {
        Thread t = new Thread(null, r, "yq-tts-init", 4L * 1024L * 1024L);
        t.setDaemon(true);
        return t;
    });
    private final ExecutorService synthExecutor = Executors.newSingleThreadExecutor(r -> {
        Thread t = new Thread(null, r, "yq-tts-synth", 4L * 1024L * 1024L);
        t.setDaemon(true);
        return t;
    });
    private final CountDownLatch initialized = new CountDownLatch(1);
    private final AtomicInteger generation = new AtomicInteger();
    private final Object lifecycleLock = new Object();
    private final Object audioLock = new Object();
    private final Map<String, PcmAudio> cache = new LinkedHashMap<String, PcmAudio>(CACHE_LIMIT, 0.75f, true) {
        @Override
        protected boolean removeEldestEntry(Map.Entry<String, PcmAudio> eldest) {
            return size() > CACHE_LIMIT;
        }
    };
    private final Object diskLock = new Object();
    private int diskWrites;

    private volatile boolean ready;
    private volatile boolean loading = true;
    private volatile boolean failed;
    private volatile boolean closed;
    /** Root cause of the last VOICEVOX init failure; empty until init actually fails. */
    private volatile String lastInitError = "";
    private volatile Runnable readyListener;
    private volatile Runnable failListener;
    /** Whether an offline system Japanese voice is usable; reported as {@code sysJa}. */
    private volatile boolean sysJaAvailable;

    private boolean initStarted;
    private Synthesizer synthesizer;
    private final Set<Integer> availableStyleIds = new HashSet<>();
    private int requestedStyleId = PRIMARY_STYLE_ID;
    private int styleId = PRIMARY_STYLE_ID;
    private int sampleRate = OUTPUT_SAMPLE_RATE;
    private AudioTrack activeTrack;

    private static final Callback NOOP = new Callback() {
        @Override
        public void onStart(int id) {
        }

        @Override
        public void onDone(int id) {
        }

        @Override
        public void onError(int id, String reason) {
        }
    };

    public JaTtsEngine(Context context) {
        this.context = context;
    }

    private Context appContext() {
        Context resolved = appContext;
        if (resolved == null) {
            Context base = context;
            Context application = base == null ? null : base.getApplicationContext();
            resolved = application != null ? application : base;
            appContext = resolved;
        }
        return resolved;
    }

    public boolean isReady() {
        return ready;
    }

    /** True while the model/dictionary are still being prepared. */
    public boolean isLoading() {
        return loading;
    }

    /** Coarse state for the JS bridge: loading, ready, failed or closed. */
    public String state() {
        if (closed) return "closed";
        if (ready) return "ready";
        if (failed) return "failed";
        return loading ? "loading" : "failed";
    }

    /** Records whether an offline system Japanese voice is available (the {@code sysJa} flag). */
    public void setSystemJapaneseAvailable(boolean available) {
        sysJaAvailable = available;
    }

    /**
     * Snapshot for the JS bridge. Keeps the keys the UI already relies on and appends
     * {@code err} once initialization has failed, so a silent "failed" state can explain
     * itself (e.g. a missing native runtime) without a logcat round trip.
     */
    public String getCapabilitiesJson() {
        StringBuilder json = new StringBuilder(192);
        json.append("{\"local\":").append(ready)
                .append(",\"loading\":").append(loading)
                .append(",\"sysJa\":").append(sysJaAvailable)
                .append(",\"state\":").append(jsonQuote(state()))
                .append(",\"waitMs\":").append(INIT_WAIT_MS);
        String error = lastInitError;
        if (error != null && !error.isEmpty()) {
            json.append(",\"err\":").append(jsonQuote(error));
        }
        return json.append('}').toString();
    }

    /** Flattens the root cause into one line, capped at 160 chars, for diagnostics. */
    private static String describeInitError(Throwable error) {
        Throwable cause = error;
        for (int depth = 0; depth < 16; depth++) {
            Throwable next = cause.getCause();
            if (next == null || next == cause) break;
            cause = next;
        }
        String message = cause.getMessage();
        if (message == null || message.trim().isEmpty()) {
            message = cause.getClass().getSimpleName();
        } else if (cause != error) {
            message = cause.getClass().getSimpleName() + ": " + message;
        }
        String line = message.replaceAll("\\s+", " ").trim();
        if (line.length() > 160) {
            int cut = 160;
            if (Character.isHighSurrogate(line.charAt(cut - 1))) cut--;
            line = line.substring(0, cut);
        }
        return line;
    }

    /** Minimal JSON string escaping for the single-line diagnostic strings above. */
    private static String jsonQuote(String value) {
        StringBuilder quoted = new StringBuilder(value.length() + 8);
        quoted.append('"');
        for (int i = 0; i < value.length(); i++) {
            char c = value.charAt(i);
            switch (c) {
                case '"':
                    quoted.append("\\\"");
                    break;
                case '\\':
                    quoted.append("\\\\");
                    break;
                case '\n':
                    quoted.append("\\n");
                    break;
                case '\r':
                    quoted.append("\\r");
                    break;
                case '\t':
                    quoted.append("\\t");
                    break;
                default:
                    if (c < 0x20) quoted.append(String.format("\\u%04x", (int) c));
                    else quoted.append(c);
            }
        }
        return quoted.append('"').toString();
    }

    /** Starts loading the engine in the background. Safe to call repeatedly. */
    public void warmUp() {
        ensureInit(null, null);
    }

    /** Same as {@link #warmUp()} but reports completion (or failure) on the init thread. */
    public void warmUp(Runnable onReady, Runnable onFail) {
        ensureInit(onReady, onFail);
    }

    private void ensureInit(Runnable onReady, Runnable onFail) {
        boolean launch = false;
        synchronized (lifecycleLock) {
            if (closed) return;
            if (onReady != null) readyListener = onReady;
            if (onFail != null) failListener = onFail;
            if (!initStarted) {
                initStarted = true;
                launch = true;
            }
        }
        if (!launch) return;
        try {
            initExecutor.execute(this::initialize);
        } catch (RejectedExecutionException error) {
            Log.w(TAG, "TTS init executor rejected work", error);
            failed = true;
            loading = false;
            initialized.countDown();
            Runnable listener = failListener;
            if (!closed && listener != null) listener.run();
        } finally {
            initExecutor.shutdown();
        }
    }

    private void initialize() {
        Synthesizer built = null;
        try {
            AppLogger.i("TTS", "init: start");
            cleanupLegacyStorage();
            // Load the native runtime first: on a 32-bit device this fails immediately and
            // saves extracting ~93 MB of model/dictionary that could never be used.
            AppLogger.i("TTS", "init: loading Onnxruntime");
            Onnxruntime onnxruntime = loadOnnxruntime();
            AppLogger.i("TTS", "init: Onnxruntime loaded OK; preparing 0.vvm & OpenJTalk dic");
            File vvm = ensureVoiceModel();
            File dicDir = ensureDictionary();

            AppLogger.i("TTS", "init: opening OpenJTalk at " + dicDir.getAbsolutePath());
            OpenJtalk openJtalk = new OpenJtalk(dicDir.getAbsolutePath());

            int threads = 2;
            AppLogger.i("TTS", "init: building Synthesizer (CPU, threads=" + threads + ")");
            built = Synthesizer.builder(onnxruntime, openJtalk)
                    .accelerationMode(AccelerationMode.CPU)
                    .cpuNumThreads(threads)
                    .build();

            AppLogger.i("TTS", "init: loading VoiceModelFile " + vvm.getAbsolutePath() + " (" + vvm.length() + "B)");
            try (VoiceModelFile model = new VoiceModelFile(vvm.getAbsolutePath())) {
                built.loadVoiceModel(model).onExisting(OnExistingVoiceModelId.SKIP).perform();
            }

            Set<Integer> loadedStyles = collectAvailableStyleIds(built.metas());
            int defaultStyle = chooseStyleId(built.metas());
            int resolvedStyle = defaultStyle;
            synchronized (lifecycleLock) {
                if (!closed) {
                    synthesizer = built;
                    built = null;
                    availableStyleIds.clear();
                    availableStyleIds.addAll(loadedStyles);
                    if (availableStyleIds.contains(requestedStyleId)) {
                        resolvedStyle = requestedStyleId;
                    } else if (requestedStyleId != defaultStyle) {
                        Log.w(TAG, "Requested styleId " + requestedStyleId + " not in model, falling back to " + defaultStyle);
                    }
                    styleId = resolvedStyle;
                    sampleRate = OUTPUT_SAMPLE_RATE;
                    ready = true;
                }
            }
            if (ready) AppLogger.i("TTS", "init: VOICEVOX ready (style=" + resolvedStyle + ", threads=" + threads + ")");
        } catch (Throwable error) {
            failed = true;
            lastInitError = describeInitError(error);
            AppLogger.e("TTS", "init: VOICEVOX initialization failed", error);
        } finally {
            loading = false;
            initialized.countDown();
            Runnable listener = ready ? readyListener : failListener;
            if (!closed && listener != null) listener.run();
        }
    }

    private Onnxruntime loadOnnxruntime() {
        Optional<Onnxruntime> existing = Onnxruntime.get();
        if (existing != null && existing.isPresent()) return existing.get();

        String fileName = "libvoicevox_onnxruntime.so";
        try {
            String nativeDir = appContext().getApplicationInfo().nativeLibraryDir;
            if (nativeDir != null) {
                File candidate = new File(nativeDir, "libvoicevox_onnxruntime.so");
                if (candidate.isFile()) fileName = candidate.getAbsolutePath();
            }
        } catch (RuntimeException ignored) {
            // Fall back to the linker search path below.
        }
        return Onnxruntime.loadOnce().filename(fileName).perform();
    }

    /**
     * Picks the talk style, preferring 四国めたん ノーマル (2) and then 九州そら ノーマル (16).
     *
     * <p>A vv-bin VVM reports every style as {@link StyleType#STREAMING_TALK}; no style
     * ever reports {@link StyleType#TALK}, so testing {@code TALK} alone silently fell
     * through to "first style in the model". Both talk types are accepted here.
     */
    private int chooseStyleId(CharacterMeta[] metas) {
        int primary = -1;
        int secondary = -1;
        int firstTalk = -1;
        int firstAny = -1;
        if (metas != null) {
            int characterIndex = 0;
            for (CharacterMeta character : metas) {
                int index = characterIndex++;
                if (character == null || character.styles == null) continue;
                for (StyleMeta style : character.styles) {
                    if (style == null) continue;
                    if (firstAny < 0) firstAny = style.id;
                    if (!isTalkStyle(style.type)) continue;
                    if (firstTalk < 0) firstTalk = style.id;
                    if (style.id == PRIMARY_STYLE_ID) {
                        primary = style.id;
                        Log.i(TAG, "Preferred VOICEVOX style: character[" + index + "] "
                                + character.name + " / " + style.name + " styleId=" + style.id);
                    } else if (style.id == SECONDARY_STYLE_ID) {
                        secondary = style.id;
                        Log.i(TAG, "Fallback VOICEVOX style: character[" + index + "] "
                                + character.name + " / " + style.name + " styleId=" + style.id);
                    }
                }
            }
        }
        if (primary >= 0) return primary;
        if (secondary >= 0) {
            Log.i(TAG, "Style " + PRIMARY_STYLE_ID + " not in model, using " + secondary);
            return secondary;
        }
        if (firstTalk >= 0) {
            Log.i(TAG, "Neither style " + PRIMARY_STYLE_ID + " nor " + SECONDARY_STYLE_ID
                    + " found, using first talk style " + firstTalk);
            return firstTalk;
        }
        if (firstAny >= 0) {
            Log.w(TAG, "No talk style found, falling back to style " + firstAny);
            return firstAny;
        }
        Log.w(TAG, "Voice model reported no styles, falling back to " + PRIMARY_STYLE_ID);
        return PRIMARY_STYLE_ID;
    }

    /** vv-bin VVMs report {@code STREAMING_TALK}; frame-decode VVMs report {@code TALK}. */
    private static boolean isTalkStyle(StyleType type) {
        return type == StyleType.TALK || type == StyleType.STREAMING_TALK;
    }

    private static Set<Integer> collectAvailableStyleIds(CharacterMeta[] metas) {
        Set<Integer> ids = new HashSet<>();
        if (metas == null) return ids;
        for (CharacterMeta character : metas) {
            if (character == null || character.styles == null) continue;
            for (StyleMeta style : character.styles) {
                if (style == null) continue;
                if (isTalkStyle(style.type)) {
                    ids.add(style.id);
                }
            }
        }
        return ids;
    }

    /**
     * Sets the active VOICEVOX speaker style id. If called before initialization finishes,
     * the requested id is remembered and applied once {@code 0.vvm} loads (if available),
     * otherwise falling back to {@link #PRIMARY_STYLE_ID}.
     */
    public void setStyleId(int id) {
        synchronized (lifecycleLock) {
            requestedStyleId = id;
            if (ready) {
                if (availableStyleIds.contains(id)) {
                    styleId = id;
                } else {
                    Log.w(TAG, "Requested styleId " + id + " not available in model, keeping " + styleId);
                }
            } else {
                styleId = id;
            }
        }
    }

    /** Returns the currently active (or pending) VOICEVOX speaker style id. */
    public int getStyleId() {
        synchronized (lifecycleLock) {
            return styleId;
        }
    }

    // ------------------------------------------------------------------
    // One-time asset extraction
    // ------------------------------------------------------------------

    private void cleanupLegacyStorage() {
        Context base = appContext();
        // v1.4 kept its old voice model and dictionaries under files/tts; drop them so an
        // in-place upgrade does not leave ~30 MB of unused files behind.
        deleteLegacy(new File(base.getFilesDir(), "tts"), "v1.4 TTS files");
        // The n0.vvm (Nemo 女声1) build unpacked into tts_v15 and cached its clips in
        // tts_wav_cache_v1. Both are dead weight after the upgrade, and the cached WAVs
        // were rendered by the slurred voice, so they must never be replayed.
        deleteLegacy(new File(base.getFilesDir(), "tts_v15"), "n0.vvm model");
        File cacheRoot = base.getCacheDir();
        if (cacheRoot != null) {
            deleteLegacy(new File(cacheRoot, "tts_wav_cache_v1"), "old slurred WAV cache");
            // v3 added the amp wake-up lead-in and the isolated-kana onset stretch, so every
            // v2 clip was rendered without them: replaying one would bring the clipped き back.
            deleteLegacy(new File(cacheRoot, "tts_wav_cache_v2"), "pre-wake-lead WAV cache");
            // v4 stopped splitting Japanese long vowels (せい → "se - i", おう → "o - u"),
            // so every v3 clip of がくせい / ありがとう carries the choppy hiatus stretch
            // and must be regenerated instead of replayed.
            deleteLegacy(new File(cacheRoot, "tts_wav_cache_v3"), "choppy long-vowel WAV cache");
        }
    }

    private static void deleteLegacy(File dir, String what) {
        if (dir == null || !dir.exists()) return;
        deleteRecursively(dir);
        Log.i(TAG, "Removed obsolete " + what + " (" + dir.getName() + ")");
    }

    private File ensureVoiceModel() throws IOException {
        File dir = ensureTtsDir();
        File target = new File(dir, VVM_NAME);
        File marker = new File(dir, MARKER_NAME);
        long assetSize = assetLength(ASSET_VVM);

        boolean complete = target.isFile() && target.length() > 0 && marker.isFile()
                && (assetSize <= 0 || target.length() == assetSize);
        if (complete) return target;

        if (marker.exists() && !marker.delete()) throw new IOException("Cannot invalidate TTS marker");
        File temporary = new File(dir, VVM_NAME + ".tmp");
        if (temporary.exists() && !temporary.delete()) throw new IOException("Cannot remove stale voice model");
        try {
            try (InputStream input = appContext().getAssets().open(ASSET_VVM);
                 FileOutputStream output = new FileOutputStream(temporary)) {
                copy(input, output);
                output.getFD().sync();
            }
            if (assetSize > 0 && temporary.length() != assetSize) {
                throw new IOException("Incomplete voice model copy");
            }
            if (target.exists() && !target.delete()) throw new IOException("Cannot replace voice model");
            try {
                Os.rename(temporary.getAbsolutePath(), target.getAbsolutePath());
            } catch (Exception renameFailed) {
                Log.w(TAG, "Atomic voice model rename failed, retrying", renameFailed);
                if (!temporary.renameTo(target)) throw new IOException("Cannot move voice model into place");
            }
            if (!marker.createNewFile() && !marker.isFile()) {
                throw new IOException("Cannot mark voice model as complete");
            }
            Log.i(TAG, "Unpacked VOICEVOX 0.vvm (" + target.length() + " bytes)");
        } finally {
            if (temporary.exists()) temporary.delete();
        }
        return target;
    }

    private File ensureDictionary() throws IOException {
        File dir = ensureTtsDir();
        File root = new File(dir, DICT_NAME);
        File marker = new File(root, MARKER_NAME);
        if (marker.isFile()) {
            File existing = findDictionaryDir(root);
            if (existing != null) return existing;
        }

        File temporary = new File(dir, DICT_NAME + ".tmp");
        deleteRecursively(temporary);
        if (!temporary.isDirectory() && !temporary.mkdirs() && !temporary.isDirectory()) {
            throw new IOException("Cannot create " + temporary);
        }

        int files = 0;
        try {
            try (ZipInputStream zip = new ZipInputStream(
                    new BufferedInputStream(appContext().getAssets().open(ASSET_DICT)))) {
                ZipEntry entry;
                while ((entry = zip.getNextEntry()) != null) {
                    String name = entry.getName();
                    if (name != null) {
                        name = name.replace('\\', '/');
                        while (name.startsWith("./")) name = name.substring(2);
                        if (!name.isEmpty()) {
                            if (name.startsWith("/") || name.contains("../") || name.equals("..") || name.equals(".")) {
                                throw new IOException("Unsafe dictionary entry: " + name);
                            }
                            File output = new File(temporary, name);
                            String canonicalRoot = temporary.getCanonicalPath();
                            String canonicalOutput = output.getCanonicalPath();
                            if (!canonicalOutput.equals(canonicalRoot)
                                    && !canonicalOutput.startsWith(canonicalRoot + File.separator)) {
                                throw new IOException("Dictionary entry escapes target: " + name);
                            }
                            if (entry.isDirectory()) {
                                if (!output.isDirectory() && !output.mkdirs() && !output.isDirectory()) {
                                    throw new IOException("Cannot create " + output);
                                }
                            } else {
                                File parent = output.getParentFile();
                                if (parent != null && !parent.isDirectory() && !parent.mkdirs()
                                        && !parent.isDirectory()) {
                                    throw new IOException("Cannot create " + parent);
                                }
                                try (OutputStream stream = new FileOutputStream(output)) {
                                    copy(zip, stream);
                                }
                                files++;
                            }
                        }
                    }
                    zip.closeEntry();
                }
            }
            if (files == 0) throw new IOException("OpenJTalk dictionary archive is empty");
            if (findDictionaryDir(temporary) == null) {
                throw new IOException("sys.dic missing from the OpenJTalk dictionary archive");
            }
        } catch (IOException | RuntimeException error) {
            deleteRecursively(temporary);
            throw error;
        }

        deleteRecursively(root);
        try {
            Os.rename(temporary.getAbsolutePath(), root.getAbsolutePath());
        } catch (Exception renameFailed) {
            Log.w(TAG, "Atomic dictionary rename failed, retrying", renameFailed);
            if (!temporary.renameTo(root)) {
                deleteRecursively(temporary);
                throw new IOException("Cannot move OpenJTalk dictionary into place");
            }
        }

        File dicDir = findDictionaryDir(root);
        if (dicDir == null) throw new IOException("sys.dic missing after dictionary extraction");
        if (!marker.createNewFile() && !marker.isFile()) {
            throw new IOException("Cannot mark OpenJTalk dictionary as complete");
        }
        Log.i(TAG, "Unpacked OpenJTalk dictionary (" + files + " files)");
        return dicDir;
    }

    private File ensureTtsDir() throws IOException {
        File dir = new File(appContext().getFilesDir(), TTS_DIR);
        if (!dir.isDirectory() && !dir.mkdirs() && !dir.isDirectory()) {
            throw new IOException("Cannot create TTS directory " + dir);
        }
        return dir;
    }

    private long assetLength(String asset) {
        try (AssetFileDescriptor descriptor = appContext().getAssets().openFd(asset)) {
            return descriptor.getLength();
        } catch (IOException error) {
            return -1L;
        }
    }

    /** The directory that directly contains sys.dic (the zip may wrap one folder). */
    private static File findDictionaryDir(File root) {
        if (root == null || !root.isDirectory()) return null;
        if (new File(root, "sys.dic").isFile()) return root;
        File[] children = root.listFiles();
        if (children != null) {
            for (File child : children) {
                if (child.isDirectory() && new File(child, "sys.dic").isFile()) return child;
            }
        }
        return null;
    }

    private static void deleteRecursively(File file) {
        if (file == null || !file.exists()) return;
        if (file.isDirectory()) {
            File[] children = file.listFiles();
            if (children != null) {
                for (File child : children) deleteRecursively(child);
            }
        }
        if (!file.delete() && file.exists()) Log.w(TAG, "Could not delete " + file);
    }

    private static void copy(InputStream input, OutputStream output) throws IOException {
        byte[] buffer = new byte[64 * 1024];
        int size;
        while ((size = input.read(buffer)) != -1) output.write(buffer, 0, size);
    }

    // ------------------------------------------------------------------
    // Synthesis and playback
    // ------------------------------------------------------------------

    /**
     * Queues one utterance. The engine waits (briefly) for initialization, then synthesizes
     * and plays it. Older requests are cancelled the moment this is called.
     *
     * @return true when the request was accepted, false when the engine is closed.
     */
    public boolean speak(String text, float rate, boolean isKana, int id, Callback callback) {
        if (closed) return false;
        warmUp();

        final int myGeneration = interrupt();
        final String value = text == null ? "" : text;
        final Callback cb = callback == null ? NOOP : callback;
        try {
            synthExecutor.execute(() -> synthesize(value, rate, isKana, id, cb, myGeneration));
            return true;
        } catch (RejectedExecutionException error) {
            Log.w(TAG, "TTS worker is closed", error);
            return false;
        }
    }

    /**
     * Pre-synthesizes an utterance into the in-memory and disk caches without playing audio.
     * Best-effort only: runs on the synthesis executor when ready and never throws or blocks.
     */
    public void preSynthesize(String text, float rate, boolean isKana) {
        if (closed || !ready || text == null || text.trim().isEmpty()) return;
        final String value = text;
        try {
            synthExecutor.execute(() -> preSynthesizeInternal(value, rate, isKana));
        } catch (RejectedExecutionException ignored) {
            // Engine is shutting down; pre-synthesis is best-effort only.
        }
    }

    private void preSynthesizeInternal(String text, float rate, boolean isKana) {
        try {
            if (closed || !ready) return;
            Synthesizer engine;
            int style;
            synchronized (lifecycleLock) {
                engine = synthesizer;
                style = styleId;
            }
            if (!ready || engine == null) return;

            String cleaned = JaG2p.cleanJapanese(text);
            List<String> chunks = isKana
                    ? Collections.singletonList(cleaned)
                    : JaG2p.splitChunks(cleaned, TEXT_CHUNK_CHARS);
            if (chunks.isEmpty()) return;

            int rateBucket = Math.round(clampRate(rate) * 20f);
            for (String chunk : chunks) {
                if (closed) return;
                String phrase = chunk.trim();
                if (phrase.isEmpty() || !JAPANESE.matcher(phrase).find()) continue;

                String persistentKey = diskKey(phrase, rateBucket, isKana, style);
                String key = memoryKey(phrase, rateBucket, isKana, style, persistentKey);
                if (cacheGet(key) != null) continue;

                PcmAudio audio = persistentKey != null ? diskGet(persistentKey) : null;
                if (audio != null) {
                    cachePut(key, audio);
                    continue;
                }

                audio = synthesizeChunk(engine, style, phrase, rate, isKana);
                if (audio == null || audio.samples.length == 0) continue;
                cachePut(key, audio);
                if (persistentKey != null) diskPut(persistentKey, audio);
                audio.wav = null;
            }
        } catch (Throwable ignored) {
            // Pre-synthesis is strictly best-effort and must never crash the worker.
        }
    }

    private void synthesize(String text, float rate, boolean isKana, int id, Callback callback, int myGeneration) {
        try {
            long deadline = SystemClock.elapsedRealtime() + INIT_WAIT_MS;
            while (loading && isCurrent(myGeneration) && SystemClock.elapsedRealtime() < deadline) {
                initialized.await(50, TimeUnit.MILLISECONDS);
            }
            if (!isCurrent(myGeneration)) return;

            Synthesizer engine;
            int style;
            synchronized (lifecycleLock) {
                engine = synthesizer;
                style = styleId;
            }
            if (!ready || engine == null) {
                callback.onError(id, failed ? "speech engine failed to load" : "speech engine not ready");
                return;
            }

            String cleaned = JaG2p.cleanJapanese(text);
            List<String> chunks = isKana
                    ? Collections.singletonList(cleaned)
                    : JaG2p.splitChunks(cleaned, TEXT_CHUNK_CHARS);
            if (chunks.isEmpty()) {
                callback.onError(id, "nothing to speak");
                return;
            }

            int rateBucket = Math.round(clampRate(rate) * 20f);
            boolean started = false;
            for (String chunk : chunks) {
                if (!isCurrent(myGeneration)) return;
                String phrase = chunk.trim();
                if (phrase.isEmpty() || !JAPANESE.matcher(phrase).find()) continue;

                String persistentKey = diskKey(phrase, rateBucket, isKana, style);
                String key = memoryKey(phrase, rateBucket, isKana, style, persistentKey);
                PcmAudio audio = cacheGet(key);
                if (audio == null && persistentKey != null) {
                    // RAM miss: a WAV from a previous app run may already be on disk.
                    audio = diskGet(persistentKey);
                    if (audio != null) cachePut(key, audio);
                }
                if (audio == null) {
                    try {
                        AppLogger.i("TTS", "synth: chunk start style=" + style + " isKana=" + isKana + " len=" + phrase.length());
                        audio = synthesizeChunk(engine, style, phrase, rate, isKana);
                        AppLogger.i("TTS", "synth: chunk done samples=" + (audio == null ? 0 : audio.samples.length));
                    } catch (Throwable chunkFailed) {
                        // A single odd sentence must not silence the rest of the utterance.
                        AppLogger.w("TTS", "synth: chunk failed phrase=" + phrase, chunkFailed);
                        continue;
                    }
                    if (audio == null || audio.samples.length == 0) continue;
                    cachePut(key, audio);
                    if (persistentKey != null) diskPut(persistentKey, audio);
                    // The WAV bytes are no longer needed once they are safely on disk.
                    audio.wav = null;
                }
                if (!isCurrent(myGeneration)) return;
                if (!started) {
                    started = true;
                    callback.onStart(id);
                }
                AppLogger.i("TTS", "play: AudioTrack start sr=" + audio.sampleRate + " samples=" + audio.samples.length);
                if (!play(audio, myGeneration, callback, id)) {
                    AppLogger.w("TTS", "play: AudioTrack returned false id=" + id);
                    if (isCurrent(myGeneration)) callback.onError(id, "audio playback failed");
                    return;
                }
            }

            if (!started) {
                callback.onError(id, "no audio produced");
                return;
            }
            if (isCurrent(myGeneration)) callback.onDone(id);
        } catch (InterruptedException interrupted) {
            Thread.currentThread().interrupt();
        } catch (Throwable error) {
            AppLogger.e("TTS", "synth: VOICEVOX synthesis failed id=" + id, error);
            if (isCurrent(myGeneration)) {
                callback.onError(id, error.getClass().getSimpleName() + ": " + error.getMessage());
            }
        }
    }

    private PcmAudio synthesizeChunk(Synthesizer engine, int style, String text, float rate,
                                     boolean isKana) throws Exception {
        AudioQuery query;
        String aquesTalk = JaG2p.toAquesTalkKana(text);
        // Kana drills always use the kana query. A short bare-vowel reading (あお / あう /
        // いえ) is routed through it too even when the caller sent plain text: OpenJTalk
        // reads such a run as one flat accent phrase, which is exactly the contour that
        // lets the vocoder glide あ into お and say "奥".
        if (aquesTalk != null && (isKana || JaG2p.isVowelRun(text))) {
            try {
                query = engine.createAudioQueryFromKana(aquesTalk, style);
            } catch (Exception kanaFailed) {
                Log.d(TAG, "AquesTalk kana rejected (\"" + aquesTalk + "\"), using text query", kanaFailed);
                query = engine.createAudioQuery(text, style);
            }
        } else {
            query = engine.createAudioQuery(text, style);
        }
        query.speedScale = clampRate(rate);
        // Short clips start right after a fresh AudioTrack and the phone amp's unmute
        // ramp, so they get a long silent head (plus the ±2 LSB wake dither prepended at
        // playback). Whole sentences keep their natural rhythm.
        if (isKana || countMoras(query) <= 2) {
            query.prePhonemeLength = 0.18;
            query.postPhonemeLength = 0.20;
        } else {
            query.prePhonemeLength = 0.05;
            query.postPhonemeLength = 0.10;
        }
        query.outputSamplingRate = OUTPUT_SAMPLE_RATE;
        query.outputStereo = false;
        tuneQueryForLearnerClarity(query, isKana);
        // Derived from the tuned query, so it always matches the audio being synthesized.
        String timingsJson = extractTimingsJson(query);
        AppLogger.i("TTS", "synth: AudioQuery OK, calling synthesis (style=" + style + ")");

        byte[] wav = engine.synthesis(query, style).interrogativeUpspeak(!isKana).perform();
        AppLogger.i("TTS", "synth: synthesis OK wavBytes=" + (wav == null ? 0 : wav.length));
        PcmAudio parsed = parseWav(wav);
        return new PcmAudio(parsed.samples, parsed.sampleRate, wav, timingsJson);
    }

    /**
     * Converts the VOICEVOX mora lengths into a compact karaoke timeline for one chunk.
     * Deliberately best-effort: any malformed query simply yields {@code null} and the
     * audio still plays exactly as before.
     */
    private static String extractTimingsJson(AudioQuery query) {
        try {
            if (query == null || query.accentPhrases == null) return null;
            double scale = query.speedScale;
            if (!(scale > 0.0) || Double.isNaN(scale) || Double.isInfinite(scale)) scale = 1.0;
            // play() prepends LEAD_WAKE_MS of (dither-then-zero) silence to every clip, so
            // the karaoke timeline starts that much later than the VOICEVOX query does.
            double cursorMs = LEAD_WAKE_MS + (saneSeconds(query.prePhonemeLength) / scale) * 1000.0;
            StringBuilder json = new StringBuilder(256);
            json.append('[');
            boolean any = false;
            for (AccentPhrase phrase : query.accentPhrases) {
                if (phrase == null || phrase.moras == null) continue;
                for (Mora mora : phrase.moras) {
                    if (mora == null) continue;
                    double consonant = 0.0;
                    if (mora.consonantLength != null) {
                        double value = mora.consonantLength.doubleValue();
                        if (value > 0.0 && !Double.isNaN(value) && !Double.isInfinite(value)) {
                            consonant = value;
                        }
                    }
                    double vowel = mora.vowelLength;
                    if (!(vowel > 0.0) || Double.isNaN(vowel) || Double.isInfinite(vowel)) vowel = 0.0;
                    double durationMs = ((consonant + vowel) / scale) * 1000.0;
                    if (!(durationMs >= 0.0) || Double.isInfinite(durationMs)) durationMs = 0.0;

                    if (any) json.append(',');
                    any = true;
                    json.append("{\"t\":").append(jsonQuote(mora.text == null ? "" : mora.text))
                            .append(",\"s\":").append(Math.round(cursorMs))
                            .append(",\"e\":").append(Math.round(cursorMs + durationMs))
                            .append('}');
                    cursorMs += durationMs;
                }
                if (phrase.pauseMora != null) {
                    double pause = phrase.pauseMora.vowelLength;
                    if (pause > 0.0 && !Double.isNaN(pause) && !Double.isInfinite(pause)) {
                        cursorMs += (pause / scale) * 1000.0;
                    }
                }
            }
            if (!any) return null;
            return json.append(']').toString();
        } catch (Throwable ignored) {
            return null;
        }
    }

    /**
     * Nudges the AudioQuery so a learner hears every mora as its own syllable.
     *
     * <p>The hard case is 連母音 (vowel hiatus): two adjacent morae that both start on a
     * bare vowel, as in あお (青), あう (会う), あい (愛) and いえ (家). With the default
     * ~0.09 s mora lengths the vocoder slides /a/ straight into /o/, so あお comes out as
     * the single Chinese diphthong "奥" (ào). Giving both morae a full Japanese mora beat
     * keeps them two separate sounds, and for very short words a wider pitch step plus a
     * slightly slower reading makes the accent kernel audible instead of flat.
     *
     * <p>Japanese long vowels (長音) are the deliberate exception: same-vowel pairs
     * (aa/ii/uu/ee/oo), {@code e+i} (せい in がくせい / せんせい / きれい) and {@code o+u}
     * (おう in ありがとう / おはよう / がっこう) are single smooth long vowels, so
     * {@link #isTrueVowelHiatus(String, String)} excludes them from both the two-beat
     * stretch and the short-word vowel floor. Stretching them split がくせい into a
     * choppy "se - i" instead of a natural gaku-sē.
     *
     * <p>Only the query is changed; {@link #extractTimingsJson(AudioQuery)} runs on the
     * tuned values, so the karaoke timeline still matches the rendered audio.
     *
     * <p>The second case is an isolated one-mora kana (き, か, ふ, きゃ): there is no
     * neighbouring mora to carry the word, so the onset burst itself is stretched (see
     * {@link #tuneOnset(Mora, boolean)}) and the whole syllable is read a little slower and
     * louder. Without it a phone speaker's amp ramp ate the /k/ of き and left a bare い.
     * An isolated mora also gets a hard pitch floor plus a slight pitch-scale lift, so a
     * lone え can never collapse into a breathy, whisper-only ("息だけ") rendering.
     */
    private static void tuneQueryForLearnerClarity(AudioQuery query, boolean isKana) {
        if (query == null || query.accentPhrases == null) return;

        int totalMoras = countMoras(query);
        if (totalMoras <= 0) return;

        boolean isolated = totalMoras == 1;
        int phraseIndex = 0;
        for (AccentPhrase phrase : query.accentPhrases) {
            int currentPhrase = phraseIndex++;
            if (phrase == null || phrase.moras == null) continue;
            List<Mora> moras = phrase.moras;
            for (int moraIndex = 0; moraIndex < moras.size(); moraIndex++) {
                Mora curr = moras.get(moraIndex);
                if (curr == null) continue;
                // An isolated kana gets the full onset treatment; a longer word only needs
                // its very first onset protected so きのう / きれい do not start clipped.
                if (isolated || (currentPhrase == 0 && moraIndex == 0)) {
                    tuneOnset(curr, isolated);
                }
            }
        }

        for (AccentPhrase phrase : query.accentPhrases) {
            if (phrase == null || phrase.moras == null) continue;
            List<Mora> moras = phrase.moras;
            for (int i = 0; i < moras.size(); i++) {
                Mora curr = moras.get(i);
                if (curr == null || !isPureVowel(curr.vowel)) continue;

                // A bare vowel right after another mora is either a genuine hiatus
                // (あお, あう, あい, いえ) or the second half of a Japanese long vowel
                // (長音: aa/ii/uu/ee/oo, e+i as in せい, o+u as in おう). Only a true
                // hiatus gets the two-beat stretch; a long vowel must stay one smooth
                // sound, so がくせい flows as gaku-sē, never as choppy "se - i".
                boolean secondOfLongVowel = false;
                if (i > 0 && (curr.consonant == null || curr.consonant.isEmpty())) {
                    Mora prev = moras.get(i - 1);
                    if (prev != null) {
                        if (isTrueVowelHiatus(prev.vowel, curr.vowel)) {
                            // Never let the two distinct vowels glide into each other:
                            // both sides get a full beat.
                            prev.vowelLength = Math.max(prev.vowelLength, HIATUS_PREV_VOWEL_SECONDS);
                            curr.vowelLength = Math.max(curr.vowelLength, HIATUS_CURR_VOWEL_SECONDS);
                        } else if (isPureVowel(prev.vowel)) {
                            secondOfLongVowel = true;
                        }
                    }
                }
                // The general short-word floor must not inflate the second mora of a
                // long vowel either, or せい / おう would regain a fake second beat.
                if (totalMoras <= SHORT_WORD_MORAS && !secondOfLongVowel) {
                    curr.vowelLength = Math.max(curr.vowelLength, SHORT_WORD_VOWEL_SECONDS);
                }
            }
        }

        if (totalMoras <= SHORT_WORD_MORAS) {
            // A flat contour is what fuses あ+お into "奥"; the wider intonation makes the
            // H→L (or L→H) step between the two morae unmistakable.
            query.intonationScale = SHORT_WORD_INTONATION_SCALE;
            query.speedScale = Math.min(query.speedScale, SHORT_WORD_MAX_SPEED);
        }
        if (isolated) {
            // One kana has no neighbouring mora to lean on: slower, slightly louder and
            // with a full-length vowel it stays a clearly articulated syllable.
            query.speedScale = Math.min(query.speedScale, ISOLATED_MAX_SPEED);
            query.volumeScale = ISOLATED_VOLUME_SCALE;
            // Belt-and-suspenders for the TTS fallback: lift the whole contour a touch so
            // VOICEVOX keeps the lone vowel voiced instead of whispering え.
            query.pitchScale = Math.max(query.pitchScale, ISOLATED_PITCH_SCALE_FLOOR);
        }
        Log.d(TAG, "tune: moras=" + totalMoras + " kana=" + isKana
                + " speed=" + query.speedScale + " intonation=" + query.intonationScale);
    }

    /**
     * Fixes the onset of one mora so a phone speaker cannot swallow it.
     *
     * <p>A devoiced high vowel ({@code "I"}/{@code "U"}) is re-voiced: an isolated kana is
     * read as a deliberate utterance, never as the whispered vowel a sentence may use.
     * Its pitch is also floored at {@link #ISOLATED_PITCH_FLOOR}, so VOICEVOX cannot drop
     * a lone え into the breathy "息だけ" register.
     *
     * <p>The consonant burst is what actually disappears: measured on VOICEVOX Core 0.17.1
     * + 0.vvm, {@code createAudioQueryFromKana("キ'")} sets consonantLength to 0.113 s, for
     * か 0.083 s and for ふ 0.061 s. Stops, affricates and fricatives are stretched to
     * 115-150 ms (the window where /k/, /f/ and /p/ survive a class-D amp ramp), nasals and
     * glides to at least 90 ms. Longer words only get the safe 85 ms floor on the first
     * mora, so きのう / きれい never begin with a clipped き.
     */
    private static void tuneOnset(Mora mora, boolean isolated) {
        if (isolated) {
            if ("I".equals(mora.vowel)) {
                mora.vowel = "i";
            } else if ("U".equals(mora.vowel)) {
                mora.vowel = "u";
            }
            if (mora.pitch <= 0.0) mora.pitch = ISOLATED_PITCH;
            // 5.95 is the breathy-voice floor: anything lower and the vocoder may render
            // え as a whisper with no audible F0 at all.
            if (mora.pitch < ISOLATED_PITCH_FLOOR) mora.pitch = ISOLATED_PITCH_FLOOR;
            mora.vowelLength = Math.max(mora.vowelLength, ISOLATED_VOWEL_SECONDS);
        }

        String consonant = mora.consonant;
        if (consonant == null || consonant.isEmpty()) return;
        Double boxed = mora.consonantLength;
        double length = boxed == null ? 0.0 : boxed.doubleValue();
        if (!(length > 0.0) || Double.isNaN(length) || Double.isInfinite(length)) length = 0.0;
        if (isolated) {
            if (isNasalOnset(consonant)) {
                length = Math.max(length * ISOLATED_NASAL_FACTOR, ISOLATED_NASAL_MIN_SECONDS);
            } else {
                length = Math.min(Math.max(length * ISOLATED_CONSONANT_FACTOR,
                        ISOLATED_CONSONANT_MIN_SECONDS), ISOLATED_CONSONANT_MAX_SECONDS);
            }
        } else {
            length = Math.max(length, WORD_ONSET_MIN_SECONDS);
        }
        mora.consonantLength = length;
    }

    /**
     * Stops, affricates and fricatives: noise bursts that a phone amp ramp can erase.
     * Everything that is not a nasal or a glide is treated as one, so an unexpected
     * consonant still gets the strong stretch instead of the gentle one.
     */
    private static boolean isNasalOnset(String consonant) {
        return "n".equals(consonant) || "ny".equals(consonant) || "m".equals(consonant)
                || "my".equals(consonant) || "w".equals(consonant) || "y".equals(consonant);
    }

    /** Total spoken morae across all accent phrases, pauses excluded. */
    private static int countMoras(AudioQuery query) {
        if (query == null || query.accentPhrases == null) return 0;
        int total = 0;
        for (AccentPhrase phrase : query.accentPhrases) {
            if (phrase == null || phrase.moras == null) continue;
            total += phrase.moras.size();
        }
        return total;
    }

    /**
     * True for the five voiced Japanese vowels. {@code "N"} (ん), {@code "cl"} (っ) and the
     * devoiced upper-case {@code "I"}/{@code "U"} are deliberately excluded: they must not
     * be stretched into a full vowel beat.
     */
    private static boolean isPureVowel(String vowel) {
        return "a".equals(vowel) || "i".equals(vowel) || "u".equals(vowel)
                || "e".equals(vowel) || "o".equals(vowel);
    }

    /**
     * True only for a genuine vowel hiatus (連母音): two adjacent morae whose vowels are
     * distinct sounds that must stay separate beats, as in あお (a+o), あう (a+u),
     * あい (a+i), いえ (i+e), いう (i+u), うえ (u+e) and おい (o+i).
     *
     * <p>Japanese long vowels (長音) are NOT hiatuses and must never be split into two
     * choppy beats:
     * <ul>
     *   <li>same-vowel pairs: aa (おかあさん), ii (いいえ), uu (くうき), ee (おねえさん),
     *       oo (おおきい) — one smooth long vowel;</li>
     *   <li>{@code e+i}: せい in がくせい / せんせい / きれい / えいが is pronounced as a
     *       smooth long ē, never "se - i";</li>
     *   <li>{@code o+u}: おう in ありがとう / おはよう / がっこう / きょう is a smooth
     *       long ō, never "o - u".</li>
     * </ul>
     *
     * <p>Both inputs are normalized to lower case ({@link Locale#ROOT}); anything that is
     * not one of the five voiced vowels (ん {@code "N"}, っ {@code "cl"}, devoiced
     * {@code "I"}/{@code "U"}) disqualifies the pair.
     */
    private static boolean isTrueVowelHiatus(String prevVowel, String currVowel) {
        if (prevVowel == null || currVowel == null) return false;
        String p = prevVowel.toLowerCase(Locale.ROOT);
        String c = currVowel.toLowerCase(Locale.ROOT);
        if (!isPureVowel(p) || !isPureVowel(c)) return false;
        if (p.equals(c)) return false;                    // aa / ii / uu / ee / oo
        if (p.equals("e") && c.equals("i")) return false; // せい → smooth long ē
        if (p.equals("o") && c.equals("u")) return false; // おう → smooth long ō
        return true;
    }

    private static double saneSeconds(double value) {
        if (!(value > 0.0) || Double.isNaN(value) || Double.isInfinite(value) || value > 60.0) return 0.0;
        return value;
    }

    /** Clamps the UI speech rate to the range VOICEVOX can render naturally. */
    public static float clampRate(float rate) {
        if (Float.isNaN(rate) || rate <= 0f) return 0.92f;
        return Math.max(0.5f, Math.min(2.0f, rate));
    }

    private PcmAudio cacheGet(String key) {
        synchronized (cache) {
            return cache.get(key);
        }
    }

    private void cachePut(String key, PcmAudio audio) {
        synchronized (cache) {
            cache.put(key, audio);
        }
    }

    private void cacheClear() {
        synchronized (cache) {
            cache.clear();
        }
    }

    // ------------------------------------------------------------------
    // Persistent disk cache (WAV + karaoke timings)
    // ------------------------------------------------------------------

    private static String memoryKey(String phrase, int rateBucket, boolean isKana, int style,
                                    String persistentKey) {
        if (persistentKey != null) return persistentKey;
        return (isKana ? "K:" : "T:") + "s" + style + ":" + rateBucket + ":" + phrase;
    }

    /**
     * SHA-256 of the exact synthesis inputs. Including the kana/text flag and style id
     * keeps kana and word clips (and future styles) from ever colliding.
     */
    private static String diskKey(String text, int rateBucket, boolean isKana, int style) {
        try {
            MessageDigest digest = MessageDigest.getInstance("SHA-256");
            String raw = text + "|" + rateBucket + "|" + (isKana ? "k" : "t")
                    + "|s" + style;
            byte[] hash = digest.digest(raw.getBytes(StandardCharsets.UTF_8));
            StringBuilder hex = new StringBuilder(hash.length * 2);
            for (byte value : hash) {
                int nibble = value & 0xFF;
                if (nibble < 16) hex.append('0');
                hex.append(Integer.toHexString(nibble));
            }
            return hex.toString();
        } catch (Throwable unavailable) {
            Log.w(TAG, "SHA-256 unavailable; persistent WAV cache disabled", unavailable);
            return null;
        }
    }

    private File diskCacheDir() {
        try {
            Context base = appContext();
            if (base == null) return null;
            File cacheRoot = base.getCacheDir();
            if (cacheRoot == null) return null;
            File dir = new File(cacheRoot, DISK_CACHE_DIR);
            if (!dir.isDirectory() && !dir.mkdirs() && !dir.isDirectory()) return null;
            return dir;
        } catch (Throwable unavailable) {
            return null;
        }
    }

    /** Returns a clip from {@code <hash>.wav}/{@code <hash>.json}, or null on any problem. */
    private PcmAudio diskGet(String key) {
        if (key == null) return null;
        synchronized (diskLock) {
            File dir = null;
            try {
                dir = diskCacheDir();
                if (dir == null) return null;
                File wavFile = new File(dir, key + ".wav");
                if (!wavFile.isFile()) return null;
                File jsonFile = new File(dir, key + ".json");

                byte[] wav = readFile(wavFile, DISK_WAV_MAX_BYTES);
                if (wav == null) return null;
                PcmAudio parsed = parseWav(wav);
                if (parsed.samples.length == 0) return null;

                String timings = null;
                if (jsonFile.isFile()) {
                    byte[] jsonBytes = readFile(jsonFile, DISK_JSON_MAX_BYTES);
                    if (jsonBytes != null) {
                        String candidate = new String(jsonBytes, StandardCharsets.UTF_8).trim();
                        if (candidate.startsWith("[") && candidate.endsWith("]")) timings = candidate;
                    }
                }
                // LRU: refresh the timestamp used by eviction. Metadata failures are
                // irrelevant to playback and must not discard a good clip.
                try {
                    long now = System.currentTimeMillis();
                    wavFile.setLastModified(now);
                    if (timings != null) jsonFile.setLastModified(now);
                } catch (Throwable ignored) {
                }
                return new PcmAudio(parsed.samples, parsed.sampleRate, null, timings);
            } catch (Throwable corrupt) {
                // A partially written entry must be ignored, never allowed to break playback.
                try {
                    if (dir != null) {
                        new File(dir, key + ".wav").delete();
                        new File(dir, key + ".json").delete();
                    }
                } catch (Throwable ignored) {
                }
                Log.w(TAG, "Discarding unreadable WAV cache entry", corrupt);
                return null;
            }
        }
    }

    /** Writes one clip atomically (temp file + rename), then occasionally evicts old files. */
    private void diskPut(String key, PcmAudio audio) {
        if (key == null || audio == null || audio.wav == null || audio.wav.length == 0) return;
        synchronized (diskLock) {
            File dir = diskCacheDir();
            if (dir == null) return;
            try {
                writeAtomic(new File(dir, key + ".wav"), audio.wav);
                File jsonFile = new File(dir, key + ".json");
                String timings = audio.timingsJson;
                if (timings != null && !timings.isEmpty() && timings.length() <= DISK_JSON_MAX_BYTES) {
                    writeAtomic(jsonFile, timings.getBytes(StandardCharsets.UTF_8));
                } else if (jsonFile.exists()) {
                    jsonFile.delete();
                }
                diskWrites++;
                if (diskWrites % DISK_EVICT_EVERY_WRITES == 0) evictDiskCache(dir);
            } catch (Throwable ioFailure) {
                // The disk cache is an optimisation only; synthesis remains authoritative.
                Log.w(TAG, "WAV cache write failed", ioFailure);
            }
        }
    }

    /** Keeps the persistent cache under 24 MB, deleting least-recently-modified files first. */
    private void evictDiskCache(File dir) {
        File[] files = dir.listFiles();
        if (files == null || files.length == 0) return;
        long total = 0L;
        List<File> entries = new ArrayList<File>(files.length);
        long now = System.currentTimeMillis();
        for (File file : files) {
            if (file == null || !file.isFile()) continue;
            String name = file.getName();
            if (name.endsWith(".tmp")) {
                if (now - file.lastModified() > 60000L) file.delete();
                continue;
            }
            if (name.endsWith(".wav") || name.endsWith(".json")) {
                total += file.length();
                entries.add(file);
            }
        }
        if (total <= DISK_CACHE_MAX_BYTES) return;

        Collections.sort(entries, new Comparator<File>() {
            @Override
            public int compare(File left, File right) {
                long a = left.lastModified();
                long b = right.lastModified();
                if (a < b) return -1;
                if (a > b) return 1;
                return left.getName().compareTo(right.getName());
            }
        });
        for (File file : entries) {
            if (total <= DISK_CACHE_MAX_BYTES) break;
            long length = file.length();
            if (file.delete()) total -= length;
        }
    }

    private static void writeAtomic(File target, byte[] data) throws IOException {
        File directory = target.getParentFile();
        if (directory == null) throw new IOException("Cache file has no parent directory");
        File temporary = new File(directory, target.getName() + ".tmp");
        FileOutputStream output = null;
        try {
            output = new FileOutputStream(temporary);
            output.write(data);
            output.getFD().sync();
            output.close();
            output = null;
            if (!temporary.renameTo(target)) {
                if (target.exists() && !target.delete()) {
                    throw new IOException("Cannot replace " + target);
                }
                if (!temporary.renameTo(target)) {
                    throw new IOException("Cannot rename " + temporary);
                }
            }
        } finally {
            if (output != null) {
                try {
                    output.close();
                } catch (IOException ignored) {
                }
            }
            if (temporary.exists()) temporary.delete();
        }
    }

    private static byte[] readFile(File file, int maxBytes) throws IOException {
        long length = file.length();
        if (length <= 0L || length > maxBytes) return null;
        ByteArrayOutputStream output = new ByteArrayOutputStream((int) length);
        try (InputStream input = new FileInputStream(file)) {
            byte[] buffer = new byte[16 * 1024];
            int total = 0;
            int read;
            while ((read = input.read(buffer)) != -1) {
                total += read;
                if (total > maxBytes) return null;
                output.write(buffer, 0, read);
            }
        }
        return output.toByteArray();
    }

    private boolean play(PcmAudio audio, int myGeneration, Callback callback, int id)
            throws InterruptedException {
        if (audio == null || audio.samples.length == 0 || !isCurrent(myGeneration)) return false;
        int rate = audio.sampleRate > 0 ? audio.sampleRate : sampleRate;
        int minBuffer = AudioTrack.getMinBufferSize(
                rate, AudioFormat.CHANNEL_OUT_MONO, AudioFormat.ENCODING_PCM_16BIT);
        if (minBuffer <= 0) minBuffer = Math.max(2048, rate / 2);

        // A streaming AudioTrack discards whatever is still queued when stopped, so a short
        // clip lost its tail. Pad with silence and drain it before releasing the track.
        // The wake lead-in goes in front of the cached buffer (not into it), so RAM and disk
        // copies stay the raw VOICEVOX waveform and every replay gets a fresh amp wake-up.
        short[] speech = prependWakeLeadIn(audio.samples, rate);
        int tail = Math.max(1, TAIL_SILENCE_MS * rate / 1000);
        short[] pcm = new short[speech.length + tail];
        System.arraycopy(speech, 0, pcm, 0, speech.length);

        int bufferBytes = Math.max(minBuffer, Math.min(pcm.length * 2, minBuffer * 4));
        AudioTrack track = new AudioTrack.Builder()
                .setAudioAttributes(new AudioAttributes.Builder()
                        .setUsage(AudioAttributes.USAGE_MEDIA)
                        .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
                        .build())
                .setAudioFormat(new AudioFormat.Builder()
                        .setSampleRate(rate)
                        .setChannelMask(AudioFormat.CHANNEL_OUT_MONO)
                        .setEncoding(AudioFormat.ENCODING_PCM_16BIT)
                        .build())
                .setTransferMode(AudioTrack.MODE_STREAM)
                .setBufferSizeInBytes(bufferBytes)
                .build();
        try {
            if (track.getState() != AudioTrack.STATE_INITIALIZED) return false;
            synchronized (audioLock) {
                if (!isCurrent(myGeneration)) return false;
                activeTrack = track;
                track.play();
            }
            // Playback has just started; hand the karaoke timeline to the WebView. A broken
            // callback must never stop the audio that is already playing.
            if (audio.timingsJson != null && !audio.timingsJson.isEmpty()) {
                try {
                    callback.onTimings(id, audio.timingsJson);
                } catch (Throwable timingFailed) {
                    AppLogger.w("TTS", "timings callback failed id=" + id, timingFailed);
                }
            }

            long limit = SystemClock.elapsedRealtime() + (long) pcm.length * 1000L / rate + 5000L;
            int written = 0;
            while (isCurrent(myGeneration) && written < pcm.length
                    && SystemClock.elapsedRealtime() < limit) {
                int count = track.write(pcm, written,
                        Math.min(WRITE_CHUNK_SHORTS, pcm.length - written),
                        AudioTrack.WRITE_NON_BLOCKING);
                if (count < 0) return false;
                if (count == 0) Thread.sleep(4);
                else written += count;
            }
            if (written < pcm.length) return false;

            long drainLimit = SystemClock.elapsedRealtime() + 3000L;
            while (isCurrent(myGeneration) && SystemClock.elapsedRealtime() < drainLimit) {
                if (track.getPlaybackHeadPosition() >= written) return true;
                Thread.sleep(5);
            }
            return isCurrent(myGeneration) && track.getPlaybackHeadPosition() >= written;
        } catch (RuntimeException error) {
            return false;
        } finally {
            synchronized (audioLock) {
                if (activeTrack == track) activeTrack = null;
            }
            try {
                track.pause();
            } catch (RuntimeException ignored) {
            }
            try {
                track.flush();
            } catch (RuntimeException ignored) {
            }
            try {
                track.stop();
            } catch (RuntimeException ignored) {
            }
            try {
                track.release();
            } catch (RuntimeException ignored) {
            }
        }
    }

    /**
     * Prepends {@link #LEAD_WAKE_MS} of near-silence to one clip: a ±{@link #LEAD_WAKE_LSB}
     * LSB square dither for the first {@link #LEAD_WAKE_DITHER_MS} ms, then clean zero.
     *
     * <p>Android's power-saving class-D speaker amp (and most Bluetooth sinks) stay muted
     * until they see a non-zero sample and then need 80-140 ms to ramp to full gain. Pure
     * digital silence is ignored, so the old 80 ms silent head did not wake anything and
     * the first consonant of an isolated き was clipped away. A ±2 LSB pattern is -84 dBFS
     * — inaudible, yet non-zero — so the hardware is already at full gain when the speech
     * starts 120 ms later, and the trailing 30 ms of zero let it settle before the onset.
     */
    private static short[] prependWakeLeadIn(short[] samples, int sampleRate) {
        int rate = sampleRate > 0 ? sampleRate : OUTPUT_SAMPLE_RATE;
        int lead = Math.max(1, rate * LEAD_WAKE_MS / 1000);
        int dither = Math.min(lead, rate * LEAD_WAKE_DITHER_MS / 1000);
        short[] padded = new short[lead + samples.length];
        for (int i = 0; i < dither; i++) {
            padded[i] = (i & 1) == 0 ? LEAD_WAKE_LSB : (short) -LEAD_WAKE_LSB;
        }
        System.arraycopy(samples, 0, padded, lead, samples.length);
        return padded;
    }

    private boolean isCurrent(int requestGeneration) {
        return !closed && generation.get() == requestGeneration;
    }

    /** Cancels playback immediately and invalidates every in-flight request. */
    private int interrupt() {
        int requestGeneration = generation.incrementAndGet();
        synchronized (audioLock) {
            AudioTrack track = activeTrack;
            if (track != null) {
                try {
                    track.pause();
                } catch (RuntimeException ignored) {
                }
                try {
                    track.flush();
                } catch (RuntimeException ignored) {
                }
            }
        }
        return requestGeneration;
    }

    public void stop() {
        interrupt();
    }

    /** Releases the worker threads and cancels playback. Idempotent. */
    public void release() {
        synchronized (lifecycleLock) {
            if (closed) return;
            closed = true;
            ready = false;
            loading = false;
        }
        interrupt();
        initialized.countDown();
        cacheClear();
        synthExecutor.shutdownNow();
        initExecutor.shutdownNow();
    }

    /** Backwards-compatible alias for {@link #release()}. */
    public void shutdown() {
        release();
    }

    // ------------------------------------------------------------------
    // WAV helpers
    // ------------------------------------------------------------------

    private static int readU16(byte[] data, int offset) {
        return (data[offset] & 0xFF) | ((data[offset + 1] & 0xFF) << 8);
    }

    private static long readU32(byte[] data, int offset) {
        return (readU16(data, offset) | ((long) readU16(data, offset + 2) << 16)) & 0xFFFFFFFFL;
    }

    private static String chunkId(byte[] data, int offset) {
        return new String(new char[]{
                (char) (data[offset] & 0xFF),
                (char) (data[offset + 1] & 0xFF),
                (char) (data[offset + 2] & 0xFF),
                (char) (data[offset + 3] & 0xFF)
        });
    }

    /** Scans RIFF chunks instead of assuming the canonical 44-byte header. */
    private PcmAudio parseWav(byte[] wav) throws IOException {
        if (wav == null || wav.length < 44) throw new IOException("Empty or truncated WAV");
        if (!"RIFF".equals(chunkId(wav, 0)) || !"WAVE".equals(chunkId(wav, 8))) {
            throw new IOException("Response is not a RIFF/WAVE payload");
        }

        int channels = 1;
        int bitsPerSample = 16;
        int rate = OUTPUT_SAMPLE_RATE;
        boolean fmtFound = false;
        int dataOffset = -1;
        int dataLength = 0;

        int position = 12;
        while (position + 8 <= wav.length) {
            String id = chunkId(wav, position);
            long size = readU32(wav, position + 4);
            int body = position + 8;
            if ("fmt ".equals(id)) {
                if (size < 16 || body + 16 > wav.length) throw new IOException("Truncated fmt chunk");
                int format = readU16(wav, body);
                channels = readU16(wav, body + 2);
                rate = (int) readU32(wav, body + 4);
                bitsPerSample = readU16(wav, body + 14);
                if (format != 1 && format != 0xFFFE) {
                    throw new IOException("Unsupported WAV format tag " + format);
                }
                fmtFound = true;
            } else if ("data".equals(id)) {
                dataOffset = body;
                long available = Math.max(0, wav.length - body);
                dataLength = (int) Math.min(size, available);
                break;
            }
            long next = (long) body + size + (size & 1L);
            if (next <= position || next > wav.length) break;
            position = (int) next;
        }

        if (!fmtFound || dataOffset < 0 || dataLength < 2) {
            throw new IOException("WAV is missing the fmt/data chunk");
        }
        if (bitsPerSample != 16) throw new IOException("Unsupported WAV bit depth " + bitsPerSample);
        if (channels < 1) throw new IOException("Invalid WAV channel count " + channels);
        if (rate <= 0) rate = OUTPUT_SAMPLE_RATE;

        int frames = dataLength / (2 * channels);
        short[] samples = new short[frames];
        for (int frame = 0; frame < frames; frame++) {
            int base = dataOffset + frame * 2 * channels;
            int mixed = 0;
            for (int channel = 0; channel < channels; channel++) {
                int low = wav[base + channel * 2] & 0xFF;
                int high = wav[base + channel * 2 + 1] & 0xFF;
                int value = (high << 8) | low;
                if (value >= 0x8000) value -= 0x10000;
                mixed += value;
            }
            samples[frame] = (short) (mixed / channels);
        }
        return new PcmAudio(samples, rate);
    }

    private static final class PcmAudio {
        final short[] samples;
        final int sampleRate;
        /** Karaoke timeline for this chunk, or null when extraction was not possible. */
        final String timingsJson;
        /** Kept only until the clip has been written to the persistent cache. */
        byte[] wav;

        PcmAudio(short[] samples, int sampleRate) {
            this(samples, sampleRate, null, null);
        }

        PcmAudio(short[] samples, int sampleRate, byte[] wav, String timingsJson) {
            this.samples = samples;
            this.sampleRate = sampleRate;
            this.wav = wav;
            this.timingsJson = timingsJson;
        }
    }
}