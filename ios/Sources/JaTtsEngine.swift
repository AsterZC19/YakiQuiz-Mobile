import Foundation
import AVFoundation
import voicevox_core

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

/// Offline Japanese TTS Engine powered by VOICEVOX Core 0.17.1 + VOICEVOX Nemo (n0.vvm),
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
    /// VOICEVOX Nemo 女声1 (10005). Note: 10000 is 男声2 in n0.vvm!
    private var styleId: VoicevoxStyleId = 10005

    private var _state: String = "idle"
    private var _ready: Bool = false
    private var _loading: Bool = false

    private var generation: Int = 0
    private var activePlayer: AVAudioPlayer?

    // 64-entry LRU cache for synthesized WAV bytes (worker thread only)
    private var cache: [String: Data] = [:]
    private var cacheOrder: [String] = []
    private let cacheMax = 64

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

        guard let resURL = Bundle.main.resourceURL else {
            markFailed("bundle_missing")
            return
        }
        let ttsDir = resURL.appendingPathComponent("tts", isDirectory: true)
        let vvmURL = ttsDir.appendingPathComponent("n0.vvm")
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

        // 4. Load VOICEVOX Nemo voice model (n0.vvm)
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

        // 5. Resolve VOICEVOX Nemo 女声1 (id 10005), fallback to any 女声 style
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

    private func resolvePreferredStyleId(_ synth: OpaquePointer) -> VoicevoxStyleId {
        guard let cJson = voicevox_synthesizer_create_metas_json(synth) else { return 10005 }
        defer { voicevox_json_free(cJson) }
        let jsonStr = String(cString: cJson)
        guard let data = jsonStr.data(using: .utf8),
              let arr = try? JSONSerialization.jsonObject(with: data) as? [[String: Any]] else {
            return 10005
        }
        var firstFemale: VoicevoxStyleId?
        var firstAny: VoicevoxStyleId?
        for ch in arr {
            let spkName = (ch["name"] as? String) ?? ""
            guard let styles = ch["styles"] as? [[String: Any]] else { continue }
            for st in styles {
                guard let idNum = st["id"] as? NSNumber else { continue }
                let id = VoicevoxStyleId(idNum.uint32Value)
                if firstAny == nil { firstAny = id }
                if spkName == "女声1" || id == 10005 { return id }
                if spkName.contains("女声") && firstFemale == nil { firstFemale = id }
            }
        }
        return firstFemale ?? firstAny ?? 10005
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

    func speak(text: String, rate: Double, isKana: Bool, id: String, completion: @escaping (String, Bool) -> Void) {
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
            let ok = self.synthesizeAndPlay(cleaned: cleaned, rate: clampedRate, isKana: isKana, gen: myGen)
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

    private func synthesizeAndPlay(cleaned: String, rate: Double, isKana: Bool, gen: Int) -> Bool {
        guard let synth = synthesizer else { return false }
        let rateBucket = Int((rate * 20.0).rounded())
        let singleMora = isKana || (JaG2p.toAquesTalkKana(cleaned) != nil)

        if singleMora {
            let key = "K:\(rateBucket):\(cleaned)"
            guard let wav = cachedOrSynth(key: key, synth: synth, chunk: cleaned, rate: rate, isKana: true) else {
                return false
            }
            return playWavSync(wav, gen: gen)
        }

        let chunks = JaG2p.splitChunks(cleaned, maxChars: 90)
        guard !chunks.isEmpty else { return false }

        for chunk in chunks {
            if !isCurrent(gen) { return false }
            let chunkSingle = JaG2p.toAquesTalkKana(chunk) != nil
            let key = (chunkSingle ? "K:" : "T:") + "\(rateBucket):\(chunk)"
            guard let wav = cachedOrSynth(key: key, synth: synth, chunk: chunk, rate: rate, isKana: chunkSingle) else {
                return false
            }
            if !playWavSync(wav, gen: gen) { return false }
        }
        return isCurrent(gen)
    }

    private func cachedOrSynth(key: String, synth: OpaquePointer, chunk: String, rate: Double, isKana: Bool) -> Data? {
        if let hit = cache[key] { return hit }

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

        let tunedQuery = tuneAudioQuery(rawQuery, rate: rate, isKana: isKana)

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

        cache[key] = data
        cacheOrder.append(key)
        if cacheOrder.count > cacheMax {
            let old = cacheOrder.removeFirst()
            cache.removeValue(forKey: old)
        }
        return data
    }

    private func tuneAudioQuery(_ json: String, rate: Double, isKana: Bool) -> String {
        guard let data = json.data(using: .utf8),
              var obj = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any] else {
            return json
        }
        obj["speedScale"] = isKana ? min(rate, 0.90) : rate
        obj["volumeScale"] = 1.15
        obj["prePhonemeLength"] = isKana ? 0.12 : 0.06
        obj["postPhonemeLength"] = isKana ? 0.22 : 0.12
        obj["outputSamplingRate"] = 24000
        obj["outputStereo"] = false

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

        guard let out = try? JSONSerialization.data(withJSONObject: obj),
              let str = String(data: out, encoding: .utf8) else {
            return json
        }
        return str
    }

    /// Starts AVAudioPlayer on the Main RunLoop and waits safely via NSCondition (zero DispatchSemaphore traps).
    private func playWavSync(_ wav: Data, gen: Int) -> Bool {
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
