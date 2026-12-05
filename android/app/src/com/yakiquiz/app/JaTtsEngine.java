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
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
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
import jp.hiroshiba.voicevoxcore.AudioQuery;
import jp.hiroshiba.voicevoxcore.CharacterMeta;
import jp.hiroshiba.voicevoxcore.OnExistingVoiceModelId;
import jp.hiroshiba.voicevoxcore.StyleMeta;
import jp.hiroshiba.voicevoxcore.StyleType;
import jp.hiroshiba.voicevoxcore.blocking.Onnxruntime;
import jp.hiroshiba.voicevoxcore.blocking.OpenJtalk;
import jp.hiroshiba.voicevoxcore.blocking.Synthesizer;
import jp.hiroshiba.voicevoxcore.blocking.VoiceModelFile;

/**
 * Offline Japanese speech synthesis through VOICEVOX Core 0.17.1 + VOICEVOX Nemo.
 *
 * <p>Both the 71 MB voice model ({@code n0.vvm}) and the OpenJTalk dictionary are bundled
 * in the APK and unpacked once into {@code filesDir/tts_v15}. All inference happens on
 * the device; nothing is sent over the network.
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
    }

    /**
     * How long a request waits for the model and dictionary to finish loading. The first
     * launch has to unpack a 71 MB model plus the OpenJTalk dictionary, which takes a few
     * seconds on real hardware; a shorter deadline silently dropped the first taps.
     */
    public static final long INIT_WAIT_MS = 25000L;

    private static final String TAG = "YakiQuizTts";
    private static final String TTS_DIR = "tts_v15";
    private static final String ASSET_VVM = "tts/n0.vvm";
    private static final String ASSET_DICT = "tts/open_jtalk_dic.zip";
    private static final String VVM_NAME = "n0.vvm";
    private static final String DICT_NAME = "open_jtalk_dic";

    /** VOICEVOX Nemo 女声1 (10005; note 10000 is 男声2 in n0.vvm). */
    private static final int NEMO_FEMALE1_STYLE_ID = 10005;
    private static final int OUTPUT_SAMPLE_RATE = 24000;
    private static final int CACHE_LIMIT = 64;
    private static final int TAIL_SILENCE_MS = 100;
    private static final int WRITE_CHUNK_SHORTS = 2048;
    private static final int TEXT_CHUNK_CHARS = 90;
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
    private int styleId = NEMO_FEMALE1_STYLE_ID;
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
            AppLogger.i("TTS", "init: Onnxruntime loaded OK; preparing n0.vvm & OpenJTalk dic");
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

            int chosenStyle = chooseStyleId(built.metas());
            synchronized (lifecycleLock) {
                if (!closed) {
                    synthesizer = built;
                    built = null;
                    styleId = chosenStyle;
                    sampleRate = OUTPUT_SAMPLE_RATE;
                    ready = true;
                }
            }
            if (ready) AppLogger.i("TTS", "init: VOICEVOX ready (style=" + chosenStyle + ", threads=" + threads + ")");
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

    private int chooseStyleId(CharacterMeta[] metas) {
        int nemo = -1;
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
                    if (style.type == StyleType.TALK) {
                        if (firstTalk < 0) firstTalk = style.id;
                        if (style.id == NEMO_FEMALE1_STYLE_ID) {
                            nemo = style.id;
                            Log.i(TAG, "VOICEVOX Nemo style found: character[" + index
                                    + "] name=VOICEVOX Nemo / Female 1 styleId=" + style.id);
                        }
                    }
                }
            }
        }
        if (nemo >= 0) return nemo;
        if (firstTalk >= 0) {
            Log.i(TAG, "VOICEVOX Nemo style 10000 not found, using first TALK style " + firstTalk);
            return firstTalk;
        }
        if (firstAny >= 0) {
            Log.w(TAG, "No TALK style found, falling back to style " + firstAny);
            return firstAny;
        }
        Log.w(TAG, "Voice model reported no styles, falling back to " + NEMO_FEMALE1_STYLE_ID);
        return NEMO_FEMALE1_STYLE_ID;
    }

    // ------------------------------------------------------------------
    // One-time asset extraction
    // ------------------------------------------------------------------

    private void cleanupLegacyStorage() {
        // v1.4 kept its old voice model and dictionaries under files/tts; drop them so an
        // in-place upgrade does not leave ~30 MB of unused files behind.
        File legacy = new File(appContext().getFilesDir(), "tts");
        if (legacy.exists()) {
            deleteRecursively(legacy);
            Log.i(TAG, "Removed obsolete v1.4 TTS files");
        }
    }

    private File ensureVoiceModel() throws IOException {
        File dir = ensureTtsDir();
        File target = new File(dir, VVM_NAME);
        File marker = new File(dir, ".v15.ok");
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
            Log.i(TAG, "Unpacked VOICEVOX Nemo model (" + target.length() + " bytes)");
        } finally {
            if (temporary.exists()) temporary.delete();
        }
        return target;
    }

    private File ensureDictionary() throws IOException {
        File dir = ensureTtsDir();
        File root = new File(dir, DICT_NAME);
        File marker = new File(root, ".v15.ok");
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

                String key = (isKana ? "K:" : "T:") + rateBucket + ":" + phrase;
                PcmAudio audio = cacheGet(key);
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
                }
                if (!isCurrent(myGeneration)) return;
                if (!started) {
                    started = true;
                    callback.onStart(id);
                }
                AppLogger.i("TTS", "play: AudioTrack start sr=" + audio.sampleRate + " samples=" + audio.samples.length);
                if (!play(audio, myGeneration)) {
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
        if (isKana) {
            String aquesTalk = JaG2p.toAquesTalkKana(text);
            if (aquesTalk != null) {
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
            query.prePhonemeLength = 0.08;
            query.postPhonemeLength = 0.16;
        } else {
            query = engine.createAudioQuery(text, style);
            query.speedScale = clampRate(rate);
            query.prePhonemeLength = 0.05;
            query.postPhonemeLength = 0.10;
        }
        query.outputSamplingRate = OUTPUT_SAMPLE_RATE;
        query.outputStereo = false;
        AppLogger.i("TTS", "synth: AudioQuery OK, calling synthesis (style=" + style + ")");

        byte[] wav = engine.synthesis(query, style).interrogativeUpspeak(!isKana).perform();
        AppLogger.i("TTS", "synth: synthesis OK wavBytes=" + (wav == null ? 0 : wav.length));
        return parseWav(wav);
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

    private boolean play(PcmAudio audio, int myGeneration) throws InterruptedException {
        if (audio == null || audio.samples.length == 0 || !isCurrent(myGeneration)) return false;
        int rate = audio.sampleRate > 0 ? audio.sampleRate : sampleRate;
        int minBuffer = AudioTrack.getMinBufferSize(
                rate, AudioFormat.CHANNEL_OUT_MONO, AudioFormat.ENCODING_PCM_16BIT);
        if (minBuffer <= 0) minBuffer = Math.max(2048, rate / 2);

        // A streaming AudioTrack discards whatever is still queued when stopped, so a short
        // clip lost its tail. Pad with silence and drain it before releasing the track.
        int tail = Math.max(1, TAIL_SILENCE_MS * rate / 1000);
        short[] pcm = new short[audio.samples.length + tail];
        System.arraycopy(audio.samples, 0, pcm, 0, audio.samples.length);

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

        PcmAudio(short[] samples, int sampleRate) {
            this.samples = samples;
            this.sampleRate = sampleRate;
        }
    }
}