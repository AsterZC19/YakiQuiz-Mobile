import Foundation
import AVFoundation
import CryptoKit
import voicevox_core

/// One synthesized clip: WAV bytes plus the optional karaoke timeline for that clip.
private struct TtsCachedClip {
    let wav: Data
    let timings: String?
}

/// Dedicated serial worker backed by Foundation.Thread with an 8 MB stack.
/// iOS GCD worker threads only provide 512 KB stack, which can overflow during
/// VOICEVOX Core + OpenJTalk + ONNX Runtime neural inference.
private final class HighStackWorker {
    private let cond = NSCondition()
    private var queue: [() -> Void] = []
    private var stopped = false
    private var thread: Thread?

    init(name: String, stackBytes: Int = 8 * 1024 * 1024) {
        let t = Thread { [weak self] in
            self?.runLoop()
        }
        t.name = name
        t.stackSize = stackBytes
        t.qualityOfService = .userInitiated
        self.thread = t
        t.start()
    }

    func async(_ work: @escaping () -> Void) {
        cond.lock()
        if !stopped {
            queue.append(work)
            cond.signal()
        }
        cond.unlock()
    }

    func stop() {
        cond.lock()
        stopped = true
        queue.removeAll()
        cond.broadcast()
        cond.unlock()
    }

    private func runLoop() {
        while true {
            var task: (() -> Void)?
            cond.lock()
            while queue.isEmpty && !stopped {
                cond.wait()
            }
            if stopped {
                cond.unlock()
                return
            }
            task = queue.removeFirst()
            cond.unlock()

            autoreleasepool {
                task?()
            }
        }
    }
}

/// Offline Japanese TTS Engine powered by VOICEVOX Core 0.17.1 + VOICEVOX 四国めたん (0.vvm),
/// with automatic fallback to iOS AVSpeechSynthesizer (ja-JP).
final class JaTtsEngine: NSObject, AVAudioPlayerDelegate, AVSpeechSynthesizerDelegate {
    static let initWaitMs = 25000

    private let worker = HighStackWorker(name: "com.yakiquiz.voicevox.worker", stackBytes: 8 * 1024 * 1024)
    private let stateLock = NSLock()
    private let playCond = NSCondition()
    private var playFinished = true

    private var ort: OpaquePointer?
    private var openJtalk: OpaquePointer?
    private var synthesizer: OpaquePointer?
    /// VOICEVOX 四国めたん ノーマル (style 2), matching the Android v3.0.8 build.
    private var styleId: VoicevoxStyleId = 2

    private var _state: String = "idle"
    private var _ready: Bool = false
    private var _loading: Bool = false

    private var generation: Int = 0
    private var activePlayer: AVAudioPlayer?

    // 64-entry RAM cache for synthesized WAV bytes + timings (worker thread only)
    private var cache: [String: TtsCachedClip] = [:]
    private var cacheOrder: [String] = []
    private let cacheMax = 64

    // Learner-clarity tuning, mirroring Android v3.0.8 (0.vvm / 四国めたん style 2).
    private static let shortWordMoras = 4
    private static let shortWordVowelSeconds = 0.140
    private static let hiatusPrevVowelSeconds = 0.155
    private static let hiatusCurrVowelSeconds = 0.165
    private static let shortWordIntonationScale = 1.16
    private static let shortWordMaxSpeed = 0.90

    // Persistent disk cache (Caches/tts_wav_cache_v4; worker thread only).
    // v4 stops splitting Japanese long vowels (chouon): v3 clips rendered sei as two
    // choppy beats "se - i" and ou as "o - u", so they must never be replayed.
    private let diskCacheFolder = "tts_wav_cache_v4"
    private let diskCacheMaxBytes: Int64 = 24 * 1024 * 1024
    private let diskEvictEveryWrites = 20
    private let diskWavMaxBytes = 8 * 1024 * 1024
    private let diskJsonMaxBytes = 512 * 1024
    private var diskWriteCount = 0

    // iOS system fallback synthesizer (main thread only)
    private let sysSynth = AVSpeechSynthesizer()
    private var sysCallback: ((String, Bool) -> Void)?
    private var sysUtteranceId: String?

    var onStateChanged: (() -> Void)?

    override init() {
        super.init()
        sysSynth.delegate = self
    }

    var isReady: Bool {
        stateLock.lock(); defer { stateLock.unlock() }
        return _ready
    }

    var isLoading: Bool {
        stateLock.lock(); defer { stateLock.unlock() }
        return _loading
    }

    var statusText: String {
        stateLock.lock(); defer { stateLock.unlock() }
        return _state
    }

    var hasSystemJapanese: Bool {
        AVSpeechSynthesisVoice(language: "ja-JP") != nil
    }

    func warmUp() {
        stateLock.lock()
        if _ready || _loading {
            stateLock.unlock()
            return
        }
        _loading = true
        _state = "loading"
        stateLock.unlock()
        onStateChanged?()

        worker.async { [weak self] in
            self?.initializeCore()
        }
    }

    private func initializeCore() {
        configureAudioSession()
        removeLegacyDiskCaches()

        guard let resURL = Bundle.main.resourceURL else {
            markFailed("bundle_missing")
            return
        }
        let ttsDir = resURL.appendingPathComponent("tts", isDirectory: true)
        let vvmURL = ttsDir.appendingPathComponent("0.vvm")
        let dicDir = resolveOpenJtalkDir(ttsDir.appendingPathComponent("open_jtalk_dic", isDirectory: true))

        guard FileManager.default.fileExists(atPath: vvmURL.path),
              let dicPath = dicDir?.path else {
            markFailed("assets_missing")
            return
        }

        // 1. Initialize linked ONNX Runtime (iOS uses VOICEVOX_LINK_ONNXRUNTIME -> init_once)
        var ortPtr: OpaquePointer?
        let ortRes = voicevox_onnxruntime_init_once(&ortPtr)
        guard ortRes == VoicevoxResultCode(0), let ortValid = ortPtr else {
            markFailed("ort_init_\(ortRes)")
            return
        }
        self.ort = ortValid

        // 2. OpenJTalk dictionary
        var ojtPtr: OpaquePointer?
        let ojtRes = dicPath.withCString { cPath in
            voicevox_open_jtalk_rc_new(cPath, &ojtPtr)
        }
        guard ojtRes == VoicevoxResultCode(0), let ojtValid = ojtPtr else {
            markFailed("openjtalk_\(ojtRes)")
            return
        }
        self.openJtalk = ojtValid

        // 3. Synthesizer (CPU, 2 threads to stay fast & memory-safe on iOS)
        var initOpts = voicevox_make_default_initialize_options()
        initOpts.acceleration_mode = VoicevoxAccelerationMode(1) // CPU
        initOpts.cpu_num_threads = 2

        var synthPtr: OpaquePointer?
        let synthRes = voicevox_synthesizer_new(ortValid, ojtValid, initOpts, &synthPtr)
        guard synthRes == VoicevoxResultCode(0), let synthValid = synthPtr else {
            markFailed("synth_\(synthRes)")
            return
        }
        self.synthesizer = synthValid

        // 4. Load the VOICEVOX 四国めたん voice model (0.vvm)
        var vvmPtr: OpaquePointer?
        let openRes = vvmURL.path.withCString { cPath in
            voicevox_voice_model_file_open(cPath, &vvmPtr)
        }
        guard openRes == VoicevoxResultCode(0), let vvmValid = vvmPtr else {
            markFailed("vvm_open_\(openRes)")
            return
        }
        defer { voicevox_voice_model_file_delete(vvmValid) }

        var loadOpts = voicevox_make_default_load_voice_model_options()
        loadOpts.on_existing = VoicevoxOnExistingVoiceModelId(2) // SKIP
        let loadRes = voicevox_synthesizer_load_voice_model(synthValid, vvmValid, loadOpts)
        guard loadRes == VoicevoxResultCode(0) else {
            markFailed("vvm_load_\(loadRes)")
            return
        }

        // 5. Resolve 四国めたん ノーマル (style 2), matching the Android v3.0.8 build
        self.styleId = resolvePreferredStyleId(synthValid)

        stateLock.lock()
        _ready = true
        _loading = false
        _state = "ready"
        stateLock.unlock()
        onStateChanged?()
    }

    private func resolveOpenJtalkDir(_ base: URL) -> URL? {
        let fm = FileManager.default
        if fm.fileExists(atPath: base.appendingPathComponent("sys.dic").path) {
            return base
        }
        if let children = try? fm.contentsOfDirectory(at: base, includingPropertiesForKeys: nil) {
            for child in children {
                if fm.fileExists(atPath: child.appendingPathComponent("sys.dic").path) {
                    return child
                }
            }
        }
        return nil
    }

    /// Picks 四国めたん ノーマル (style 2) out of the loaded model's metas.
    ///
    /// VOICEVOX 0.17 lists both the real-time synthesis style (`talk`) and its streaming
    /// variant (`streaming_talk`); either id 2 is the same ノーマル voice. Anything else is
    /// only a fallback, because 0.vvm is the only voice model the bundle ships.
    private func resolvePreferredStyleId(_ synth: OpaquePointer) -> VoicevoxStyleId {
        let fallback: VoicevoxStyleId = 2
        guard let cJson = voicevox_synthesizer_create_metas_json(synth) else { return fallback }
        defer { voicevox_json_free(cJson) }
        let jsonStr = String(cString: cJson)
        guard let data = jsonStr.data(using: .utf8),
              let arr = try? JSONSerialization.jsonObject(with: data) as? [[String: Any]] else {
            return fallback
        }

        var firstMetan: VoicevoxStyleId?
        var firstUsable: VoicevoxStyleId?
        for ch in arr {
            let speakerName = (ch["name"] as? String) ?? ""
            guard let styles = ch["styles"] as? [[String: Any]] else { continue }
            for st in styles {
                guard let idNum = st["id"] as? NSNumber else { continue }
                let id = VoicevoxStyleId(idNum.uint32Value)
                let type = (st["type"] as? String) ?? "talk"
                guard type == "talk" || type == "streaming_talk" else { continue }
                if firstUsable == nil { firstUsable = id }
                if id == fallback { return id }
                if speakerName.contains("四国めたん") || speakerName.contains("めたん") {
                    if (st["name"] as? String) == "ノーマル" { return id }
                    if firstMetan == nil { firstMetan = id }
                }
            }
        }
        return firstMetan ?? firstUsable ?? fallback
    }

    private func markFailed(_ reason: String) {
        stateLock.lock()
        _ready = false
        _loading = false
        _state = "err:\(reason)"
        stateLock.unlock()
        onStateChanged?()
    }

    private func configureAudioSession() {
        let session = AVAudioSession.sharedInstance()
        try? session.setCategory(.playback, mode: .default, options: [.mixWithOthers])
        try? session.setActive(true)
    }

    private func signalPlayFinished() {
        playCond.lock()
        playFinished = true
        playCond.broadcast()
        playCond.unlock()
    }

    func stop() {
        stateLock.lock()
        generation &+= 1
        stateLock.unlock()

        signalPlayFinished()

        DispatchQueue.main.async { [weak self] in
            guard let self else { return }
            self.activePlayer?.stop()
            self.activePlayer = nil
            if self.sysSynth.isSpeaking {
                self.sysSynth.stopSpeaking(at: .immediate)
            }
        }
    }

    func speak(text: String, rate: Double, isKana: Bool, id: String,
               onTimings: ((String, String) -> Void)? = nil,
               completion: @escaping (String, Bool) -> Void) {
        let cleaned = JaG2p.cleanJapanese(text)
        guard !cleaned.isEmpty else {
            DispatchQueue.main.async { completion(id, false) }
            return
        }
        let clampedRate = max(0.5, min(2.0, rate))

        stateLock.lock()
        generation &+= 1
        let myGen = generation
        let ready = _ready
        let loading = _loading
        stateLock.unlock()

        signalPlayFinished()

        DispatchQueue.main.async { [weak self] in
            guard let self else { return }
            self.activePlayer?.stop()
            self.activePlayer = nil
            if self.sysSynth.isSpeaking {
                self.sysSynth.stopSpeaking(at: .immediate)
            }
        }

        if !ready && !loading {
            speakSystemFallback(cleaned: cleaned, rate: clampedRate, id: id, completion: completion)
            return
        }

        worker.async { [weak self] in
            guard let self else { return }
            guard self.isCurrent(myGen) else {
                DispatchQueue.main.async { completion(id, false) }
                return
            }
            if !self.isReady {
                self.speakSystemFallback(cleaned: cleaned, rate: clampedRate, id: id, completion: completion)
                return
            }
            let ok = self.synthesizeAndPlay(cleaned: cleaned, rate: clampedRate, isKana: isKana,
                                            id: id, gen: myGen, onTimings: onTimings)
            if !ok && self.isCurrent(myGen) {
                self.speakSystemFallback(cleaned: cleaned, rate: clampedRate, id: id, completion: completion)
                return
            }
            DispatchQueue.main.async { completion(id, ok) }
        }
    }

    private func isCurrent(_ gen: Int) -> Bool {
        stateLock.lock(); defer { stateLock.unlock() }
        return generation == gen
    }

    private func synthesizeAndPlay(cleaned: String, rate: Double, isKana: Bool, id: String, gen: Int,
                                   onTimings: ((String, String) -> Void)?) -> Bool {
        guard let synth = synthesizer else { return false }
        let rateBucket = Int((rate * 20.0).rounded())
        let singleMora = isKana || (JaG2p.toAquesTalkKana(cleaned) != nil)

        if singleMora {
            let key = "K:\(rateBucket):\(cleaned)"
            let diskKey = persistentCacheKey(text: cleaned, rateBucket: rateBucket, isKana: true)
            guard let clip = cachedOrSynth(key: key, diskKey: diskKey, synth: synth, chunk: cleaned,
                                           rate: rate, isKana: true) else {
                return false
            }
            return playWavSync(clip.wav, timings: clip.timings, id: id, gen: gen, onTimings: onTimings)
        }

        let chunks = JaG2p.splitChunks(cleaned, maxChars: 90)
        guard !chunks.isEmpty else { return false }

        for chunk in chunks {
            if !isCurrent(gen) { return false }
            let chunkSingle = JaG2p.toAquesTalkKana(chunk) != nil
            let key = (chunkSingle ? "K:" : "T:") + "\(rateBucket):\(chunk)"
            let diskKey = persistentCacheKey(text: chunk, rateBucket: rateBucket, isKana: chunkSingle)
            guard let clip = cachedOrSynth(key: key, diskKey: diskKey, synth: synth, chunk: chunk,
                                           rate: rate, isKana: chunkSingle) else {
                return false
            }
            if !playWavSync(clip.wav, timings: clip.timings, id: id, gen: gen, onTimings: onTimings) {
                return false
            }
        }
        return isCurrent(gen)
    }

    private func cachedOrSynth(key: String, diskKey: String, synth: OpaquePointer, chunk: String,
                               rate: Double, isKana: Bool) -> TtsCachedClip? {
        // 1. RAM cache.
        if let hit = cache[key] { return hit }

        // 2. Persistent disk cache from an earlier app run.
        if let disk = loadDiskClip(diskKey) {
            storeInMemory(key: key, clip: disk)
            return disk
        }

        // 3. Synthesize, then publish to both caches.
        var queryJsonPtr: UnsafeMutablePointer<CChar>?
        var res = VoicevoxResultCode(-1)

        if isKana, let aqt = JaG2p.toAquesTalkKana(chunk) {
            res = aqt.withCString { cKana in
                voicevox_synthesizer_create_audio_query_from_kana(synth, cKana, styleId, &queryJsonPtr)
            }
        }
        if res != VoicevoxResultCode(0) || queryJsonPtr == nil {
            if let p = queryJsonPtr { voicevox_json_free(p); queryJsonPtr = nil }
            res = chunk.withCString { cText in
                voicevox_synthesizer_create_audio_query(synth, cText, styleId, &queryJsonPtr)
            }
        }
        guard res == VoicevoxResultCode(0), let rawQueryPtr = queryJsonPtr else { return nil }
        let rawQuery = String(cString: rawQueryPtr)
        voicevox_json_free(rawQueryPtr)

        let tuned = tuneAudioQuery(rawQuery, rate: rate, isKana: isKana)
        let tunedQuery = tuned.json

        var synthOpts = voicevox_make_default_synthesis_options()
        synthOpts.enable_interrogative_upspeak = !isKana

        var wavLen: UInt = 0
        var wavPtr: UnsafeMutablePointer<UInt8>?
        let sRes = tunedQuery.withCString { cJson in
            voicevox_synthesizer_synthesis(synth, cJson, styleId, synthOpts, &wavLen, &wavPtr)
        }
        guard sRes == VoicevoxResultCode(0), let validWav = wavPtr, wavLen > 44 else {
            if let p = wavPtr { voicevox_wav_free(p) }
            return nil
        }
        let data = Data(bytes: validWav, count: Int(wavLen))
        voicevox_wav_free(validWav)

        let clip = TtsCachedClip(wav: data, timings: tuned.timings)
        storeInMemory(key: key, clip: clip)
        writeDiskClip(diskKey, clip: clip)
        return clip
    }

    private func storeInMemory(key: String, clip: TtsCachedClip) {
        if cache[key] == nil {
            cacheOrder.append(key)
        }
        cache[key] = clip
        while cacheOrder.count > cacheMax {
            let old = cacheOrder.removeFirst()
            cache.removeValue(forKey: old)
        }
    }

    private func tuneAudioQuery(_ json: String, rate: Double, isKana: Bool) -> (json: String, timings: String?) {
        guard let data = json.data(using: .utf8),
              var obj = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any] else {
            return (json, nil)
        }
        obj["speedScale"] = isKana ? min(rate, 0.90) : rate
        obj["volumeScale"] = 1.15
        obj["prePhonemeLength"] = isKana ? 0.12 : 0.06
        obj["postPhonemeLength"] = isKana ? 0.22 : 0.12
        obj["outputSamplingRate"] = 24000
        obj["outputStereo"] = false

        // Short words and 連母音 need a slower, wider reading (Android v3.0.8 parity).
        applyLearnerClarityTuning(to: &obj)

        // Prevent single-kana vowels (e.g. あ/い/う/え/お) from being synthesized as clipped breathy gasps
        if isKana, var phrases = obj["accent_phrases"] as? [[String: Any]] {
            for pi in phrases.indices {
                if var moras = phrases[pi]["moras"] as? [[String: Any]] {
                    for mi in moras.indices {
                        let vLen = (moras[mi]["vowel_length"] as? NSNumber)?.doubleValue ?? 0.0
                        if vLen < 0.28 {
                            moras[mi]["vowel_length"] = 0.28
                        }
                        let pitch = (moras[mi]["pitch"] as? NSNumber)?.doubleValue ?? 0.0
                        if pitch < 5.3 {
                            moras[mi]["pitch"] = 5.75
                        }
                    }
                    phrases[pi]["moras"] = moras
                }
            }
            obj["accent_phrases"] = phrases
        }

        // Built from the already-tuned query, so it mirrors the clamps above exactly.
        let timings = Self.extractTimings(from: obj)
        guard let out = try? JSONSerialization.data(withJSONObject: obj),
              let str = String(data: out, encoding: .utf8) else {
            return (json, nil)
        }
        return (str, timings)
    }

    /// Mirrors Android v3.0.8 `tuneQueryForLearnerClarity` for short words.
    ///
    /// The hard case is 連母音: with the default ~0.09 s morae the vocoder slides /a/
    /// straight into /o/, so あお (青) comes out as the single Chinese diphthong "奥".
    /// Giving both morae a full Japanese mora beat keeps them two separate sounds, and
    /// for words of at most four morae a wider pitch step plus a slightly slower reading
    /// makes the accent kernel audible instead of flat. Only the query is changed; the
    /// karaoke timings are extracted from the tuned values below, so they still match.
    ///
    /// Japanese long vowels (chouon) are the deliberate exception: same-vowel pairs
    /// (aa/ii/uu/ee/oo), e+i (sei in gakusei / sensei / kirei) and o+u (ou in arigatou /
    /// ohayou / gakkou) are single smooth long vowels, so `isTrueVowelHiatus` excludes
    /// them from both the two-beat stretch and the short-word vowel floor.
    private func applyLearnerClarityTuning(to obj: inout [String: Any]) {
        guard var phrases = obj["accent_phrases"] as? [[String: Any]] else { return }

        var moraCount = 0
        for phrase in phrases {
            if let moras = phrase["moras"] as? [[String: Any]] {
                moraCount += moras.count
            }
        }
        guard moraCount > 0 else { return }
        let isShortWord = moraCount <= Self.shortWordMoras

        for phraseIndex in phrases.indices {
            guard var moras = phrases[phraseIndex]["moras"] as? [[String: Any]] else { continue }
            for moraIndex in moras.indices {
                guard Self.isPureVowel(moras[moraIndex]["vowel"] as? String) else { continue }

                // A bare vowel right after another mora is either a genuine hiatus
                // (ao, au, ai, ie) or the second half of a Japanese long vowel (chouon:
                // aa/ii/uu/ee/oo, e+i as in sei, o+u as in ou). Only a true hiatus gets
                // the two-beat stretch; a long vowel stays one smooth sound, so gakusei
                // flows as gaku-see, never as choppy "se - i".
                var secondOfLongVowel = false
                if moraIndex > 0 {
                    let consonant = (moras[moraIndex]["consonant"] as? String) ?? ""
                    if consonant.isEmpty {
                        let prevVowel = moras[moraIndex - 1]["vowel"] as? String
                        let currVowel = moras[moraIndex]["vowel"] as? String
                        if Self.isTrueVowelHiatus(prevVowel, currVowel) {
                            // A bare vowel right after another mora must never glide into it.
                            var previous = moras[moraIndex - 1]
                            if Self.finiteDouble(previous["vowel_length"]) < Self.hiatusPrevVowelSeconds {
                                previous["vowel_length"] = Self.hiatusPrevVowelSeconds
                                moras[moraIndex - 1] = previous
                            }
                            if Self.finiteDouble(moras[moraIndex]["vowel_length"]) < Self.hiatusCurrVowelSeconds {
                                moras[moraIndex]["vowel_length"] = Self.hiatusCurrVowelSeconds
                            }
                        } else if Self.isPureVowel(prevVowel) {
                            secondOfLongVowel = true
                        }
                    }
                }

                // The short-word floor must not inflate the second mora of a long vowel
                // either, or sei / ou would regain a fake second beat.
                if isShortWord, !secondOfLongVowel,
                   Self.finiteDouble(moras[moraIndex]["vowel_length"]) < Self.shortWordVowelSeconds {
                    moras[moraIndex]["vowel_length"] = Self.shortWordVowelSeconds
                }
            }
            phrases[phraseIndex]["moras"] = moras
        }
        obj["accent_phrases"] = phrases

        if isShortWord {
            obj["intonationScale"] = Self.shortWordIntonationScale
            let speed = Self.finiteDouble(obj["speedScale"])
            obj["speedScale"] = min(speed > 0 ? speed : 1.0, Self.shortWordMaxSpeed)
        }
    }

    /// The five voiced Japanese vowels. `N` (ん), `cl` (っ) and the devoiced upper-case
    /// `I`/`U` are deliberately excluded: they must not be stretched into a full beat.
    private static func isPureVowel(_ vowel: String?) -> Bool {
        guard let vowel = vowel else { return false }
        return vowel == "a" || vowel == "i" || vowel == "u" || vowel == "e" || vowel == "o"
    }

    /// True only for a genuine vowel hiatus (renboin): two adjacent morae whose vowels
    /// are distinct sounds that must stay separate beats (ao a+o, au a+u, ai a+i,
    /// ie i+e, iu i+u, ue u+e, oi o+i). Mirrors Android `isTrueVowelHiatus`.
    ///
    /// Japanese long vowels (chouon) are NOT hiatuses and must never be split into two
    /// choppy beats: same-vowel pairs (aa okaasan, ii iie, uu kuuki, ee oneesan,
    /// oo ookii), e+i (sei in gakusei / sensei / kirei -> smooth long ee) and o+u
    /// (ou in arigatou / ohayou / gakkou -> smooth long oo). Both inputs are lowercased;
    /// anything that is not one of the five voiced vowels disqualifies the pair.
    private static func isTrueVowelHiatus(_ prevVowel: String?, _ currVowel: String?) -> Bool {
        guard let prevVowel = prevVowel, let currVowel = currVowel else { return false }
        let p = prevVowel.lowercased()
        let c = currVowel.lowercased()
        guard isPureVowel(p), isPureVowel(c) else { return false }
        if p == c { return false }                    // aa / ii / uu / ee / oo
        if p == "e" && c == "i" { return false }      // sei -> smooth long ee
        if p == "o" && c == "u" { return false }      // ou -> smooth long oo
        return true
    }

    private static func finiteDouble(_ value: Any?) -> Double {
        guard let number = value as? NSNumber else { return 0.0 }
        let doubleValue = number.doubleValue
        return doubleValue.isFinite ? doubleValue : 0.0
    }

    /// Extracts `[{"t","s","e"}, …]` from a tuned AudioQuery dictionary. Never throws.
    private static func extractTimings(from obj: [String: Any]) -> String? {
        guard let phrases = obj["accent_phrases"] as? [[String: Any]] else { return nil }
        let rawScale = (obj["speedScale"] as? NSNumber)?.doubleValue ?? 1.0
        let scale = (rawScale.isFinite && rawScale > 0) ? rawScale : 1.0
        let rawPre = (obj["prePhonemeLength"] as? NSNumber)?.doubleValue ?? 0.0
        let pre = (rawPre.isFinite && rawPre > 0) ? min(rawPre, 60.0) : 0.0
        var cursorMs = (pre / scale) * 1000.0
        var entries: [[String: Any]] = []

        for phrase in phrases {
            guard let moras = phrase["moras"] as? [[String: Any]] else { continue }
            for mora in moras {
                let text = (mora["text"] as? String) ?? ""
                let rawConsonant = (mora["consonant_length"] as? NSNumber)?.doubleValue ?? 0.0
                let rawVowel = (mora["vowel_length"] as? NSNumber)?.doubleValue ?? 0.0
                let consonant = (rawConsonant.isFinite && rawConsonant > 0) ? rawConsonant : 0.0
                let vowel = (rawVowel.isFinite && rawVowel > 0) ? rawVowel : 0.0
                let durationMs = ((consonant + vowel) / scale) * 1000.0
                let safeDuration = durationMs.isFinite ? max(0.0, durationMs) : 0.0
                entries.append([
                    "t": text,
                    "s": timingMilliseconds(cursorMs),
                    "e": timingMilliseconds(cursorMs + safeDuration)
                ])
                cursorMs += safeDuration
            }
            if let pause = phrase["pause_mora"] as? [String: Any] {
                let rawPause = (pause["vowel_length"] as? NSNumber)?.doubleValue ?? 0.0
                if rawPause.isFinite && rawPause > 0 {
                    cursorMs += (rawPause / scale) * 1000.0
                }
            }
        }

        guard !entries.isEmpty,
              let data = try? JSONSerialization.data(withJSONObject: entries, options: []),
              let json = String(data: data, encoding: .utf8) else {
            return nil
        }
        return json
    }

    private static func timingMilliseconds(_ value: Double) -> Int {
        guard value.isFinite else { return 0 }
        let clamped = max(0.0, min(value, 86_400_000.0))
        return Int(clamped.rounded())
    }

    // MARK: - Persistent WAV + timings cache

    /// Deletes WAV caches written by older builds, whose voice model and tuning differ.
    private func removeLegacyDiskCaches() {
        let fm = FileManager.default
        guard let base = fm.urls(for: .cachesDirectory, in: .userDomainMask).first else { return }
        // v3 clips split Japanese long vowels (sei -> "se - i", ou -> "o - u"), so v4
        // must regenerate them instead of replaying them.
        for legacy in ["tts_wav_cache_v1", "tts_wav_cache_v2", "tts_wav_cache_v3"] {
            let dir = base.appendingPathComponent(legacy, isDirectory: true)
            guard fm.fileExists(atPath: dir.path) else { continue }
            try? fm.removeItem(at: dir)
        }
    }

    private var diskCacheDirectory: URL? {
        let fm = FileManager.default
        guard let base = fm.urls(for: .cachesDirectory, in: .userDomainMask).first else { return nil }
        let dir = base.appendingPathComponent(diskCacheFolder, isDirectory: true)
        if !fm.fileExists(atPath: dir.path) {
            do {
                try fm.createDirectory(at: dir, withIntermediateDirectories: true, attributes: nil)
            } catch {
                return nil
            }
        }
        return dir
    }

    /// SHA-256 of the synthesis inputs, matching the Android cache-key layout.
    private func persistentCacheKey(text: String, rateBucket: Int, isKana: Bool) -> String {
        let raw = text + "|" + String(rateBucket) + "|" + (isKana ? "k" : "t")
            + "|s" + String(styleId)
        let digest = SHA256.hash(data: Data(raw.utf8))
        return digest.map { byte -> String in
            let hex = String(byte, radix: 16)
            return hex.count == 1 ? "0" + hex : hex
        }.joined()
    }

    private func loadDiskClip(_ key: String) -> TtsCachedClip? {
        guard let dir = diskCacheDirectory else { return nil }
        let fm = FileManager.default
        let wavURL = dir.appendingPathComponent(key + ".wav")
        guard let wav = try? Data(contentsOf: wavURL),
              wav.count > 44, wav.count <= diskWavMaxBytes,
              wav.starts(with: Data("RIFF".utf8)) else {
            return nil
        }

        var timings: String?
        let jsonURL = dir.appendingPathComponent(key + ".json")
        if let jsonData = try? Data(contentsOf: jsonURL),
           jsonData.count > 2, jsonData.count <= diskJsonMaxBytes,
           let text = String(data: jsonData, encoding: .utf8) {
            let trimmed = text.trimmingCharacters(in: .whitespacesAndNewlines)
            if trimmed.hasPrefix("[") && trimmed.hasSuffix("]") {
                timings = trimmed
            }
        }

        // LRU: a read refreshes the modification date used by eviction.
        let now = Date()
        try? fm.setAttributes([.modificationDate: now], ofItemAtPath: wavURL.path)
        if timings != nil {
            try? fm.setAttributes([.modificationDate: now], ofItemAtPath: jsonURL.path)
        }
        return TtsCachedClip(wav: wav, timings: timings)
    }

    private func writeDiskClip(_ key: String, clip: TtsCachedClip) {
        guard let dir = diskCacheDirectory else { return }
        let wavURL = dir.appendingPathComponent(key + ".wav")
        let jsonURL = dir.appendingPathComponent(key + ".json")
        do {
            // Data.write(options: .atomic) writes a sibling temporary file and renames it.
            try clip.wav.write(to: wavURL, options: .atomic)
            if let timings = clip.timings, !timings.isEmpty,
               timings.utf8.count <= diskJsonMaxBytes {
                try Data(timings.utf8).write(to: jsonURL, options: .atomic)
            } else {
                try? FileManager.default.removeItem(at: jsonURL)
            }
            diskWriteCount += 1
            if diskWriteCount % diskEvictEveryWrites == 0 {
                evictDiskCacheIfNeeded(in: dir)
            }
        } catch {
            // The disk cache is an optimisation only; synthesis remains authoritative.
        }
    }

    /// Evicts least-recently-used WAV/JSON pairs until the folder is back under 24 MB.
    private func evictDiskCacheIfNeeded(in dir: URL) {
        let fm = FileManager.default
        let keys: Set<URLResourceKey> = [.fileSizeKey, .contentModificationDateKey, .isRegularFileKey]
        guard let files = try? fm.contentsOfDirectory(at: dir,
                                                      includingPropertiesForKeys: Array(keys),
                                                      options: [.skipsHiddenFiles]) else {
            return
        }
        var entries: [(url: URL, bytes: Int64, modified: Date)] = []
        var total: Int64 = 0
        for file in files {
            let ext = file.pathExtension.lowercased()
            guard ext == "wav" || ext == "json" else { continue }
            guard let values = try? file.resourceValues(forKeys: keys),
                  values.isRegularFile == true else { continue }
            let bytes = Int64(values.fileSize ?? 0)
            total += bytes
            entries.append((url: file, bytes: bytes, modified: values.contentModificationDate ?? .distantPast))
        }
        guard total > diskCacheMaxBytes else { return }
        entries.sort { $0.modified < $1.modified }
        for entry in entries {
            if total <= diskCacheMaxBytes { break }
            if (try? fm.removeItem(at: entry.url)) != nil {
                total -= entry.bytes
            }
        }
    }

    /// Starts AVAudioPlayer on the Main RunLoop and waits safely via NSCondition (zero DispatchSemaphore traps).
    private func playWavSync(_ wav: Data, timings: String?, id: String, gen: Int,
                             onTimings: ((String, String) -> Void)?) -> Bool {
        guard isCurrent(gen) else { return false }

        playCond.lock()
        playFinished = false
        playCond.unlock()

        DispatchQueue.main.async { [weak self] in
            guard let self else { return }
            guard self.isCurrent(gen) else {
                self.signalPlayFinished()
                return
            }
            self.configureAudioSession()
            do {
                let player = try AVAudioPlayer(data: wav)
                player.delegate = self
                self.activePlayer = player
                player.prepareToPlay()
                if !player.play() {
                    self.activePlayer = nil
                    self.signalPlayFinished()
                } else if let timings, let onTimings {
                    // Already on the main thread, immediately after play() starts.
                    onTimings(id, timings)
                }
            } catch {
                self.activePlayer = nil
                self.signalPlayFinished()
            }
        }

        let deadline = Date().addingTimeInterval(60.0)
        playCond.lock()
        while !playFinished && isCurrent(gen) {
            if !playCond.wait(until: deadline) {
                break
            }
        }
        playCond.unlock()
        return isCurrent(gen)
    }

    func audioPlayerDidFinishPlaying(_ player: AVAudioPlayer, successfully flag: Bool) {
        if activePlayer === player {
            activePlayer = nil
        }
        signalPlayFinished()
    }

    func audioPlayerDecodeErrorDidOccur(_ player: AVAudioPlayer, error: Error?) {
        audioPlayerDidFinishPlaying(player, successfully: false)
    }

    // MARK: - iOS AVSpeechSynthesizer Fallback
    private func speakSystemFallback(cleaned: String, rate: Double, id: String, completion: @escaping (String, Bool) -> Void) {
        DispatchQueue.main.async { [weak self] in
            guard let self else { return }
            self.configureAudioSession()
            self.sysCallback = completion
            self.sysUtteranceId = id
            let utt = AVSpeechUtterance(string: cleaned)
            let jaVoices = AVSpeechSynthesisVoice.speechVoices().filter { $0.language.lowercased().hasPrefix("ja") }
            let femaleJa = jaVoices.first(where: { $0.name.contains("Kyoko") || $0.name.contains("O-Ren") })
                ?? jaVoices.first(where: { !$0.name.contains("Hattori") && !$0.name.contains("Otoya") })
                ?? AVSpeechSynthesisVoice(language: "ja-JP")
            utt.voice = femaleJa
            let mapped = Float(AVSpeechUtteranceDefaultSpeechRate) * Float(rate)
            utt.rate = max(AVSpeechUtteranceMinimumSpeechRate, min(AVSpeechUtteranceMaximumSpeechRate, mapped))
            self.sysSynth.speak(utt)
        }
    }

    func speechSynthesizer(_ synthesizer: AVSpeechSynthesizer, didFinish utterance: AVSpeechUtterance) {
        let cb = sysCallback
        let id = sysUtteranceId
        sysCallback = nil
        sysUtteranceId = nil
        if let id { cb?(id, true) }
    }

    func speechSynthesizer(_ synthesizer: AVSpeechSynthesizer, didCancel utterance: AVSpeechUtterance) {
        let cb = sysCallback
        let id = sysUtteranceId
        sysCallback = nil
        sysUtteranceId = nil
        if let id { cb?(id, false) }
    }

    deinit {
        stop()
        worker.stop()
        if let s = synthesizer { voicevox_synthesizer_delete(s) }
        if let o = openJtalk { voicevox_open_jtalk_rc_delete(o) }
    }
}
