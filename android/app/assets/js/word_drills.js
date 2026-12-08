/* YakiQuiz Android — interactive word drills
 *  /word-drill?mode=tiles|quick&level=UNLOCKED|ALL|N5..N1|LEARNED
 *
 *  Tiles: hear/read a prompt, reassemble the reading with mora tiles.
 *  Quick: 15-card FSRS triage with a 3D flip card and thumb grades.
 *
 *  Everything is native to YakiQuiz: YQ.VOCAB / YQ_SRS / YQ.state.words,
 *  YQ.karaokeHtml, YQ.speechButton, the shared comfort dock and the
 *  Hypergryph card language. No extra data files.
 */
(function (global) {
  'use strict';

  var YQ = global.YQ || (global.YQ = {});

  // ------------------------------------------------------------------ kana
  var SMALL_KANA = {
    'ゃ': 1, 'ゅ': 1, 'ょ': 1, 'ぁ': 1, 'ぃ': 1, 'ぅ': 1, 'ぇ': 1, 'ぉ': 1,
    'ャ': 1, 'ュ': 1, 'ョ': 1, 'ァ': 1, 'ィ': 1, 'ゥ': 1, 'ェ': 1, 'ォ': 1
  };

  var KANA_CHAR = /[\u3041-\u3096\u30A1-\u30FA\u30FC]/;
  var VOICE_MAP = Object.create(null);
  var HAND_MAP = Object.create(null);
  var BASE_MAP = Object.create(null);

  var SIMILAR_MAP = {
    'し': 'ち', 'ち': 'し', 'つ': 'し', 'ね': 'れ', 'れ': 'ね',
    'ぬ': 'め', 'め': 'ぬ', 'わ': 'れ', 'ろ': 'る', 'る': 'ろ',
    'シ': 'ツ', 'ツ': 'シ', 'ソ': 'ン', 'ン': 'ソ', 'ク': 'ワ',
    'ワ': 'ク', 'ネ': 'レ', 'レ': 'ネ', 'ヌ': 'メ', 'メ': 'ヌ'
  };

  function addRowMaps(baseRow, voicedRow, handRow) {
    for (var i = 0; i < baseRow.length; i++) {
      var base = baseRow.charAt(i);
      if (voicedRow && voicedRow.charAt(i)) {
        var voiced = voicedRow.charAt(i);
        VOICE_MAP[base] = voiced;
        BASE_MAP[voiced] = base;
      }
      if (handRow && handRow.charAt(i)) {
        var hand = handRow.charAt(i);
        HAND_MAP[base] = hand;
        BASE_MAP[hand] = base;
      }
    }
  }

  function buildKanaMaps() {
    addRowMaps('かきくけこ', 'がぎぐげご');
    addRowMaps('さしすせそ', 'ざじずぜぞ');
    addRowMaps('たちつてと', 'だぢづでど');
    addRowMaps('はひふへほ', 'ばびぶべぼ', 'ぱぴぷぺぽ');
    addRowMaps('カキクケコ', 'ガギグゲゴ');
    addRowMaps('サシスセソ', 'ザジズゼゾ');
    addRowMaps('タチツテト', 'ダヂヅデド');
    addRowMaps('ハヒフヘホ', 'バビブベボ', 'パピプペポ');
    VOICE_MAP['う'] = 'ゔ';
    BASE_MAP['ゔ'] = 'う';
    VOICE_MAP['ウ'] = 'ヴ';
    BASE_MAP['ヴ'] = 'ウ';
  }
  buildKanaMaps();

  function cleanKana(value) {
    var raw = String(value == null ? '' : value);
    // Normalise half-width kana and decomposed dakuten without touching the
    // common all-kana fast path.
    if (/[\u3099\u309A\uFF61-\uFF9F]/.test(raw)) {
      try {
        if (raw.normalize) raw = raw.normalize('NFKC');
      } catch (e) { /* keep original */ }
    }
    var out = '';
    for (var i = 0; i < raw.length; i++) {
      var ch = raw.charAt(i);
      if (ch === 'ー') { out += ch; continue; }
      if (ch === '\uFF70') { out += 'ー'; continue; }
      var code = raw.charCodeAt(i);
      if ((code >= 0x3041 && code <= 0x3096) || (code >= 0x30A1 && code <= 0x30FA)) {
        out += ch;
      }
    }
    return out;
  }

  function toHiragana(value) {
    var clean = cleanKana(value);
    var out = '';
    for (var i = 0; i < clean.length; i++) {
      var code = clean.charCodeAt(i);
      if (code >= 0x30A1 && code <= 0x30F6) out += String.fromCharCode(code - 0x60);
      else out += clean.charAt(i);
    }
    return out;
  }

  function toKatakana(value) {
    var clean = cleanKana(value);
    var out = '';
    for (var i = 0; i < clean.length; i++) {
      var code = clean.charCodeAt(i);
      if (code >= 0x3041 && code <= 0x3096) out += String.fromCharCode(code + 0x60);
      else out += clean.charAt(i);
    }
    return out;
  }

  function isKanaBase(ch) {
    if (!ch) return false;
    if (ch === 'ー' || ch === 'っ' || ch === 'ッ') return false;
    if (SMALL_KANA[ch]) return false;
    return KANA_CHAR.test(ch);
  }

  /** Split a reading into atomic mora tiles. */
  function splitMoras(kanaStr) {
    var clean = cleanKana(kanaStr);
    var out = [];
    for (var i = 0; i < clean.length; i++) {
      var ch = clean.charAt(i);
      if (SMALL_KANA[ch] && out.length) {
        var last = out[out.length - 1];
        if (isKanaBase(last.charAt(last.length - 1))) {
          out[out.length - 1] = last + ch;
          continue;
        }
      }
      out.push(ch);
    }
    return out;
  }

  function stripDakuten(ch) {
    return BASE_MAP[ch] || ch;
  }

  function wordKey(word) {
    return String(word && word.w || '') + '|' + String(word && word.r || '');
  }

  function levelOf(item) {
    if (!item) return '';
    return String(item.lv || item.l || item.level || '');
  }

  // --------------------------------------------------------------- helpers
  function esc(value) {
    if (YQ && typeof YQ.esc === 'function') {
      try { return YQ.esc(value); } catch (e) { /* fall through */ }
    }
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  function pad2(n) {
    n = Number(n) || 0;
    return (n < 10 ? '0' : '') + n;
  }

  function shuffle(list) {
    if (YQ && typeof YQ.shuffle === 'function') {
      try { return YQ.shuffle(list); } catch (e) { /* fall through */ }
    }
    var a = (list || []).slice();
    for (var i = a.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }

  function toast(message) {
    if (YQ && typeof YQ.toast === 'function') {
      try { YQ.toast(message); } catch (e) { /* ignore */ }
    }
  }

  function haptic(ms) {
    if (YQ && typeof YQ.haptic === 'function') {
      try { YQ.haptic(ms || 12); } catch (e) { /* ignore */ }
    }
  }

  // ------------------------------------------------------------ combo + sfx
  function sfxCorrect(combo) {
    if (global.YQ_SFX && global.YQ_SFX.correct) {
      try { global.YQ_SFX.correct(combo); } catch (e) { /* audio never blocks */ }
    }
  }

  function sfxWrong() {
    if (global.YQ_SFX && global.YQ_SFX.wrong) {
      try { global.YQ_SFX.wrong(); } catch (e) { /* audio never blocks */ }
    }
  }

  function sfxVictory() {
    if (global.YQ_SFX && global.YQ_SFX.victory) {
      try { global.YQ_SFX.victory(); } catch (e) { /* audio never blocks */ }
    }
  }

  function celebrateOnce() {
    if (!session || session.celebrated) return;
    session.celebrated = true;
    sfxVictory();
    if (!session._cpCompleted) {
      session._cpCompleted = true;
      if (global.YQ && typeof global.YQ.completeCampaignNode === 'function') {
        global.YQ.completeCampaignNode('words');
      }
    }
  }

  // ---------------------------------------------------- 12-key flick helpers
  function flickAvailable() {
    return !!(global.YQ_FLICK && typeof global.YQ_FLICK.mount === 'function');
  }

  function normalizeKanaInput(value) {
    return toHiragana(cleanKana(value));
  }

  function flickTargetFor(word) {
    var reading = wordReading(word) || String(word && word.w || '');
    return normalizeKanaInput(reading);
  }

  function readImePref() {
    var value = 'tiles';
    try {
      value = global.localStorage && global.localStorage.getItem('yq_wd_ime') === 'flick' ? 'flick' : 'tiles';
    } catch (e) {
      value = 'tiles';
    }
    if (value === 'flick' && !flickAvailable()) value = 'tiles';
    return value;
  }

  function saveImePref(value) {
    try {
      if (global.localStorage) global.localStorage.setItem('yq_wd_ime', value);
    } catch (e) { /* ignore */ }
  }

  function closest(node, selector) {
    while (node && node !== global.document) {
      if (node.nodeType === 1) {
        if (node.matches && node.matches(selector)) return node;
        if (node.msMatchesSelector && node.msMatchesSelector(selector)) return node;
      }
      node = node.parentNode;
    }
    return null;
  }

  function onDrillHash() {
    var hash = String(global.location && global.location.hash || '');
    return hash.indexOf('/word-drill') >= 0;
  }

  function isWordDrillRouteName(name) {
    return String(name == null ? '' : name).indexOf('/word-drill') === 0;
  }

  // ------------------------------------------------------------ confusables
  var readingCache = Object.create(null);
  var readingCacheCount = 0;

  function normalizedReading(item) {
    var raw = String(item && (item.kana || item.r || item.w) || '');
    var cached = readingCache[raw];
    if (cached !== undefined) return cached;
    var value = /^[\u3041-\u3096\u30FC]+$/.test(raw) ? raw : toHiragana(raw);
    readingCache[raw] = value;
    readingCacheCount++;
    if (readingCacheCount > 30000) {
      readingCache = Object.create(null);
      readingCacheCount = 0;
      readingCache[raw] = value;
    }
    return value;
  }

  function collectKanji(value) {
    var set = Object.create(null);
    var text = String(value == null ? '' : value);
    for (var i = 0; i < text.length; i++) {
      var code = text.charCodeAt(i);
      if ((code >= 0x3400 && code <= 0x9FFF) || (code >= 0xF900 && code <= 0xFAFF)) {
        set[text.charAt(i)] = 1;
      }
    }
    return set;
  }

  function sharedKanjiCount(set, value) {
    var text = String(value == null ? '' : value);
    var count = 0;
    for (var ch in set) {
      if (text.indexOf(ch) >= 0) count++;
    }
    return count;
  }

  function confusableScore(info, item, candidateReading) {
    var score = 0;
    var target = info.read;
    var cRead = candidateReading;
    var shared = sharedKanjiCount(info.kanji, item.w);

    if (cRead && target) {
      if (cRead === target) score += 7;
      var tl = target.length;
      var cl = cRead.length;
      if (cl === tl) score += 4;
      else if (Math.abs(cl - tl) === 1) score += 1;
      if (cRead.charAt(0) === target.charAt(0)) score += 4;
      if (cRead.charAt(cl - 1) === target.charAt(tl - 1)) score += 0.5;

      var cLong = cRead.indexOf('ー') >= 0;
      var cSoku = cRead.indexOf('っ') >= 0;
      var longDiff = cLong !== info.long;
      var sokuDiff = cSoku !== info.soku;

      var cNoLong = cLong ? cRead.replace(/ー/g, '') : cRead;
      var cNoSoku = cSoku ? cRead.replace(/っ/g, '') : cRead;
      if (cRead !== target && longDiff && cNoLong === info.noLong) score += 2.5;
      if (cRead !== target && sokuDiff && cNoSoku === info.noSoku) score += 2.5;

      var pairs = 0;
      var sameChars = 0;
      var n = Math.min(cl, tl);
      for (var i = 0; i < n; i++) {
        var a = target.charAt(i);
        var b = cRead.charAt(i);
        if (a === b) sameChars++;
        else if (stripDakuten(a) === stripDakuten(b)) pairs++;
      }
      if (pairs) score += pairs * 2.25;
      if (n > 0 && sameChars + pairs === n && cRead !== target) score += 2.25;

      var sharedLocal = shared;
      if ((longDiff || sokuDiff) && (sameChars > 0 || pairs > 0 || sharedLocal > 0)) {
        if (longDiff) score += 3;
        if (sokuDiff) score += 3;
      }
    }

    if (shared) score += Math.min(10, shared * 5);

    if (score > 0 && info.level && levelOf(item) === info.level) score += 0.5;
    return score;
  }

  function betterEntry(a, b) {
    if (a.score !== b.score) return a.score > b.score;
    if (a.sameLevel !== b.sameLevel) return a.sameLevel;
    return a.idx < b.idx;
  }

  function insertTop(list, entry, limit) {
    if (limit <= 0) return;
    var pos = list.length;
    while (pos > 0 && betterEntry(entry, list[pos - 1])) pos--;
    if (pos >= limit) return;
    list.splice(pos, 0, entry);
    if (list.length > limit) list.pop();
  }

  /**
   * Return the most confusable distinct words from `pool`.
   * One O(N) pass, tiny top-K insertion, cached normalised readings.
   */
  function findConfusables(wordObj, pool, count) {
    var limit = count == null ? 5 : Math.floor(Number(count));
    if (!isFinite(limit)) limit = 5;
    if (limit < 0) limit = 0;
    if (limit === 0) return [];

    var list = resolvePool(pool);
    if (!list.length) return [];

    var target = wordObj || {};
    var targetKey = wordKey(target);
    var targetWord = String(target.w || '');
    var targetRead = normalizedReading(target);
    var info = {
      read: targetRead,
      long: targetRead.indexOf('ー') >= 0,
      soku: targetRead.indexOf('っ') >= 0,
      noLong: targetRead.replace(/ー/g, ''),
      noSoku: targetRead.replace(/っ/g, ''),
      kanji: collectKanji(target.w),
      level: levelOf(target)
    };

    var top = [];
    var fallback = [];
    var seen = Object.create(null);
    var fallbackCap = Math.max(8, limit * 4);

    for (var i = 0; i < list.length; i++) {
      var item = list[i];
      if (!item || !item.w) continue;
      if (item === target) continue;
      if (targetWord && String(item.w) === targetWord) continue;
      var key = wordKey(item);
      if (!key || key === targetKey) continue;
      if (seen[key]) continue;
      seen[key] = 1;

      var cRead = normalizedReading(item);
      var sameLevel = !!(info.level && levelOf(item) === info.level);
      var entry = {
        item: item,
        score: confusableScore(info, item, cRead),
        sameLevel: sameLevel,
        idx: i
      };
      if (entry.score > 0) insertTop(top, entry, limit);
      else if (fallback.length < fallbackCap) fallback.push(entry);
    }

    var out = [];
    var outKeys = Object.create(null);
    function addEntry(entry) {
      if (!entry || !entry.item || out.length >= limit) return;
      var key = wordKey(entry.item);
      if (outKeys[key]) return;
      outKeys[key] = 1;
      out.push(entry.item);
    }

    for (var t = 0; t < top.length; t++) addEntry(top[t]);
    for (var f = 0; f < fallback.length; f++) addEntry(fallback[f]);

    // Very small pools: guarantee `count` whenever the pool allows it.
    if (out.length < limit) {
      for (var j = 0; j < list.length && out.length < limit; j++) {
        var extra = list[j];
        if (!extra || !extra.w || extra === target) continue;
        if (targetWord && String(extra.w) === targetWord) continue;
        var extraKey = wordKey(extra);
        if (!extraKey || extraKey === targetKey || outKeys[extraKey]) continue;
        outKeys[extraKey] = 1;
        out.push(extra);
      }
    }
    return out.slice(0, limit);
  }

  // ------------------------------------------------------------------ data
  function allVocab() {
    if (YQ && Array.isArray(YQ.VOCAB) && YQ.VOCAB.length) return YQ.VOCAB;
    return Array.isArray(global.YQ_VOCAB) ? global.YQ_VOCAB : [];
  }

  var lookupCache = null;
  var lookupCacheLen = -1;

  function vocabLookup() {
    var list = allVocab();
    if (lookupCache && lookupCacheLen === list.length) return lookupCache;
    var map = Object.create(null);
    for (var i = 0; i < list.length; i++) {
      var item = list[i];
      if (!item || !item.w) continue;
      var key = wordKey(item);
      if (!map[key]) map[key] = item;
      if (!map[item.w]) map[item.w] = item;
    }
    lookupCache = map;
    lookupCacheLen = list.length;
    return map;
  }

  function enrichWord(item) {
    if (!item) return null;
    var word = String(item.w || item.word || '');
    if (!word) return null;
    // Word items expose their kana reading as `kana` in lesson packs and as
    // `r` / `reading` in the shared vocab table. Keep all three in play so a
    // spoken tile always resolves to an exact kana reading.
    var reading = String(item.kana || item.r || item.reading || '');
    var lookup = vocabLookup();
    var hit = lookup[word + '|' + reading] || lookup[word] || null;
    var type = item.type === 'u' ? 'u' : (item.type === 'v' ? 'v' : (item.lv === '自建' ? 'u' : 'v'));
    return {
      w: word,
      r: reading || String(hit && hit.r || ''),
      m: String(item.m || item.meaning || (hit && hit.m) || ''),
      ex: String(item.ex || item.example || (hit && hit.ex) || ''),
      lv: String(item.lv || item.l || item.level || (hit && (hit.lv || hit.l)) || 'N5'),
      p: String(item.p || (hit && hit.p) || ''),
      type: type
    };
  }

  function normalizeScope(level) {
    var value = String(level == null ? '' : level).trim().toUpperCase();
    if (value === 'UNLOCKED' || value === '当前可学') return 'UNLOCKED';
    if (value === 'LEARNED' || value === 'LEARN' || value === 'KNOWN' || value === '已学') return 'LEARNED';
    if (value === 'ALL' || value === '全部' || value === '') return 'ALL';
    if (/^N[1-5]$/.test(value)) return value;
    return 'ALL';
  }

  function normalizeMode(mode) {
    return String(mode == null ? '' : mode).toLowerCase() === 'quick' ? 'quick' : 'tiles';
  }

  function defaultLevel() {
    var settings = YQ && YQ.state && YQ.state.settings;
    if (!settings) return 'ALL';
    if (settings.wordScope === 'learned') return 'LEARNED';
    return normalizeScope(settings.wordLevel || 'ALL');
  }

  function scopeLabel(level) {
    level = normalizeScope(level);
    if (level === 'UNLOCKED') return '当前可学';
    if (level === 'ALL') return '全部';
    if (level === 'LEARNED') return '已学';
    return level;
  }

  function srsEngine() {
    var current = YQ && YQ.SRS;
    var fallback = global.YQ_SRS;
    if (current && (typeof current.rate === 'function' || typeof current.getDueCards === 'function')) return current;
    if (fallback) {
      if (YQ && !current) {
        try { YQ.SRS = fallback; } catch (e) { /* ignore */ }
      }
      return fallback;
    }
    return current || null;
  }

  function engineKey(engine, kind, word) {
    if (!engine || !word) return '';
    var group = engine.key || engine.keys || null;
    if (group && typeof group[kind] === 'function') {
      try {
        return kind === 'vocab' ? group.vocab(word.w, word.r || '') : group[kind](word.w);
      } catch (e) { /* fall through */ }
    }
    if (kind === 'vocab') {
      if (typeof engine.vocabKey === 'function') {
        try { return engine.vocabKey(word.w, word.r || ''); } catch (e2) { /* ignore */ }
      }
      return 'v:' + word.w + '|' + (word.r || '');
    }
    if (typeof engine.userKey === 'function') {
      try { return engine.userKey(word.w); } catch (e3) { /* ignore */ }
    }
    return 'u:' + word.w;
  }

  function resolveSrsCard(word) {
    var engine = srsEngine();
    if (!engine || !word) return null;
    var vocabKey = engineKey(engine, 'vocab', word);
    var userKey = engineKey(engine, 'user', word);
    var isUser = word.type === 'u';
    var key = isUser ? userKey : vocabKey;
    if (!isUser && typeof engine.getCard === 'function') {
      try {
        if (!engine.getCard(vocabKey) && engine.getCard(userKey)) {
          key = userKey;
          isUser = true;
        }
      } catch (e) { /* ignore */ }
    }
    return { engine: engine, key: key, type: isUser ? 'u' : 'v' };
  }

  function isTracked(word) {
    var card = resolveSrsCard(word);
    if (!card || typeof card.engine.getCard !== 'function') return false;
    try { return !!card.engine.getCard(card.key); } catch (e) { return false; }
  }

  function markLearned(word) {
    if (!word || !word.w) return;
    var state = YQ && YQ.state;
    if (!state) return;
    if (!state.words) state.words = {};
    if (!state.words.known) state.words.known = {};
    state.words.known[word.w + '|' + (word.r || '')] = 1;
    if (typeof YQ.save === 'function') {
      try { YQ.save(); } catch (e) { /* ignore */ }
    }
  }

  function gradeWord(word, grade) {
    if (!word || !word.w) return null;
    var value = Math.round(Number(grade) || 3);
    if (value < 1) value = 1;
    if (value > 4) value = 4;
    var resolved = resolveSrsCard(word);
    var result = null;
    if (resolved && resolved.engine && typeof resolved.engine.rate === 'function') {
      try {
        result = resolved.engine.rate(resolved.key, value, {
          type: resolved.type,
          w: word.w,
          r: word.r || '',
          m: word.m || '',
          lv: word.lv || 'N5',
          ex: word.ex || ''
        });
      } catch (e) {
        result = null;
      }
    }
    if (value >= 3) markLearned(word);
    return result;
  }

  // Accumulation pulse hook: fires once per successful word (tiles solve or
  // quick-flash good/easy/hard grade) so the progress engine can award gains.
  function pulseWordGain(word) {
    if (!word || !word.w) return;
    if (YQ && YQ.Progress && typeof YQ.Progress.pulseGain === 'function') {
      try { YQ.Progress.pulseGain('word', { word: word.w, reading: word.r }); } catch (e) {}
    }
  }

  function learnedPool() {
    var out = [];
    var seen = Object.create(null);

    function add(item) {
      var word = enrichWord(item);
      if (!word || !word.w) return;
      var key = wordKey(word);
      if (seen[key]) return;
      seen[key] = 1;
      out.push(word);
    }

    var engine = srsEngine();
    if (engine && typeof engine.getAllCards === 'function') {
      try {
        var cards = engine.getAllCards() || [];
        for (var i = 0; i < cards.length; i++) {
          var card = cards[i];
          if (card && (card.type === 'v' || card.type === 'u') && card.w) add(card);
        }
      } catch (e) { /* ignore */ }
    }

    var state = YQ && YQ.state;
    var known = state && state.words && state.words.known;
    if (known && typeof known === 'object') {
      var lookup = vocabLookup();
      var keys = Object.keys(known);
      for (var k = 0; k < keys.length; k++) {
        if (!known[keys[k]]) continue;
        var parts = String(keys[k]).split('|');
        var hit = lookup[keys[k]] || lookup[parts[0]] || null;
        if (hit) add(hit);
        else if (parts[0]) add({ w: parts[0], r: parts[1] || '', lv: 'N5', type: 'v' });
      }
    }

    var saved = state && state.words && state.words.saved;
    if (Array.isArray(saved)) {
      for (var s = 0; s < saved.length; s++) add(saved[s]);
    }
    return out;
  }

  function unlockedCandidates(limit) {
    var progress = YQ && YQ.Progress;
    if (!progress || typeof progress.getUnlockedWords !== 'function') return [];
    try {
      var words = progress.getUnlockedWords(limit);
      return Array.isArray(words) ? words : [];
    } catch (e) {
      return [];
    }
  }

  function scopePool(level) {
    level = normalizeScope(level);
    if (level === 'UNLOCKED') {
      // Inherited scope: use everything the learner has unlocked.  Never let
      // an empty progress list turn into an empty drill screen.
      var unlocked = unlockedCandidates(80);
      if (unlocked.length) return unlocked;
      var fallback = scopePool('N5');
      return fallback && fallback.length ? fallback : allVocab();
    }
    if (level === 'LEARNED') return learnedPool();
    if (level === 'ALL') return allVocab();

    var data = global.YQ_DATA;
    if (data && typeof data.vocabOfLevel === 'function') {
      try {
        var subset = data.vocabOfLevel(level);
        if (subset && subset.length) return subset;
      } catch (e) { /* fall through */ }
    }
    return allVocab().filter(function (item) {
      return item && levelOf(item) === level;
    });
  }

  function resolvePool(pool) {
    if (Array.isArray(pool)) return pool;
    if (pool && typeof pool === 'string') return scopePool(pool);
    return allVocab();
  }

  function matchesScope(card, level) {
    if (level === 'ALL' || level === 'LEARNED') return true;
    if (!card) return false;
    if (levelOf(card) === level) return true;
    var lookup = vocabLookup();
    var hit = lookup[card.w + '|' + (card.r || '')] || lookup[card.w] || null;
    return !!(hit && levelOf(hit) === level);
  }

  function priorityWords(level) {
    var engine = srsEngine();
    if (!engine) return [];
    var out = [];
    var seen = Object.create(null);

    function add(card) {
      if (!card || !card.w || !matchesScope(card, level)) return;
      var word = enrichWord(card);
      if (!word || !word.w) return;
      var key = wordKey(word);
      if (seen[key]) return;
      seen[key] = 1;
      out.push(word);
    }

    if (typeof engine.getDueCards === 'function') {
      try {
        var due = engine.getDueCards('vocab', 600) || [];
        for (var i = 0; i < due.length; i++) add(due[i]);
      } catch (e) { /* ignore */ }
    }

    if (typeof engine.getAllCards === 'function') {
      try {
        var all = engine.getAllCards() || [];
        for (var j = 0; j < all.length; j++) {
          var card = all[j];
          if (card && (card.state === 'learning' || card.state === 'relearning')) add(card);
        }
      } catch (e2) { /* ignore */ }
    }
    return out;
  }

  function acceptWord(word, minMoras, maxMoras) {
    if (!word || !word.w) return false;
    var count = splitMoras(word.r || word.w).length;
    return count >= minMoras && count <= maxMoras;
  }

  function pickUnseen(level, take, minMoras, maxMoras) {
    var list = scopePool(level);
    var n = list.length;
    var out = [];
    if (!n || take <= 0) return out;
    var start = Math.floor(Math.random() * n);
    for (var k = 0; k < n && out.length < take; k++) {
      var word = enrichWord(list[(start + k) % n]);
      if (!word || !acceptWord(word, minMoras, maxMoras)) continue;
      if (isTracked(word)) continue;
      out.push(word);
    }
    return out;
  }

  function samplePool(level, take, minMoras, maxMoras) {
    var list = scopePool(level);
    var n = list.length;
    var out = [];
    if (!n || take <= 0) return out;
    var start = Math.floor(Math.random() * n);
    for (var k = 0; k < n && out.length < take; k++) {
      var word = enrichWord(list[(start + k) % n]);
      if (word && acceptWord(word, minMoras, maxMoras)) out.push(word);
    }
    return out;
  }

  function composeWords(level, count, minMoras, maxMoras) {
    level = normalizeScope(level);
    var picked = [];
    var seen = Object.create(null);

    function add(word) {
      if (picked.length >= count) return false;
      var normalized = enrichWord(word);
      if (!normalized || !acceptWord(normalized, minMoras, maxMoras)) return false;
      var key = wordKey(normalized);
      if (seen[key]) return false;
      seen[key] = 1;
      picked.push(normalized);
      return true;
    }

    var priority = level === 'UNLOCKED' ? [] : priorityWords(level);
    for (var i = 0; i < priority.length && picked.length < count; i++) add(priority[i]);

    if (picked.length < count) {
      var unseen = pickUnseen(level, count * 3, minMoras, maxMoras);
      for (var u = 0; u < unseen.length && picked.length < count; u++) add(unseen[u]);
    }

    if (picked.length < count) {
      var rest = samplePool(level, count * 4, minMoras, maxMoras);
      for (var r = 0; r < rest.length && picked.length < count; r++) add(rest[r]);
    }

    if (picked.length < count) {
      var pool = scopePool(level);
      for (var p = 0; p < pool.length && picked.length < count; p++) add(pool[p]);
    }
    return picked.slice(0, count);
  }

  // ------------------------------------------------------------- decoy tiles
  function addMoraCandidate(out, seen, target, value) {
    var mora = cleanKana(value);
    if (!mora || target.indexOf(mora) >= 0 || seen[mora]) return;
    seen[mora] = 1;
    out.push(mora);
  }

  function makeDecoyMoras(word, target, pool) {
    var out = [];
    var seen = Object.create(null);
    var joined = target.join('');
    var katakana = /[\u30A1-\u30FA]/.test(joined) && !/[\u3041-\u3096]/.test(joined);
    function add(value) { addMoraCandidate(out, seen, target, value); }

    for (var i = 0; i < target.length; i++) {
      var mora = target[i];
      var head = mora.charAt(0);
      var rest = mora.slice(1);
      var voiced = VOICE_MAP[head];
      var hand = HAND_MAP[head];
      var base = BASE_MAP[head];
      var similar = SIMILAR_MAP[head];
      if (voiced) add(voiced + rest);
      if (hand) add(hand + rest);
      if (base) add(base + rest);
      if (similar) add(similar + rest);
      var soku = katakana ? 'ッ' : 'っ';
      if (mora !== 'っ' && mora !== 'ッ') add(soku);
      if (mora !== 'ー') add('ー');
      if (mora.length > 1) add(mora.charAt(0));
    }

    var confusables = findConfusables(word, pool, 6);
    for (var c = 0; c < confusables.length && out.length < 8; c++) {
      var reading = confusables[c] && (confusables[c].r || confusables[c].w);
      var moras = splitMoras(reading);
      for (var m = 0; m < moras.length && out.length < 8; m++) {
        add(katakana ? toKatakana(moras[m]) : moras[m]);
      }
    }

    var fallback = katakana
      ? ['ッ', 'ー', 'ャ', 'ュ', 'ョ', 'ガ', 'ザ', 'ダ', 'バ', 'パ']
      : ['っ', 'ー', 'ゃ', 'ゅ', 'ょ', 'が', 'ざ', 'だ', 'ば', 'ぱ'];
    for (var f = 0; f < fallback.length; f++) add(fallback[f]);

    var want = 2 + (Math.random() < 0.55 ? 1 : 0);
    return out.slice(0, want);
  }

  function newTileState(word, pool) {
    var target = splitMoras(word.r || word.w);
    var decoys = makeDecoyMoras(word, target, pool);
    var bank = [];
    var i;
    for (i = 0; i < target.length; i++) {
      bank.push({ id: 't' + i, mora: target[i], decoy: false, used: false });
    }
    for (i = 0; i < decoys.length; i++) {
      bank.push({ id: 'd' + i, mora: decoys[i], decoy: true, used: false });
    }
    return {
      key: wordKey(word),
      target: target,
      slots: target.map(function () { return null; }),
      bank: shuffle(bank),
      history: [],
      firstTry: true,
      hint: false,
      wrongAttempts: 0,
      checked: false,
      correct: false,
      revealed: false,
      graded: false,
      grade: 0,
      gradeResult: null,
      flickValue: '',
      flickTarget: '',
      flickPending: false
    };
  }

  function bankItem(tile, id) {
    if (!tile || !tile.bank) return null;
    for (var i = 0; i < tile.bank.length; i++) {
      if (tile.bank[i].id === id) return tile.bank[i];
    }
    return null;
  }

  // ------------------------------------------------------------ session data
  var SCOPES = [
    { id: 'UNLOCKED', label: '当前可学' },
    { id: 'ALL', label: '全部' },
    { id: 'LEARNED', label: '已学' },
    { id: 'N5', label: 'N5' },
    { id: 'N4', label: 'N4' },
    { id: 'N3', label: 'N3' },
    { id: 'N2', label: 'N2' },
    { id: 'N1', label: 'N1' }
  ];

  var UID = 0;
  var session = null;
  var pendingDrill = null;
  var suppressClickUntil = 0;
  var lastNavigation = { path: '', at: 0 };

  function normalizePreset(preset, mode) {
    var out = [];
    var seen = Object.create(null);
    var min = mode === 'tiles' ? 2 : 1;
    var max = mode === 'tiles' ? 8 : 99;
    for (var i = 0; i < (preset || []).length; i++) {
      var word = enrichWord(preset[i]);
      if (!word || !acceptWord(word, min, max)) continue;
      var key = wordKey(word);
      if (seen[key]) continue;
      seen[key] = 1;
      out.push(word);
    }
    return out.slice(0, mode === 'tiles' ? 12 : 15);
  }

  function createSession(mode, level, presetWords) {
    destroyFlick();
    mode = normalizeMode(mode);
    level = normalizeScope(level);
    // A campaign unit / lesson preset is a locked word set: remember it so the
    // shell can hide the redundant scope filter bar. If every preset word is
    // filtered out we fall back to the library and the bar returns.
    var preset = !!(presetWords && presetWords.length);
    var words = preset ? normalizePreset(presetWords, mode) : [];
    if (!words.length) {
      preset = false;
      words = mode === 'quick'
        ? composeWords(level, 15, 1, 99)
        : composeWords(level, 12, 2, 8);
    }

    var s = {
      uid: ++UID,
      mode: mode,
      level: level,
      preset: preset,
      words: words,
      pool: scopePool(level),
      i: 0,
      done: false,
      prompt: 'audio',
      ime: readImePref(),
      combo: 0,
      flickHandle: null,
      celebrated: false,
      spokenKey: '',
      tiles: null,
      quick: null,
      stats: { correct: 0, firstTry: 0, retried: 0, revealed: 0, graded: 0, wrongWords: [] }
    };

    if (mode === 'quick') {
      s.quick = {
        results: { easy: [], hard: [], again: [] },
        flipped: false,
        busy: false,
        cardShownAt: Date.now()
      };
    }
    return s;
  }

  function currentWord() {
    if (!session || session.done || !session.words.length) return null;
    return session.words[session.i] || null;
  }

  function rememberWrongWord(word) {
    if (!session || !word) return;
    var list = session.stats.wrongWords;
    var key = wordKey(word);
    for (var i = 0; i < list.length; i++) {
      if (wordKey(list[i]) === key) return;
    }
    list.push(word);
  }

  // ----------------------------------------------------------------- styles
  var CSS = [
    '.wd-page{padding-top:8px;padding-bottom:28px;}',
    '.wd-page.wd-with-dock{padding-bottom:calc(126px + env(safe-area-inset-bottom));}',
    '.wd-page.wd-with-dock .wd-stage{padding-bottom:0;}',
    '.wd-page.wd-with-dock .wd-play{padding-bottom:12px;}',
    '.wd-topbar{position:sticky;top:0;z-index:30;display:flex;align-items:center;gap:8px;margin:0 0 2px;background:var(--bg);padding-top:calc(6px + env(safe-area-inset-top));border-bottom:1px solid var(--line);}',
    '.wd-back{flex:none;height:34px;padding:0 10px;border:1px solid var(--line-strong);background:var(--card);color:var(--ink);font:700 13px/1 var(--font-sans);letter-spacing:.04em;}',
    '.wd-back:active{background:var(--ink);color:var(--card);}',
    '.wd-topbar .wd-guide-btn{flex:none;min-height:34px;padding:0 11px;font-size:calc(13px * var(--fz, 1));font-weight:700;white-space:nowrap;}',
    '.hg-thumb-dock .wd-quick-actions{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:7px;margin:0;}',
    '.hg-thumb-dock .wd-quick-actions .qcard-btn-bad,.hg-thumb-dock .wd-quick-actions .qcard-btn-hard,.hg-thumb-dock .wd-quick-actions .qcard-btn-ok{min-height:56px;display:flex;align-items:center;justify-content:center;gap:4px;font-size:calc(16px * var(--fz, 1));}',
    '.tile-tray-row{display:flex;align-items:stretch;gap:7px;margin-top:10px;}',
    '.tile-tray-row .tile-tray{flex:1;min-width:0;}',
    '.tile-clear{flex:none;min-width:54px;padding:0 9px;border:1px solid var(--line-strong);background:var(--surface-2);color:var(--ink2);font-size:calc(13px * var(--fz, 1));font-weight:700;letter-spacing:.02em;}',
    '.tile-clear:active{background:var(--ink);color:var(--card);}',
    '.tile-tray{min-height:54px;}',
    '.tile-slot{min-width:42px;height:44px;font-size:calc(19px * var(--fz, 1));}',
    '.tile-bank{margin-top:12px;gap:7px;}',
    '.wd-ime-switch{display:flex;align-items:stretch;gap:4px;margin-top:10px;padding:3px;border:1px solid var(--line);background:var(--surface-2);}',
    '.wd-ime-pill{flex:1 1 0;min-width:0;min-height:36px;display:inline-flex;align-items:center;justify-content:center;gap:5px;padding:6px 6px;border:1px solid transparent;background:transparent;color:var(--ink3);font-family:var(--font-sans);font-size:calc(12px * var(--fz, 1));font-weight:700;line-height:1.2;letter-spacing:.02em;white-space:nowrap;cursor:pointer;-webkit-appearance:none;appearance:none;touch-action:manipulation;}',
    '.wd-ime-pill .ico-tiles,.wd-ime-pill .ico-keys{flex:none;width:14px;height:14px;}',
    '.wd-ime-pill.on{border-color:var(--line-strong);background:var(--card);color:var(--ink);box-shadow:inset 0 0 0 1px var(--hg-volt);}',
    '.wd-ime-pill:active{background:var(--signal-tint,var(--surface-hover));}',
    '.wd-flick-host{margin-top:8px;padding:8px;border:1px solid var(--line);background:var(--card);}',
    '.wd-flick-host.is-locked{display:flex;align-items:center;justify-content:center;min-height:56px;border-color:var(--green-border);background:var(--green-bg);color:var(--green);font-size:calc(13px * var(--fz, 1));font-weight:800;letter-spacing:.02em;}',
    '.wd-flick-actions{display:flex;align-items:stretch;gap:6px;margin-top:6px;}',
    '.wd-flick-actions button{flex:1 1 0;min-width:0;min-height:34px;display:inline-flex;align-items:center;justify-content:center;gap:5px;padding:6px 6px;border:1px solid var(--line-strong);background:var(--surface-2);color:var(--ink);font-family:var(--font-sans);font-size:calc(12px * var(--fz, 1));font-weight:700;line-height:1.2;letter-spacing:.02em;white-space:nowrap;cursor:pointer;-webkit-appearance:none;appearance:none;touch-action:manipulation;}',
    '.wd-flick-actions .ico-hint{flex:none;width:14px;height:14px;}',
    '.wd-flick-actions .wd-flick-check{background:var(--hg-volt);border-color:#141416;color:#141416;}',
    '.wd-flick-actions button:active{opacity:.86;}',
    /* Compact 9-key panel inside the drill: no brand header / legend chrome,
       46px keys. The input row keeps its own clear (×) button. */
    '.wd-flick-host .fk-panel{--fk-key-h:46px;padding:6px;}',
    '.wd-flick-host .fk-input-wrap{min-height:38px;margin-bottom:5px;}',
    '.wd-flick-host .fk-input{font-size:calc(20px * var(--fz, 1));padding:4px 8px;}',
    '.wd-flick-host .fk-grid{gap:5px;}',
    '.wd-flick-host .fk-key{padding:4px 2px 3px;}',
    '.wd-flick-host .fk-key-ch{font-size:calc(22px * var(--fz, 1));}',
    '.wd-flick-host .fk-hint{padding:4px 7px;margin-bottom:5px;font-size:calc(10.5px * var(--fz, 1));}',
    '.tile-chip{min-height:50px;min-width:50px;height:auto;padding:7px 9px;font-size:calc(22px * var(--fz, 1));}',
    '.wd-topmain{flex:1;min-width:0;}',
    '.wd-eyebrow{font-family:var(--font-mono);font-size:calc(9.5px * var(--fz, 1));font-weight:700;letter-spacing:.16em;color:var(--ink3);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}',
    '.wd-title{display:flex;align-items:center;gap:6px;min-width:0;margin-top:3px;font-size:calc(16px * var(--fz, 1));font-weight:800;line-height:1.2;letter-spacing:.01em;color:var(--ink);}',
    '.wd-title-text{flex:none;white-space:nowrap;}',
    '.wd-title .ico-tiles,.wd-title .ico-bolt{flex:none;width:15px;height:15px;}',
    '.wd-progress{flex:none;text-align:right;min-width:62px;}',
    '.wd-progress b{display:block;font-family:var(--font-display);font-size:calc(20px * var(--fz, 1));font-weight:800;line-height:1;color:var(--ink);letter-spacing:.02em;}',
    '.wd-progress span{display:block;margin-top:4px;font-family:var(--font-mono);font-size:calc(9.5px * var(--fz, 1));line-height:1.2;color:var(--ink3);white-space:nowrap;}',
    '.wd-track{height:3px;background:var(--line);margin:8px 0;overflow:hidden;}',
    '.wd-track i{display:block;height:100%;background:var(--ink);transition:width .35s ease;}',
    '.wd-scopes{display:flex;gap:6px;overflow-x:auto;padding:1px 0 5px;scrollbar-width:none;}',
    '.wd-scopes::-webkit-scrollbar{display:none;}',
    '.wd-scopes .chip{flex:none;padding:7px 12px;font-size:calc(13px * var(--fz, 1));}',
    '.drill-mode-card.wd-mode-card{min-height:138px;text-decoration:none;}',
    '.drill-mode-card.wd-mode-card b .ico-tiles,.drill-mode-card.wd-mode-card b .ico-bolt{width:15px;height:15px;vertical-align:-2px;margin-right:3px;}',
    '.drill-mode-card .drill-mode-badge{position:static;top:auto;right:auto;display:inline-flex;align-items:center;align-self:flex-start;margin-bottom:6px;}',
    '.drill-mode-card b{padding-right:0;}',
    '.drill-mode-card.wd-mode-tiles{background:#18181B;border-color:#18181B;border-top-color:var(--hg-volt);color:#fff;}',
    '.drill-mode-card.wd-mode-tiles b{color:#fff;font-size:calc(16px * var(--fz, 1));}',
    '.drill-mode-card.wd-mode-tiles span{color:rgba(255,255,255,.72);}',
    '.drill-mode-card.wd-mode-tiles em{color:var(--hg-volt);}',
    '.drill-mode-card.wd-mode-tiles .drill-mode-badge{background:var(--hg-volt);color:#141416;border-color:#141416;}',
    '.drill-mode-card.wd-mode-quick{background:var(--hg-volt);border-color:#141416;border-top-color:#141416;color:#141416;}',
    '.drill-mode-card.wd-mode-quick b{color:#141416;font-size:calc(16px * var(--fz, 1));}',
    '.drill-mode-card.wd-mode-quick span{color:rgba(20,20,22,.72);}',
    '.drill-mode-card.wd-mode-quick em{color:#141416;}',
    '.drill-mode-card.wd-mode-quick .drill-mode-badge{background:#141416;color:var(--hg-volt);border-color:#141416;}',
    '.wd-mode-note{margin:-3px 0 13px;font-family:var(--font-mono);font-size:calc(9.5px * var(--fz, 1));letter-spacing:.08em;color:var(--ink3);}',
    '.wd-inherit-badge{display:inline-block;margin-left:6px;padding:2px 7px;border:1px solid var(--line);background:var(--surface-2);color:var(--ink2);letter-spacing:.03em;}',
    '.wd-title-badge{flex:0 1 auto;min-width:0;margin-left:1px;padding:0;border:0;background:transparent;color:var(--ink2);font-family:var(--font-sans);font-size:calc(12px * var(--fz, 1));font-weight:500;line-height:1.4;letter-spacing:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}',
    '.wd-play{padding:12px;margin-bottom:8px;overflow:hidden;}',
    '.wd-play.wd-correct{animation:wdOkFlash .68s ease both;}',
    '.wd-play.wd-wrong{animation:wdShake .4s ease both;}',
    '@keyframes wdOkFlash{0%{box-shadow:inset 0 0 0 2px var(--green),0 0 0 0 rgba(24,121,78,.28)}100%{box-shadow:var(--shadow)}}',
    '@keyframes wdShake{0%,100%{transform:translateX(0)}18%{transform:translateX(-5px)}36%{transform:translateX(5px)}54%{transform:translateX(-3px)}72%{transform:translateX(3px)}}',
    /* Flatten inner chrome so the play card is one surface, not a stack of boxes. */
    '.wd-play .tile-tray{border:0;border-bottom:1px solid var(--line-strong);background:transparent;padding:0 0 8px;}',
    '.wd-play .tile-bank{margin-top:12px;padding-bottom:2px;}',
    /* Once solved/revealed every bank chip is disabled: collapse the dead
       grid so feedback + word card stay on one screen. */
    '.wd-play.wd-locked .tile-bank{display:none;}',
    '.wd-play .wd-feedback{border:0;border-left:3px solid var(--line-strong);background:transparent;padding:8px 0 2px 11px;margin-top:10px;}',
    '.wd-play .wd-feedback.ok{border-color:transparent;border-left-color:var(--green);background:transparent;}',
    '.wd-play .wd-feedback.bad{border-color:transparent;border-left-color:var(--red);background:transparent;}',
    '.wd-play .wd-word-card{border:0;border-top:1px solid var(--line);background:transparent;box-shadow:none;padding:10px 2px 0;}',
    /* Light recessed tab track instead of the pitch-black active pill. */
    '.wd-prompt-tabs{display:grid;grid-template-columns:1fr 1fr;gap:4px;margin-bottom:8px;padding:3px;border:1px solid var(--line);background:var(--bg2);}',
    '.wd-prompt-tab{height:28px;border:1px solid transparent;background:transparent;color:var(--ink2);font-size:calc(12.5px * var(--fz, 1));font-weight:700;letter-spacing:.03em;}',
    '.wd-prompt-tab.on{background:var(--card);border:1px solid var(--line);color:var(--ink);font-weight:700;}',
    '.wd-prompt-tab:active{transform:translateY(1px);}',
    '.wd-prompt-body{display:flex;align-items:center;gap:12px;min-height:0;padding:10px 12px;background:transparent;border:0;}',
    '.wd-audio-orb{flex:none;width:50px;height:50px;display:grid;place-items:center;padding:0;border:1px solid var(--ink);background:var(--surface-2);color:var(--ink);}',
    '.wd-audio-orb .px-spk{width:23px;height:20px;}',
    '.wd-audio-orb .ico-spk{width:23px;height:23px;}',
    '.wd-audio-orb:active{background:var(--signal-tint);border-color:var(--signal);}',
    '.wd-prompt-main{flex:1;min-width:0;}',
    '.wd-prompt-kicker{font-family:var(--font-mono);font-size:calc(9px * var(--fz, 1));font-weight:700;letter-spacing:.14em;color:var(--ink3);text-transform:uppercase;}',
    '.wd-prompt-word{margin-top:3px;font-family:var(--font-jp);font-size:calc(27px * var(--fz, 1));font-weight:700;line-height:1.15;color:var(--ink);word-break:break-all;letter-spacing:.01em;}',
    '.wd-prompt-meaning{margin-top:5px;font-size:calc(14px * var(--fz, 1));line-height:1.55;color:var(--ink2);display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;}',
    '.wd-mora-count{margin-top:5px;font-family:var(--font-mono);font-size:calc(10.5px * var(--fz, 1));letter-spacing:.04em;color:var(--ink2);}',
    '.tile-slot.bad{border-color:var(--red);background:var(--red-bg);color:var(--red);}',
    '.tile-slot.good{border-color:var(--green);background:var(--green-bg);color:var(--green);}',
    '.tile-chip.hint{outline:2px solid var(--signal);outline-offset:1px;animation:wdPulse .8s ease 2;}',
    '@keyframes wdPulse{0%,100%{background:var(--card)}50%{background:var(--signal-tint)}}',
    '.wd-tools{display:flex;align-items:stretch;gap:7px;margin-top:11px;}',
    '.wd-tools .btn{flex:1;min-width:0;padding:10px 6px;font-size:calc(13px * var(--fz, 1));letter-spacing:.01em;}',
    /* Compact thumb dock: monochrome icons, crisp aligned labels, ~117px tall
       so the play area keeps every pixel above it. `body` prefix matches the
       authoritative app.css dock rules; this sheet is injected after it. */
    'body .hg-thumb-dock{padding:8px max(13px,env(safe-area-inset-left)) calc(14px + env(safe-area-inset-bottom)) max(13px,env(safe-area-inset-right));}',
    'body .htd-inner{gap:6px;}',
    'body .htd-tool{min-height:40px;padding:5px 8px;gap:6px;font-size:calc(13px * var(--fz));}',
    'body .htd-tool span{white-space:nowrap;}',
    'body .htd-tool .htd-glyph{font-size:calc(16px * var(--fz, 1));line-height:1;}',
    'body .htd-tool .px-spk{width:18px;height:15.5px;vertical-align:middle;}',
    'body .htd-tool .ico-spk{flex:none;width:18px;height:18px;}',
    'body .htd-tool .ico-slow,body .htd-tool .ico-hint{flex:none;width:16px;height:16px;}',
    'body .htd-primary{min-height:48px;padding:9px 14px;font-size:calc(15.5px * var(--fz));}',
    '.wd-feedback{margin-top:12px;padding:10px 11px;border:1px solid var(--line);background:var(--surface-2);}',
    '.wd-feedback.ok{border-color:var(--green-border);background:var(--green-bg);}',
    '.wd-feedback.bad{border-color:var(--red-border);background:var(--red-bg);}',
    '.wd-feedback-hd{display:flex;align-items:baseline;justify-content:space-between;gap:8px;font-size:calc(13px * var(--fz, 1));font-weight:800;line-height:1.3;}',
    '.wd-feedback.ok .wd-feedback-hd{color:var(--green);}',
    '.wd-feedback.bad .wd-feedback-hd{color:var(--red);}',
    '.wd-feedback-meta{font-family:var(--font-mono);font-size:calc(11px * var(--fz, 1));font-weight:700;letter-spacing:.03em;color:var(--ink3);text-align:right;}',
    '.wd-feedback-text{margin-top:5px;font-size:calc(13.5px * var(--fz, 1));line-height:1.6;color:var(--ink2);}',
    '.wd-feedback-actions{display:grid;grid-template-columns:1fr 1fr;gap:6px;margin-top:9px;}',
    '.wd-feedback-actions .btn{padding:11px 6px;font-size:calc(13px * var(--fz, 1));}',
    '.wd-word-card{margin-top:8px;padding:12px;border:1px solid var(--line-strong);background:var(--card);}',
    '.wd-word-main{display:flex;align-items:center;flex-wrap:wrap;gap:8px;}',
    '.wd-word-kanji{font-family:var(--font-jp);font-size:calc(26px * var(--fz, 1));font-weight:700;line-height:1.1;color:var(--ink);}',
    '.wd-word-reading{font-family:var(--font-jp);font-size:calc(16px * var(--fz, 1));font-weight:700;line-height:1;color:var(--ink2);border-bottom:1px solid var(--line-strong);padding-bottom:2px;}',
    '.wd-word-srs{margin-left:auto;font-family:var(--font-mono);font-size:calc(10px * var(--fz, 1));line-height:1.4;letter-spacing:.03em;color:var(--ink3);text-align:right;}',
    '.wd-word-meaning{margin-top:6px;font-size:calc(13.5px * var(--fz, 1));line-height:1.6;color:var(--ink2);}',
    '.wd-example{display:flex;align-items:flex-start;gap:6px;margin-top:6px;padding-top:6px;border-top:1px dashed var(--line);}',
    '.wd-example .ex-label{flex:none;padding-top:3px;font-family:var(--font-mono);font-size:calc(9px * var(--fz, 1));letter-spacing:.1em;color:var(--ink3);}',
    '.wd-example .kara-box{flex:1;min-width:0;padding:5px 8px;border-left-width:2px;font-size:calc(13px * var(--fz, 1));line-height:1.7;letter-spacing:.02em;}',
    '.wd-example .mini-speak{flex:none;margin-top:2px;}',
    '.wd-quick-card{position:relative;perspective:1100px;touch-action:pan-y;outline:none;cursor:pointer;}',
    '.wd-quick-card .qcard-inner{min-height:330px;min-height:clamp(330px,52vh,470px);}',
    '.wd-quick-card.flipped .qcard-inner{transform:rotateY(180deg);}',
    '.wd-quick-card .qcard-flip{justify-content:flex-start;align-items:stretch;text-align:left;padding:15px;overflow:auto;}',
    '.wd-quick-card .wd-quick-front{align-items:center;justify-content:center;text-align:center;}',
    '.wd-quick-card .qcard-word{font-size:clamp(40px,12vw,62px);font-weight:700;word-break:break-word;overflow-wrap:anywhere;}',
    '.wd-quick-top{display:flex;align-items:center;justify-content:space-between;gap:8px;width:100%;}',
    '.wd-card-index{font-family:var(--font-mono);font-size:calc(9.5px * var(--fz, 1));font-weight:700;letter-spacing:.1em;color:var(--ink3);}',
    '.wd-quick-front-main{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:9px;flex:1;min-height:0;width:100%;padding:10px 0;}',
    '.wd-front-hint{max-width:270px;font-family:var(--font-sans);font-size:calc(13px * var(--fz, 1));font-weight:500;letter-spacing:.02em;line-height:1.5;color:var(--ink2);text-transform:none;}',
    '.wd-quick-foot{display:flex;align-items:center;justify-content:space-between;gap:8px;width:100%;margin-top:auto;padding-top:9px;border-top:1px solid var(--line);}',
    '.wd-flip-btn{height:34px;padding:0 13px;border:1px solid var(--line-strong);background:var(--surface-2);color:var(--ink);font-size:calc(13px * var(--fz, 1));font-weight:700;letter-spacing:.03em;}',
    '.wd-flip-btn:active{background:var(--ink);color:var(--card);}',
    '.wd-quick-back .qcard-word{font-size:calc(26px * var(--fz, 1));text-align:left;line-height:1.2;}',
    '.wd-reading-row{display:flex;align-items:stretch;gap:6px;margin:9px 0 6px;}',
    '.wd-quick-card:not(.flipped) .wd-quick-back .kara-box{display:none;}',
    '.wd-reading-row .kara-box{flex:1;min-width:0;margin:0;padding:9px 11px;font-size:clamp(20px,6vw,27px);line-height:1.75;}',
    '.wd-reading-row .mini-speak{flex:none;align-self:center;}',
    '.wd-quick-card.flipped .wd-reading-row .kara-box .mo{animation:wdKaraSweep .56s ease both;animation-delay:calc(var(--i,0) * .06s);}',
    '@keyframes wdKaraSweep{0%,42%{background:var(--signal);color:var(--signal-ink)}100%{background:transparent;color:var(--ink)}}',
    '.wd-quick-back .qcard-mean{font-size:calc(14.5px * var(--fz, 1));line-height:1.7;text-align:left;}',
    '.wd-swipes{display:flex;justify-content:space-between;gap:10px;margin:8px 1px 0;font-family:var(--font-mono);font-size:calc(9px * var(--fz, 1));letter-spacing:.06em;color:var(--ink3);}',
    '.wd-quick-actions{margin-top:10px;}',
    '.wd-quick-actions .qcard-btn-bad,.wd-quick-actions .qcard-btn-hard,.wd-quick-actions .qcard-btn-ok{min-height:56px;display:flex;align-items:center;justify-content:center;gap:4px;font-size:calc(13px * var(--fz, 1));}',
    '.wd-quick-actions .qcard-btn-bad b,.wd-quick-actions .qcard-btn-hard b,.wd-quick-actions .qcard-btn-ok b{font-family:var(--font-display);font-size:calc(15px * var(--fz, 1));font-weight:800;}',
    '.wd-quick-card.wd-dragging{cursor:grabbing;}',
    '.wd-quick-card.wd-out-left{animation:wdOutLeft .22s ease both;}',
    '.wd-quick-card.wd-out-right{animation:wdOutRight .22s ease both;}',
    '.wd-quick-card.wd-out-up{animation:wdOutUp .22s ease both;}',
    '@keyframes wdOutLeft{to{transform:translateX(-64px) rotate(-2deg);opacity:0}}',
    '@keyframes wdOutRight{to{transform:translateX(64px) rotate(2deg);opacity:0}}',
    '@keyframes wdOutUp{to{transform:translateY(-18px);opacity:0}}',
    '.wd-summary{padding:18px 16px;}',
    '.wd-summary-eyebrow{font-family:var(--font-mono);font-size:calc(9.5px * var(--fz, 1));font-weight:700;letter-spacing:.18em;color:var(--ink3);}',
    '.wd-summary h2{margin:7px 0 4px;font-size:calc(24px * var(--fz, 1));font-weight:800;line-height:1.1;color:var(--ink);}',
    '.wd-summary-sub{font-size:calc(13px * var(--fz, 1));line-height:1.6;color:var(--ink2);}',
    '.wd-summary-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:6px;margin:16px 0 12px;}',
    '.wd-summary-stat{padding:10px 5px;border:1px solid var(--line);background:var(--surface-2);text-align:center;}',
    '.wd-summary-stat b{display:block;font-family:var(--font-display);font-size:calc(25px * var(--fz, 1));font-weight:800;line-height:1;color:var(--ink);}',
    '.wd-summary-stat span{display:block;margin-top:4px;font-size:calc(12px * var(--fz, 1));font-weight:700;color:var(--ink3);}',
    '.wd-summary-stat.easy{border-color:var(--green-border);background:var(--green-bg);}',
    '.wd-summary-stat.easy b{color:var(--green);}',
    '.wd-summary-stat.hard{border-color:var(--signal-border);background:var(--signal-tint);}',
    '.wd-summary-stat.hard b{color:var(--gold);}',
    '.wd-summary-stat.again{border-color:var(--red-border);background:var(--red-bg);}',
    '.wd-summary-stat.again b{color:var(--red);}',
    '.wd-summary-rate{display:flex;align-items:center;gap:8px;font-family:var(--font-mono);font-size:calc(9px * var(--fz, 1));letter-spacing:.04em;color:var(--ink3);}',
    '.wd-summary-rate i{flex:1;height:4px;display:block;background:var(--line);overflow:hidden;}',
    '.wd-summary-rate i b{display:block;height:100%;background:var(--green);}',
    '.wd-summary-actions{display:flex;flex-direction:column;gap:7px;margin-top:14px;}',
    '.wd-summary-actions .btn{width:100%;padding:11px 10px;font-size:calc(12.5px * var(--fz, 1));}',
    '.wd-empty{padding:20px 16px;text-align:center;}',
    '.wd-empty-mark{font-family:var(--font-display);font-size:calc(34px * clamp(0.92, var(--fz, 1), 1.08));font-weight:800;line-height:1;color:var(--ink3);}',
    '.wd-empty h2{margin:8px 0 4px;font-size:calc(18px * var(--fz, 1));font-weight:800;color:var(--ink);}',
    '.wd-empty p{margin:0 auto;max-width:290px;font-size:calc(13px * var(--fz, 1));line-height:1.7;color:var(--ink2);}',
    '.wd-empty .wd-summary-actions{margin-top:15px;}',
    '@media (max-width:360px){.drill-mode-card.wd-mode-card{min-height:128px;padding:11px 10px 10px;}.drill-mode-card.wd-mode-card b{font-size:calc(14px * var(--fz, 1));}.drill-mode-card.wd-mode-card span{font-size:calc(12px * var(--fz, 1));}.wd-prompt-word{font-size:calc(25px * var(--fz, 1));}.tile-chip{min-height:50px;min-width:48px;font-size:calc(21px * var(--fz, 1));}.wd-quick-actions .qcard-btn-bad,.wd-quick-actions .qcard-btn-hard,.wd-quick-actions .qcard-btn-ok{font-size:calc(15px * var(--fz, 1));min-height:54px;}}',
    '@media (prefers-reduced-motion:reduce){.wd-play.wd-correct,.wd-play.wd-wrong,.wd-quick-card,.wd-quick-card .qcard-inner,.wd-quick-card.wd-out-left,.wd-quick-card.wd-out-right,.wd-quick-card.wd-out-up,.wd-quick-card.flipped .wd-reading-row .kara-box .mo,.tile-chip.hint{animation:none!important;transition:none!important;}}'
  ].join('\n');

  function ensureStyles() {
    if (!global.document || !global.document.createElement) return;
    if (global.document.getElementById('yq-word-drills-style')) return;
    var style = global.document.createElement('style');
    style.id = 'yq-word-drills-style';
    style.type = 'text/css';
    style.textContent = CSS;
    var head = global.document.head || global.document.documentElement;
    if (head) head.appendChild(style);
  }

  // ---------------------------------------------------------------- speakers
  /** The exact kana reading for a word, whatever field it arrived in. */
  function wordReading(word) {
    if (!word) return '';
    if (word.kana) return String(word.kana);
    if (word.r) return String(word.r);
    if (word.reading) return String(word.reading);
    return '';
  }

  // Monochrome inline icons only: raw OS emojis (speaker / turtle / puzzle /
  // keyboard / bulb / bolt) render as cartoon color glyphs on Android and
  // break the Hypergryph chrome. Every helper falls back to a crisp
  // currentColor SVG, never to an emoji.
  var ICO_ATTRS = ' viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"';

  function speakerIconHtml() {
    if (YQ && typeof YQ.speakerIcon === 'function') {
      try {
        var html = YQ.speakerIcon();
        if (html) return html;
      } catch (e) { /* fall through */ }
    }
    return '<svg class="ico-spk"' + ICO_ATTRS + '><path d="M11 5 6 9H3v6h3l5 4z"/><path d="M15.5 8.5a5 5 0 0 1 0 7"/><path d="M18.5 5.5a9 9 0 0 1 0 13"/></svg>';
  }

  function slowIconHtml() {
    if (YQ && typeof YQ.slowIcon === 'function') {
      try {
        var slow = YQ.slowIcon();
        if (slow) return slow;
      } catch (e2) { /* fall through */ }
    }
    return '<svg class="ico-slow"' + ICO_ATTRS + '><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>';
  }

  function tilesIconHtml() {
    return '<svg class="ico-tiles"' + ICO_ATTRS + '><rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/><rect x="14" y="14" width="7" height="7"/></svg>';
  }

  function boltIconHtml() {
    return '<svg class="ico-bolt"' + ICO_ATTRS + '><path d="M13 2 4 14h6l-1 8 9-12h-6z"/></svg>';
  }

  function keysIconHtml() {
    return '<svg class="ico-keys"' + ICO_ATTRS + '><rect x="2" y="5" width="20" height="14" rx="1"/><path d="M6 9h.01M10 9h.01M14 9h.01M18 9h.01M6 12.5h.01M10 12.5h.01M14 12.5h.01M18 12.5h.01M8 16h8"/></svg>';
  }

  function hintIconHtml() {
    return '<svg class="ico-hint"' + ICO_ATTRS + '><path d="M9 18h6"/><path d="M10 21h4"/><path d="M12 3a6 6 0 0 0-4 10.5c.8.7 1.3 1.5 1.5 2.5h5c.2-1 .7-1.8 1.5-2.5A6 6 0 0 0 12 3z"/></svg>';
  }

  function speakerBtn(text, label, opts) {
    opts = opts || {};
    var value = String(text == null ? '' : text);
    if (!value) return '';
    if (YQ && typeof YQ.speechButton === 'function') {
      try {
        var html = YQ.speechButton('mini-speak', label || '朗读', value, opts);
        if (html) return html;
      } catch (e) { /* fall through */ }
    }
    var icon = speakerIconHtml();
    return '<button type="button" class="mini-speak" data-act="speak" data-ja="1" data-text="' + esc(value) + '"' +
      (opts.isKana ? ' data-kana="1"' : '') +
      (opts.reading ? ' data-reading="' + esc(opts.reading) + '"' : '') +
      ' aria-label="' + esc(label || '朗读') + '">' + icon + '</button>';
  }

  function karaokeFor(text) {
    var raw = String(text == null ? '' : text);
    if (YQ && typeof YQ.karaokeHtml === 'function') {
      try {
        var html = YQ.karaokeHtml(raw);
        if (html != null) return html;
      } catch (e) { /* fall through */ }
    }
    return esc(raw);
  }

  function readingKara(word) {
    var reading = wordReading(word) || String(word && word.w || '');
    var moras = splitMoras(reading);
    if (!moras.length) return karaokeFor(reading);
    return moras.map(function (mora, index) {
      return '<span class="mo" data-m="' + index + '" style="--i:' + index + '">' + esc(mora) + '</span>';
    }).join('');
  }

  function visibleSpeakerEl() {
    if (!global.document || typeof global.document.querySelector !== 'function') return null;
    var page = global.document.querySelector('.wd-page');
    if (!page) return null;
    var card = page.querySelector('.wd-quick-card');
    if (card) {
      var flipped = false;
      try { flipped = card.classList.contains('flipped'); } catch (e) { /* ignore */ }
      var face = card.querySelector(flipped ? '.wd-quick-back' : '.wd-quick-front');
      var hit = face && face.querySelector('.speak-btn, .mini-speak, [data-act="speak"]');
      if (hit) return hit;
    }
    return page.querySelector('.wd-audio-orb, .wd-word-main .speak-btn, .wd-word-main .mini-speak, .wd-word-main [data-act="speak"], .speak-btn, .mini-speak');
  }

  function speakWord(word, slow, el) {
    if (!word || !YQ || typeof YQ.speak !== 'function') return;
    var reading = wordReading(word);
    var text = reading || String(word.w || '');
    if (!text) return;
    // Vocabulary is always spoken from its exact kana reading. A completed
    // word uses a clear learner pace (0.88x) so adjacent vowels such as
    // あお / あう keep their two mora; the slow control still drops to 0.72x.
    var opts = { isJa: true, user: true, reading: reading };
    opts.rate = slow ? 0.72 : 0.88;
    var btn = visibleSpeakerEl() || (el && el.classList ? el : null);
    if (btn) opts.el = btn;
    try {
      var task = YQ.speak(text, opts);
      if (task && typeof task.catch === 'function') task.catch(function () {});
    } catch (e) { /* ignore */ }
  }

  // ---------------------------------------------------------------- mode bar
  function modeBarHref(mode, level) {
    return '#/word-drill?mode=' + encodeURIComponent(normalizeMode(mode)) +
      '&level=' + encodeURIComponent(normalizeScope(level));
  }

  /** Two Hypergryph launch cards for /learn/words. */
  function renderModeBar(opts) {
    ensureStyles();
    if (typeof opts === 'string') opts = { level: opts };
    opts = opts || {};
    var requested = opts.level == null || opts.level === '' ? '' : normalizeScope(opts.level);
    var explicitGrade = /^(N[1-5]|LEARNED)$/.test(requested);
    var unlocked = explicitGrade ? [] : unlockedCandidates(80);
    var inherited = !explicitGrade && unlocked.length > 0;
    var level = inherited ? 'UNLOCKED' : normalizeScope(opts.level || defaultLevel());
    var label = scopeLabel(level);
    var inheritBadge = inherited
      ? '<span class="wd-inherit-badge">已继承 ' + unlocked.length + ' 个可拼词</span>'
      : '';
    return '<section class="wd-mode-bar" aria-label="单词训练模式">' +
      '<div class="drill-modes wd-mode-grid">' +
        '<a class="drill-mode-card wd-mode-card wd-mode-tiles" data-word-mode="tiles" data-level="' + esc(level) + '" href="' + esc(modeBarHref('tiles', level)) + '" aria-label="字块拼词，范围' + esc(label) + '">' +
          '<span class="drill-mode-badge">01 // TILES</span>' +
          '<b>' + tilesIconHtml() + ' 字块拼词</b>' +
          '<span>听音/看义点选假名块拼词 · 零打字摩擦</span>' +
          '<em>MORA ASSEMBLY // 启动</em>' +
        '</a>' +
        '<a class="drill-mode-card wd-mode-card wd-mode-quick" data-word-mode="quick" data-level="' + esc(level) + '" href="' + esc(modeBarHref('quick', level)) + '" aria-label="卡片快刷，范围' + esc(label) + '">' +
          '<span class="drill-mode-badge">02 // QUICK</span>' +
          '<b>' + boltIconHtml() + ' 卡片快刷</b>' +
          '<span>三档极速自评 · 联动 FSRS 与已学单词</span>' +
          '<em>RAPID TRIAGE // 启动</em>' +
        '</a>' +
      '</div>' +
      '<div class="wd-mode-note">WORD DRILL // 当前范围 ' + esc(label) + inheritBadge + '</div>' +
    '</section>';
  }

  // ------------------------------------------------------------------ shell
  function progressInfo() {
    var total = session ? session.words.length : 0;
    var done = !!(session && session.done);
    var current = 0;
    if (total) current = done ? total : Math.min(total, session.i + 1);
    var per = session && session.mode === 'quick' ? 0.35 : 0.8;
    var remain = 0;
    if (total && !done) remain = Math.max(1, Math.ceil((total - session.i) * per));
    var pct = total ? Math.round((done ? total : current) / total * 100) : 0;
    var remainLabel = done ? '已完成' : (total ? '剩余约 ' + remain + ' 分钟' : '暂无词条');
    return { current: current, total: total, remain: remain, pct: pct, label: remainLabel };
  }

  function renderTopbar() {
    var info = progressInfo();
    var quick = session.mode === 'quick';
    var titleBadge = session.title
      ? '<span class="wd-title-badge">' + esc(session.title) + '</span>'
      : '';
    return '<div class="wd-topbar">' +
      '<button type="button" class="wd-back" data-wd-act="back" data-drill-exit="word" aria-label="返回单词页">‹ 返回</button>' +
      '<div class="wd-topmain">' +
        '<div class="wd-eyebrow">' + (quick ? 'WORD DRILL // QUICK TRIAGE' : 'WORD DRILL // MORA ASSEMBLY') + '</div>' +
        '<div class="wd-title">' + (quick ? boltIconHtml() : tilesIconHtml()) +
          '<span class="wd-title-text">' + (quick ? '卡片快刷' : '字块拼词') + '</span>' + titleBadge + '</div>' +
      '</div>' +
      '<div class="wd-progress"><b>' + info.current + ' / ' + info.total + '</b><span>' + esc(info.label) + '</span></div>' +
      '<button type="button" class="btn ghost xs wd-guide-btn" data-act="openPageGuide">引导</button>' +
    '</div>';
  }

  function renderScopes() {
    return '<div class="wd-scopes" role="tablist" aria-label="词库范围">' +
      SCOPES.map(function (scope) {
        var active = session.level === scope.id;
        return '<button type="button" class="chip' + (active ? ' on' : '') + '" role="tab" aria-selected="' +
          (active ? 'true' : 'false') + '" data-wd-act="scope" data-level="' + scope.id + '">' + esc(scope.label) + '</button>';
      }).join('') +
    '</div>';
  }

  function renderPage() {
    var info = progressInfo();
    var hasDock = session.words.length > 0 && !session.done;
    var stage;
    if (!session.words.length) stage = renderEmpty();
    else if (session.done) stage = renderSummary();
    else stage = session.mode === 'quick' ? renderQuick() : renderTiles();

    // A campaign/lesson preset deck is a locked word set: the scope filter bar
    // is redundant there, so drop it and give those ~44px back to the card.
    var scopes = session.preset ? '' : renderScopes();

    return '<div class="pad wd-page' + (hasDock ? ' wd-with-dock' : '') + (session.preset ? ' wd-preset' : '') +
      '" data-wd-mode="' + session.mode + '" data-wd-level="' + esc(session.level) +
      '" data-wd-ime="' + (session.ime === 'flick' ? 'flick' : 'tiles') + '">' +
      renderTopbar() +
      scopes +
      '<div class="wd-track"><i style="width:' + info.pct + '%"></i></div>' +
      '<div class="wd-stage">' + stage + '</div>' +
    '</div>';
  }

  function renderEmpty() {
    var learned = session.level === 'LEARNED';
    var switchTo = session.level === 'N5' ? 'ALL' : 'N5';
    var message = learned
      ? (session.mode === 'quick'
        ? '已学单词里还没有可快刷的词条。先去背几个词、复习几张卡，或切换到 N5 词库。'
        : '已学单词里还没有 2–8 拍的可用词条。先去背几个词、复习几张卡，或切换到 N5 词库。')
      : (session.mode === 'quick'
        ? '这个范围暂时没有可快刷的词条，换一个级别试试。'
        : '这个范围暂时没有 2–8 拍的词条，换一个级别试试。');
    return '<div class="card wd-empty">' +
      '<div class="wd-empty-mark">◇</div>' +
      '<h2>暂无可用词条</h2>' +
      '<p>' + esc(message) + '</p>' +
      '<div class="wd-summary-actions">' +
        '<button type="button" class="btn primary" data-wd-act="scope" data-level="' + switchTo + '">切换到 ' + esc(switchTo === 'ALL' ? '全部词库' : switchTo) + '</button>' +
        '<button type="button" class="btn ghost" data-wd-act="back">返回单词页</button>' +
      '</div>' +
    '</div>';
  }

  // ------------------------------------------------------------------ tiles
  function renderPromptTabs() {
    return '<div class="wd-prompt-tabs" role="tablist" aria-label="提示方式">' +
      '<button type="button" class="wd-prompt-tab' + (session.prompt === 'audio' ? ' on' : '') + '" data-wd-act="prompt" data-prompt="audio">听音拼词</button>' +
      '<button type="button" class="wd-prompt-tab' + (session.prompt !== 'audio' ? ' on' : '') + '" data-wd-act="prompt" data-prompt="meaning">看义拼词</button>' +
    '</div>';
  }

  function renderPromptBody(word, tile) {
    var meaning = String(word.m || '（暂无释义）');
    var count = '<div class="wd-mora-count">共 ' + tile.target.length + ' 拍 · 2–8 拍词库</div>';
    if (session.prompt === 'meaning') {
      return '<div class="wd-prompt-body">' +
        '<div class="wd-prompt-main">' +
          '<div class="wd-prompt-kicker">看义拼词 · KANJI HINT</div>' +
          '<div class="wd-prompt-word">' + esc(word.w) + '</div>' +
          '<div class="wd-prompt-meaning">' + esc(meaning) + '</div>' +
          count +
        '</div>' +
      '</div>';
    }
    return '<div class="wd-prompt-body">' +
      '<button type="button" class="wd-audio-orb" data-wd-act="replay" aria-label="重听读音">' +
        speakerIconHtml() +
      '</button>' +
      '<div class="wd-prompt-main">' +
        '<div class="wd-prompt-kicker">听音拼词 · LISTEN</div>' +
        '<div class="wd-prompt-meaning">' + esc(meaning) + '</div>' +
        count +
      '</div>' +
    '</div>';
  }

  function renderTray(tile) {
    var locked = tile.correct || tile.revealed;
    return '<div class="tile-tray-row">' +
      '<div class="tile-tray" role="group" aria-label="答案槽">' +
        tile.slots.map(function (id, index) {
          var item = bankItem(tile, id);
          if (!item) {
            return '<span class="tile-slot" aria-label="第 ' + (index + 1) + ' 拍空槽">·</span>';
          }
          var cls = 'tile-slot filled';
          if (tile.checked) {
            cls += item.mora === tile.target[index] ? ' good' : ' bad';
          }
          return '<button type="button" class="' + cls + '" data-wd-act="unslot" data-i="' + index + '" aria-label="第 ' +
            (index + 1) + ' 拍 ' + esc(item.mora) + '，点击撤回">' + esc(item.mora) + '</button>';
        }).join('') +
      '</div>' +
      (locked ? '' : '<button type="button" class="tile-clear" data-wd-act="clear" aria-label="清空重排">清空</button>') +
    '</div>';
  }

  function renderBank(tile) {
    var locked = tile.correct || tile.revealed;
    return '<div class="tile-bank" role="group" aria-label="假名块">' +
      tile.bank.map(function (item) {
        var cls = 'tile-chip' + (item.used ? ' used' : '');
        if (tile.hint && !item.used && item.mora === tile.target[0]) cls += ' hint';
        // The tile is also a native `speak` target: data-kana makes the
        // shared handler call YQ.speak(mora, { isKana: true }) for this one
        // mora, never for the whole word.
        return '<button type="button" class="' + cls + '" data-wd-act="tile" data-act="speak" data-kana="1" data-text="' +
          esc(item.mora) + '" data-id="' + esc(item.id) +
          '" data-decoy="' + (item.decoy ? '1' : '0') + '"' + (item.used || locked ? ' disabled' : '') +
          ' aria-label="朗读假名 ' + esc(item.mora) + '，点击拼入">' +
          esc(item.mora) + '</button>';
      }).join('') +
    '</div>';
  }

  function renderImeSwitch() {
    var flick = !!(session && session.ime === 'flick');
    return '<div class="wd-ime-switch" role="group" aria-label="输入方式">' +
      '<button type="button" class="wd-ime-pill' + (flick ? '' : ' on') + '" data-wd-act="ime" data-ime="tiles" aria-pressed="' +
        (flick ? 'false' : 'true') + '">' + tilesIconHtml() + ' 字块点选</button>' +
      '<button type="button" class="wd-ime-pill' + (flick ? ' on' : '') + '" data-wd-act="ime" data-ime="flick" aria-pressed="' +
        (flick ? 'true' : 'false') + '">' + keysIconHtml() + ' 日语 9 键</button>' +
    '</div>';
  }

  function renderFlickHost(tile, word) {
    if (tile && (tile.correct || tile.revealed)) {
      return '<div id="wd-flick-host" class="wd-flick-host is-locked">✓ 9 键拼写完成</div>';
    }
    return '<div id="wd-flick-host" class="wd-flick-host"></div>' +
      '<div class="wd-flick-actions">' +
        '<button type="button" class="wd-flick-tip" data-wd-act="flickHint">' + hintIconHtml() + ' 提示下一拍</button>' +
        '<button type="button" class="wd-flick-check" data-wd-act="flickCheck">确认 ✓</button>' +
      '</div>';
  }

  function renderWordCard(word, result) {
    var example = String(word.ex || '');
    var srsNote = '';
    if (result && result.intervalLabel) {
      srsNote = 'FSRS<br>' + esc(result.intervalLabel);
    } else if (srsEngine()) {
      srsNote = '已联动<br>FSRS';
    }
    return '<div class="wd-word-card">' +
      '<div class="wd-word-main">' +
        '<span class="wd-word-kanji">' + esc(word.w) + '</span>' +
        '<span class="wd-word-reading">' + esc(word.r) + '</span>' +
        speakerBtn(wordReading(word) || word.w, '朗读单词', { isJa: true, reading: wordReading(word) }) +
        '<span class="wd-word-srs">' + srsNote + '</span>' +
      '</div>' +
      '<div class="wd-word-meaning">' + esc(word.m || '（暂无释义）') + '</div>' +
      (example
        ? '<div class="wd-example" data-kara="1">' +
            '<span class="ex-label">例</span>' +
            '<div class="kara-box" data-kara="1">' + karaokeFor(example) + '</div>' +
            speakerBtn(example, '朗读例句', { isJa: true }) +
          '</div>'
        : '') +
    '</div>';
  }

  function renderTilesFeedback(tile, word) {
    if (!tile.checked) return '';
    var hasSrs = !!srsEngine();
    if (tile.correct) {
      var label = tile.grade === 4 ? '轻松' : '良好';
      return '<div class="wd-feedback ok">' +
        '<div class="wd-feedback-hd"><span>✓ 拼对了</span><span class="wd-feedback-meta">' +
          (tile.gradeResult && tile.gradeResult.intervalLabel ? esc(tile.gradeResult.intervalLabel) : label) +
        '</span></div>' +
        '<div class="wd-feedback-text">' + (hasSrs ? '已按「' + label + '」记入 FSRS，单词会进入「已学单词」。' : '已标记为已学单词。') + '</div>' +
      '</div>' + renderWordCard(word, tile.gradeResult);
    }
    if (tile.revealed) {
      return '<div class="wd-feedback bad">' +
        '<div class="wd-feedback-hd"><span>答案已揭示</span><span class="wd-feedback-meta">正确读音：' + esc(word.r) + '</span></div>' +
        '<div class="wd-feedback-text">' + (hasSrs ? '已按「重来」记入 FSRS，稍后会再次遇到。' : '这题已记为未掌握。') + '</div>' +
      '</div>' + renderWordCard(word, tile.gradeResult);
    }
    return '<div class="wd-feedback bad">' +
      '<div class="wd-feedback-hd"><span>✕ 还差一点</span><span class="wd-feedback-meta">正确读音：' + esc(word.r) + '</span></div>' +
      '<div class="wd-feedback-text">红色槽位是错拍。点已填槽位可撤回重排，或直接查看答案。</div>' +
      '<div class="wd-feedback-actions">' +
        '<button type="button" class="btn ghost" data-wd-act="retry">再试一次</button>' +
        '<button type="button" class="btn primary" data-wd-act="reveal">查看答案</button>' +
      '</div>' +
    '</div>';
  }

  function renderComfortDock(tile) {
    if (session.mode === 'quick') {
      var q = session.quick || {};
      if (!q.flipped) {
        return '<div class="hg-thumb-dock" aria-label="单手快刷操作区">' +
          '<div class="htd-inner">' +
            '<div class="htd-tools htd-tools-quick">' +
              '<button type="button" class="htd-tool" data-wd-act="replay" aria-label="重听发音">' + speakerIconHtml() + '<span>听发音</span></button>' +
              '<button type="button" class="htd-tool" data-wd-act="slow" aria-label="0.72× 慢速朗读">' + slowIconHtml() + '<span>慢速</span></button>' +
            '</div>' +
            '<button type="button" class="htd-primary ready" data-wd-act="flip">点击翻面看释义 →</button>' +
          '</div>' +
        '</div>';
      }
      return '<div class="hg-thumb-dock" aria-label="单手快刷操作区">' +
        '<div class="htd-inner">' +
          '<div class="qcard-actions wd-quick-actions">' +
            '<button type="button" class="qcard-btn-bad" data-wd-act="grade" data-wd-grade="1" data-wd-kind="again" aria-label="✕ 不会"><b>✕</b> <span>不会</span></button>' +
            '<button type="button" class="qcard-btn-hard" data-wd-act="grade" data-wd-grade="3" data-wd-kind="hard" aria-label="△ 吃力"><b>△</b> <span>吃力</span></button>' +
            '<button type="button" class="qcard-btn-ok" data-wd-act="grade" data-wd-grade="4" data-wd-kind="easy" aria-label="✓ 秒认"><b>✓</b> <span>秒认</span></button>' +
          '</div>' +
        '</div>' +
      '</div>';
    }

    var locked = !!(tile && (tile.correct || tile.revealed));
    if (locked) {
      return '<div class="hg-thumb-dock" aria-label="单手拼词操作区">' +
        '<div class="htd-inner">' +
          '<div class="htd-tools htd-tools-quick">' +
            '<button type="button" class="htd-tool" data-wd-act="replay" aria-label="重听读音">' + speakerIconHtml() + '<span>重听</span></button>' +
            '<button type="button" class="htd-tool" data-wd-act="slow" aria-label="0.72× 慢速朗读">' + slowIconHtml() + '<span>0.72× 慢速</span></button>' +
          '</div>' +
          '<button type="button" class="htd-primary ready" data-wd-act="next">下一词 →</button>' +
        '</div>' +
      '</div>';
    }
    var ready = !!(tile && tile.slots && tile.slots.length && tile.slots.every(function (id) { return !!id; }));
    if (tile && session && session.ime === 'flick') {
      var flickWant = normalizeKanaInput(tile.flickTarget || flickTargetFor(session.words[session.i]));
      ready = !!(normalizeKanaInput(tile.flickValue || '') && normalizeKanaInput(tile.flickValue || '') === flickWant);
    }
    return '<div class="hg-thumb-dock" aria-label="单手拼词操作区">' +
      '<div class="htd-inner">' +
        '<div class="htd-tools">' +
          '<button type="button" class="htd-tool" data-wd-act="replay" aria-label="重听读音">' + speakerIconHtml() + '<span>重听</span></button>' +
          '<button type="button" class="htd-tool" data-wd-act="slow" aria-label="0.72× 慢速朗读">' + slowIconHtml() + '<span>慢速</span></button>' +
          '<button type="button" class="htd-tool" data-wd-act="undo" aria-label="撤回上一拍"><span class="htd-glyph" aria-hidden="true">⌫</span><span>撤回</span></button>' +
          '<button type="button" class="htd-tool" data-wd-act="hint" aria-label="提示第一拍">' + hintIconHtml() + '<span>提示</span></button>' +
        '</div>' +
        '<button type="button" class="htd-primary' + (ready ? ' ready' : ' pending') + '" data-wd-act="check">核对答案 →</button>' +
      '</div>' +
    '</div>';
  }

  function renderTiles() {
    var word = session.words[session.i];
    if (!session.tiles || session.tiles.key !== wordKey(word)) {
      session.tiles = newTileState(word, session.pool);
    }
    var tile = session.tiles;
    if (session.ime === 'flick' && !flickAvailable()) session.ime = 'tiles';
    var flickOn = session.ime === 'flick' && flickAvailable();
    var locked = !!(tile.correct || tile.revealed);
    var playClass = tile.correct ? ' wd-correct' : (tile.checked && !tile.correct && !tile.revealed ? ' wd-wrong' : '');
    if (locked) playClass += ' wd-locked';
    // While the 9-key panel is live the tray never fills (the flick input row
    // is the answer display), so skip it and keep the whole drill on one
    // 390×844 screen. It returns with the filled answer once solved/revealed.
    var showTray = !flickOn || locked;
    return '<div class="card wd-play' + playClass + '" id="wd-play">' +
      renderPromptTabs() +
      renderPromptBody(word, tile) +
      (showTray ? renderTray(tile) : '') +
      renderImeSwitch() +
      (flickOn ? renderFlickHost(tile, word) : renderBank(tile)) +
      renderTilesFeedback(tile, word) +
    '</div>' +
    renderComfortDock(tile);
  }

  // ------------------------------------------------------------------ quick
  function renderQuick() {
    var word = session.words[session.i];
    var q = session.quick;
    var flipped = !!q.flipped;
    var total = session.words.length;
    var lv = word.lv || '—';
    var example = String(word.ex || '');

    var front = '<div class="qcard-flip wd-quick-front">' +
      '<div class="wd-quick-top">' +
        '<span class="badge badge-lvl">' + esc(lv) + '</span>' +
        '<span class="wd-card-index">' + pad2(session.i + 1) + ' / ' + pad2(total) + '</span>' +
      '</div>' +
      '<div class="wd-quick-front-main">' +
        '<div class="qcard-word">' + esc(word.w) + '</div>' +
        '<div class="qcard-hint wd-front-hint">轻触卡片翻面看释义与例句</div>' +
      '</div>' +
      '<div class="wd-quick-foot">' +
        speakerBtn(wordReading(word) || word.w, '朗读单词', { isJa: true, reading: wordReading(word) }) +
        '<button type="button" class="wd-flip-btn" data-wd-act="flip">翻面</button>' +
      '</div>' +
    '</div>';

    var back = '<div class="qcard-flip back wd-quick-back">' +
      '<div class="wd-quick-top">' +
        '<span class="badge badge-lvl">' + esc(lv) + '</span>' +
        '<span class="wd-card-index">KARAOKE // ' + pad2(session.i + 1) + '</span>' +
      '</div>' +
      '<div class="qcard-word">' + esc(word.w) + '</div>' +
      '<div class="wd-reading-row" data-kara="1">' +
        '<div class="kara-box" data-kara="1" aria-label="' + esc(word.r) + '">' + readingKara(word) + '</div>' +
        speakerBtn(wordReading(word) || word.w, '朗读读音', { isJa: true, reading: wordReading(word) }) +
      '</div>' +
      '<div class="qcard-mean">' + esc(word.m || '（暂无释义）') + '</div>' +
      (example
        ? '<div class="wd-example" data-kara="1">' +
            '<span class="ex-label">例</span>' +
            '<div class="kara-box" data-kara="1">' + karaokeFor(example) + '</div>' +
            speakerBtn(example, '朗读例句', { isJa: true }) +
          '</div>'
        : '') +
      '<div class="wd-quick-foot">' +
        speakerBtn(wordReading(word) || word.w, '朗读单词', { isJa: true, reading: wordReading(word) }) +
        '<button type="button" class="wd-flip-btn" data-wd-act="flip">收起</button>' +
      '</div>' +
    '</div>';

    return '<div class="wd-quick-card' + (flipped ? ' flipped' : '') + '" data-wd-act="flip" role="button" tabindex="0" aria-label="单词卡片，轻触翻面">' +
      '<div class="qcard-inner">' + front + back + '</div>' +
    '</div>' +
    '<div class="wd-swipes"><span>← 左滑 不会</span><span>右滑 秒认 →</span></div>' +
    renderComfortDock();
  }

  // ---------------------------------------------------------------- summary
  function renderSummary() {
    destroyFlick();
    celebrateOnce();
    var total = session.words.length;
    var hasSrs = !!srsEngine();
    if (session.mode === 'quick') {
      var results = session.quick.results;
      var easy = results.easy.length;
      var hard = results.hard.length;
      var again = results.again.length;
      var seen = easy + hard + again;
      var rate = seen ? Math.round(easy / seen * 100) : 0;
      return '<div class="card wd-summary">' +
        '<div class="wd-summary-eyebrow">QUICK TRIAGE // COMPLETE</div>' +
        '<h2>本组完成</h2>' +
        '<div class="wd-summary-sub">' + seen + ' 张卡片 · 秒认率 ' + rate + '% · ' + (hasSrs ? '已联动 FSRS 与已学单词' : '已记录本组学习结果') + '</div>' +
        '<div class="wd-summary-grid">' +
          '<div class="wd-summary-stat easy"><b>' + easy + '</b><span>秒认</span></div>' +
          '<div class="wd-summary-stat hard"><b>' + hard + '</b><span>吃力</span></div>' +
          '<div class="wd-summary-stat again"><b>' + again + '</b><span>不会</span></div>' +
        '</div>' +
        '<div class="wd-summary-rate"><span>RECALL</span><i><b style="width:' + rate + '%"></b></i><span>' + rate + '%</span></div>' +
        '<div class="wd-summary-actions">' +
          '<button type="button" class="btn primary" data-wd-act="againDeck">再刷一组</button>' +
          '<button type="button" class="btn ghost" data-wd-act="retryMissed"' + (again ? '' : ' disabled') + '>重练不会的词' + (again ? ' (' + again + ')' : '') + '</button>' +
          '<button type="button" class="btn ghost" data-wd-act="home">返回首页</button>' +
        '</div>' +
        (YQ.Progress && YQ.Progress.renderHandoffCard ? YQ.Progress.renderHandoffCard('words', { mode: session.mode, count: session.words.length }) : '') +
      '</div>';
    }

    var stats = session.stats;
    var retried = stats.retried;
    var firstTry = stats.firstTry;
    return '<div class="card wd-summary">' +
      '<div class="wd-summary-eyebrow">MORA ASSEMBLY // COMPLETE</div>' +
      '<h2>字块拼词完成</h2>' +
      '<div class="wd-summary-sub">' + total + ' 个词 · 已复习 ' + stats.graded + ' 个 · ' + (hasSrs ? 'FSRS 已更新' : '本组已记录') + '</div>' +
      '<div class="wd-summary-grid">' +
        '<div class="wd-summary-stat easy"><b>' + firstTry + '</b><span>一次拼对</span></div>' +
        '<div class="wd-summary-stat hard"><b>' + retried + '</b><span>重试</span></div>' +
        '<div class="wd-summary-stat again"><b>' + stats.revealed + '</b><span>看答案</span></div>' +
      '</div>' +
      '<div class="wd-summary-sub">一次拼对会按「轻松」、提示/重试后拼对按「良好」记入记忆曲线；揭示答案按「重来」。</div>' +
      '<div class="wd-summary-actions">' +
        '<button type="button" class="btn primary" data-wd-act="againDeck">再拼一组</button>' +
        '<button type="button" class="btn ghost" data-wd-act="retryMissed"' + (stats.wrongWords.length ? '' : ' disabled') + '>重练错词' + (stats.wrongWords.length ? ' (' + stats.wrongWords.length + ')' : '') + '</button>' +
        '<button type="button" class="btn ghost" data-wd-act="home">返回首页</button>' +
      '</div>' +
      (YQ.Progress && YQ.Progress.renderHandoffCard ? YQ.Progress.renderHandoffCard('words', { mode: session.mode, count: session.words.length }) : '') +
    '</div>';
  }

  // ------------------------------------------------------------------ paint
  function bindSwipe() {
    if (!session || session.mode !== 'quick' || session.done) return;
    if (!global.document) return;
    var card = global.document.querySelector('.wd-quick-card');
    if (!card || card.getAttribute('data-wd-swipe') === '1') return;
    card.setAttribute('data-wd-swipe', '1');
    var touch = null;

    card.addEventListener('touchstart', function (event) {
      if (!event.touches || event.touches.length !== 1) return;
      var point = event.touches[0];
      touch = { x: point.clientX, y: point.clientY, dx: 0, dy: 0 };
      card.style.transition = 'none';
    }, { passive: true });

    card.addEventListener('touchmove', function (event) {
      if (!touch || !event.touches || !event.touches.length) return;
      var point = event.touches[0];
      touch.dx = point.clientX - touch.x;
      touch.dy = point.clientY - touch.y;
      if (Math.abs(touch.dx) > 8 && Math.abs(touch.dx) > Math.abs(touch.dy)) {
        if (event.cancelable) event.preventDefault();
        var dx = Math.max(-90, Math.min(90, touch.dx));
        card.style.transform = 'translateX(' + dx + 'px) rotate(' + (dx / 42) + 'deg)';
        card.classList.add('wd-dragging');
      }
    }, { passive: false });

    card.addEventListener('touchend', function () {
      if (!touch) return;
      var dx = touch.dx;
      var dy = touch.dy;
      touch = null;
      card.classList.remove('wd-dragging');
      card.style.transition = '';
      card.style.transform = '';
      if (Math.abs(dx) >= 56 && Math.abs(dx) > Math.abs(dy) * 1.25) {
        suppressClickUntil = Date.now() + 520;
        gradeQuick(dx < 0 ? 'again' : 'easy');
      }
    }, { passive: true });

    card.addEventListener('touchcancel', function () {
      touch = null;
      card.classList.remove('wd-dragging');
      card.style.transition = '';
      card.style.transform = '';
    }, { passive: true });
  }

  function autoSpeakCurrent() {
    if (!session || session.done || !session.words.length || !onDrillHash()) return;
    if (session.mode === 'tiles' && session.prompt !== 'audio') return;
    var key = session.uid + ':' + session.i + ':' + session.mode;
    if (session.spokenKey === key) return;
    session.spokenKey = key;
    var uid = session.uid;
    var index = session.i;
    var word = session.words[index];
    setTimeout(function () {
      if (!session || session.uid !== uid || session.i !== index || session.done || !onDrillHash()) return;
      if (session.mode === 'tiles' && session.prompt !== 'audio') return;
      speakWord(word, false);
    }, 230);
  }

  function maybeAutoGuide() {
    if (!session || session.guideAsked) return;
    if (!global.YQ_GUIDE || typeof global.YQ_GUIDE.maybeAutoShowDrill !== 'function') return;
    session.guideAsked = true;
    setTimeout(function () {
      try {
        if (global.YQ_GUIDE && typeof global.YQ_GUIDE.maybeAutoShowDrill === 'function') {
          global.YQ_GUIDE.maybeAutoShowDrill('word-drill');
        }
      } catch (e) { /* ignore */ }
    }, 600);
  }

  function afterPaint() {
    ensureStyles();
    bindSwipe();
    autoSpeakCurrent();
    maybeAutoGuide();
    mountFlick();
  }

  function paint(resetScroll) {
    if (!session || !global.document) return;
    destroyFlick();
    suppressClickUntil = 0;
    var view = global.document.getElementById('view');
    if (!view) return;
    view.innerHTML = renderPage();
    if (resetScroll) {
      try { view.scrollTop = 0; } catch (e) { /* ignore */ }
      try { global.scrollTo(0, 0); } catch (e2) { /* ignore */ }
    }
    afterPaint();
  }

  // ---------------------------------------------------------------- actions
  function findTileBankItem(tile, id) {
    return bankItem(tile, id);
  }

  function destroyFlick() {
    if (!session || !session.flickHandle) return;
    var handle = session.flickHandle;
    session.flickHandle = null;
    if (handle && typeof handle.destroy === 'function') {
      try { handle.destroy(); } catch (e) { /* ignore */ }
    }
  }

  function setIme(mode) {
    if (!session || session.mode !== 'tiles') return;
    mode = mode === 'flick' ? 'flick' : 'tiles';
    if (mode === 'flick' && !flickAvailable()) {
      toast('9 键输入暂不可用');
      return;
    }
    if (session.ime === mode) return;
    destroyFlick();
    session.ime = mode;
    saveImePref(mode);
    paint(false);
  }

  function gradeTileCorrect(tile, word) {
    if (!tile || !word) return;
    if (!tile.graded) {
      var grade = tile.firstTry && !tile.hint && !tile.wrongAttempts ? 4 : 3;
      tile.grade = grade;
      tile.graded = true;
      tile.gradeResult = gradeWord(word, grade);
      session.stats.graded++;
      if (grade === 4) session.stats.firstTry++;
      pulseWordGain(word);
    }
    session.stats.correct++;
    session.combo = (session.combo || 0) + 1;
    sfxCorrect(session.combo);
  }

  function completeTileCorrect(tile, word) {
    if (!session || !tile || tile.correct || tile.revealed) return;
    tile.flickPending = false;
    tile.checked = true;
    tile.correct = true;
    tile.slots = tile.target.map(function (mora, index) { return 't' + index; });
    for (var i = 0; i < tile.bank.length; i++) {
      tile.bank[i].used = tile.bank[i].id.charAt(0) === 't';
    }
    gradeTileCorrect(tile, word);
    paint(false);
    speakWord(word, false);
    haptic(10);
    toast('拼对了！');
  }

  function scheduleFlickComplete(tile, word, uid) {
    if (!tile || tile.flickPending || tile.correct || tile.revealed) return;
    tile.flickPending = true;
    if (!global.setTimeout) {
      completeTileCorrect(tile, word);
      return;
    }
    global.setTimeout(function () {
      if (!session || session.uid !== uid || session.tiles !== tile) return;
      if (tile.correct || tile.revealed) return;
      var want = normalizeKanaInput(tile.flickTarget || flickTargetFor(word));
      if (normalizeKanaInput(tile.flickValue || '') !== want) {
        tile.flickPending = false;
        return;
      }
      completeTileCorrect(tile, word);
    }, 60);
  }

  function mountFlick() {
    destroyFlick();
    if (!session || session.done || session.mode !== 'tiles' || session.ime !== 'flick') return;
    if (!flickAvailable()) return;
    var tile = session.tiles;
    if (!tile || tile.correct || tile.revealed) return;
    var host = global.document ? global.document.getElementById('wd-flick-host') : null;
    if (!host) return;
    var word = session.words[session.i];
    var targetKanaReading = flickTargetFor(word);
    tile.flickTarget = targetKanaReading;
    var uid = session.uid;
    try {
      session.flickHandle = global.YQ_FLICK.mount(host, {
        initialValue: tile.flickValue || '',
        target: targetKanaReading,
        guideMode: 'petal',
        speakOnKey: true,
        showInputBox: true,
        // One-screen fit: the drill already names the mode (IME pill) and owns
        // submit/hint (wd-flick-actions), so skip the panel's brand header and
        // legend. The input row keeps its own × clear control.
        showHeader: false,
        showLegend: false,
        onChange: function (val) {
          if (!session || session.uid !== uid || session.done) return;
          if (session.tiles !== tile) return;
          tile.flickValue = val == null ? '' : String(val);
          var typed = normalizeKanaInput(tile.flickValue);
          if (typed && typed === normalizeKanaInput(targetKanaReading)) {
            scheduleFlickComplete(tile, word, uid);
          }
        },
        onSubmit: function (val) {
          if (!session || session.uid !== uid || session.tiles !== tile) return;
          tile.flickValue = val == null ? '' : String(val);
          checkFlickAnswer();
        }
      });
    } catch (e) {
      session.flickHandle = null;
    }
    if (!session.flickHandle) {
      session.ime = 'tiles';
      saveImePref('tiles');
      paint(false);
      return;
    }
    if (tile.flickValue && normalizeKanaInput(tile.flickValue) === normalizeKanaInput(targetKanaReading)) {
      scheduleFlickComplete(tile, word, uid);
    }
  }

  function flickHint() {
    if (!session || !session.tiles) return;
    var tile = session.tiles;
    if (tile.correct || tile.revealed) return;
    tile.hint = true;
    tile.firstTry = false;
    var target = tile.flickTarget || flickTargetFor(session.words[session.i]);
    var typed = normalizeKanaInput(tile.flickValue || '');
    var index = 0;
    while (index < typed.length && index < target.length && typed.charAt(index) === target.charAt(index)) index++;
    var next = target.charAt(index);
    if (next) toast('下一拍是「' + next + '」');
    else toast('读音已经输完，点「确认」检查');
    haptic(8);
  }

  function checkFlickAnswer() {
    if (!session || !session.tiles) return;
    var tile = session.tiles;
    if (tile.correct || tile.revealed) return;
    var word = session.words[session.i];
    var target = tile.flickTarget || flickTargetFor(word);
    tile.flickTarget = target;
    var typed = normalizeKanaInput(tile.flickValue || '');
    if (!typed) {
      toast('先用 9 键输入读音');
      return;
    }
    if (typed === normalizeKanaInput(target)) {
      scheduleFlickComplete(tile, word, session.uid);
      return;
    }
    tile.firstTry = false;
    tile.wrongAttempts = (tile.wrongAttempts || 0) + 1;
    session.stats.retried++;
    session.combo = 0;
    sfxWrong();
    rememberWrongWord(word);
    haptic(28);
    toast('还差一点，再听一遍读音');
  }

  function placeTile(id) {
    if (!session || !session.tiles) return;
    var tile = session.tiles;
    if (tile.correct || tile.revealed) return;
    var item = findTileBankItem(tile, id);
    if (!item || item.used) return;
    var slot = -1;
    for (var i = 0; i < tile.slots.length; i++) {
      if (!tile.slots[i]) { slot = i; break; }
    }
    if (slot < 0) {
      toast('先点已填字块撤回，再换这一块');
      return;
    }
    tile.slots[slot] = id;
    item.used = true;
    tile.history.push(slot);
    tile.checked = false;
    tile.correct = false;
    if (tile.slots.indexOf(null) < 0) checkTiles();
    else paint(false);
  }

  function unslot(index) {
    if (!session || !session.tiles) return;
    var tile = session.tiles;
    if (tile.correct || tile.revealed) return;
    var id = tile.slots[index];
    if (!id) return;
    var item = findTileBankItem(tile, id);
    if (item) item.used = false;
    tile.slots[index] = null;
    for (var i = tile.history.length - 1; i >= 0; i--) {
      if (tile.history[i] === index) {
        tile.history.splice(i, 1);
        break;
      }
    }
    tile.checked = false;
    tile.correct = false;
    paint(false);
  }

  function undo() {
    if (!session || !session.tiles) return;
    var tile = session.tiles;
    if (tile.correct || tile.revealed) return;
    if (!tile.history.length) {
      toast('还没有可撤回的字块');
      return;
    }
    var index = tile.history.pop();
    var id = tile.slots[index];
    if (id) {
      var item = findTileBankItem(tile, id);
      if (item) item.used = false;
      tile.slots[index] = null;
    }
    tile.checked = false;
    tile.correct = false;
    paint(false);
  }

  function clearTiles() {
    if (!session || !session.tiles) return;
    var tile = session.tiles;
    if (tile.correct || tile.revealed) return;
    tile.slots = tile.target.map(function () { return null; });
    for (var i = 0; i < tile.bank.length; i++) tile.bank[i].used = false;
    tile.history = [];
    tile.checked = false;
    tile.correct = false;
    tile.flickValue = '';
    tile.flickPending = false;
    if (session.flickHandle && typeof session.flickHandle.clear === 'function') {
      try { session.flickHandle.clear(); } catch (e) { /* ignore */ }
    }
    paint(false);
  }

  function hintFirstMora() {
    if (!session || !session.tiles) return;
    var tile = session.tiles;
    if (tile.correct || tile.revealed) return;
    tile.hint = true;
    tile.firstTry = false;
    paint(false);
    if (tile.target.length) toast('首拍是「' + tile.target[0] + '」');
  }

  function checkTiles() {
    if (!session || !session.tiles) return;
    var tile = session.tiles;
    if (tile.revealed || tile.correct) return;
    if (session.ime === 'flick' && flickAvailable()) {
      checkFlickAnswer();
      return;
    }
    var blank = false;
    for (var i = 0; i < tile.slots.length; i++) {
      if (!tile.slots[i]) { blank = true; break; }
    }
    if (blank) {
      toast('还差几拍，先填满答案槽');
      return;
    }
    var wrong = [];
    for (var j = 0; j < tile.target.length; j++) {
      var item = findTileBankItem(tile, tile.slots[j]);
      if (!item || item.mora !== tile.target[j]) wrong.push(j);
    }
    var ok = wrong.length === 0;
    tile.checked = true;
    tile.correct = ok;
    var word = session.words[session.i];

    if (ok) {
      gradeTileCorrect(tile, word);
      paint(false);
      speakWord(word, false);
      haptic(10);
      toast('拼对了！');
      return;
    }

    tile.firstTry = false;
    tile.wrongAttempts++;
    session.stats.retried++;
    session.combo = 0;
    sfxWrong();
    rememberWrongWord(word);
    paint(false);
    haptic(28);
  }

  function retryTiles() {
    if (!session || !session.tiles) return;
    var tile = session.tiles;
    if (tile.correct || tile.revealed) return;
    tile.checked = false;
    tile.correct = false;
    paint(false);
  }

  function revealTiles() {
    if (!session || !session.tiles) return;
    var tile = session.tiles;
    if (tile.revealed) return;
    tile.revealed = true;
    tile.checked = true;
    tile.correct = false;
    tile.slots = tile.target.map(function (mora, index) { return 't' + index; });
    for (var i = 0; i < tile.bank.length; i++) {
      tile.bank[i].used = tile.bank[i].id.charAt(0) === 't';
    }
    var word = session.words[session.i];
    if (!tile.graded) {
      tile.grade = 1;
      tile.graded = true;
      tile.gradeResult = gradeWord(word, 1);
      session.stats.graded++;
    }
    session.stats.revealed++;
    session.combo = 0;
    sfxWrong();
    rememberWrongWord(word);
    paint(false);
    speakWord(word, false);
    toast(srsEngine() ? '已揭示答案，按「重来」记入 FSRS' : '已揭示答案');
  }

  function nextWord() {
    if (!session || session.done) return;
    session.i++;
    session.tiles = null;
    session.spokenKey = '';
    if (session.mode === 'quick' && session.quick) {
      session.quick.flipped = false;
      session.quick.cardShownAt = Date.now();
    }
    if (session.i >= session.words.length) {
      session.i = session.words.length - 1;
      session.done = true;
      celebrateOnce();
    }
    paint(true);
  }

  function flipQuick() {
    if (!session || session.mode !== 'quick' || session.done || !session.quick) return;
    if (session.quick.busy) return;
    session.quick.flipped = !session.quick.flipped;
    paint(false);
    if (session.quick.flipped) speakWord(currentWord(), false);
  }

  function animateQuick(kind) {
    if (!global.document) return;
    var card = global.document.querySelector('.wd-quick-card');
    if (!card) return;
    if (kind === 'easy') card.classList.add('wd-out-right');
    else if (kind === 'again') card.classList.add('wd-out-left');
    else card.classList.add('wd-out-up');
  }

  function gradeQuick(kind) {
    if (!session || session.mode !== 'quick' || session.done || !session.quick) return;
    var q = session.quick;
    if (q.busy) return;
    var word = currentWord();
    if (!word) return;
    if (kind !== 'again' && kind !== 'hard' && kind !== 'easy') kind = 'easy';

    var grade;
    if (kind === 'again') grade = 1;
    else if (kind === 'hard') grade = 2;
    else grade = (!q.flipped && Date.now() - q.cardShownAt < 4500) ? 4 : 3;

    q.busy = true;
    if (!q.results[kind]) q.results[kind] = [];
    q.results[kind].push(word);
    gradeWord(word, grade);
    if (kind !== 'again') pulseWordGain(word);
    if (kind === 'again') {
      session.combo = 0;
      sfxWrong();
    } else {
      session.combo = (session.combo || 0) + 1;
      sfxCorrect(session.combo);
    }
    animateQuick(kind);
    haptic(kind === 'again' ? 20 : 10);

    var uid = session.uid;
    var index = session.i;
    setTimeout(function () {
      if (!session || session.uid !== uid || session.i !== index || !onDrillHash()) return;
      q.busy = false;
      session.i++;
      q.flipped = false;
      q.cardShownAt = Date.now();
      session.spokenKey = '';
      if (session.i >= session.words.length) {
        session.i = session.words.length - 1;
        session.done = true;
        celebrateOnce();
      }
      paint(true);
    }, 215);
  }

  function againDeck() {
    if (!session) return;
    var mode = session.mode;
    var level = session.level;
    var prompt = session.prompt;
    destroyFlick();
    session = createSession(mode, level);
    if (session.mode === 'tiles') session.prompt = prompt === 'meaning' ? 'meaning' : 'audio';
    paint(true);
  }

  function retryMissed() {
    if (!session) return;
    var missed;
    if (session.mode === 'quick') missed = session.quick.results.again.slice();
    else missed = session.stats.wrongWords.slice();
    if (!missed.length) {
      toast('这一组没有需要重练的词');
      return;
    }
    var mode = session.mode;
    var level = session.level;
    var prompt = session.prompt;
    destroyFlick();
    session = createSession(mode, level, missed);
    if (session.mode === 'tiles') session.prompt = prompt === 'meaning' ? 'meaning' : 'audio';
    paint(true);
  }

  function ensureDrillRendered() {
    if (!onDrillHash()) return;
    if (!YQ || typeof YQ.render !== 'function' || typeof YQ.current !== 'function') return;
    try {
      var query = parseQuery(global.location && global.location.hash);
      var targetMode = query.mode ? normalizeMode(query.mode) : (pendingDrill && pendingDrill.mode);
      var targetLevel = query.level ? normalizeScope(query.level) : (pendingDrill && pendingDrill.level);
      var mismatch = !!session && ((targetMode && session.mode !== targetMode) ||
        (targetLevel && session.level !== targetLevel));
      if (isWordDrillRouteName(YQ.current().name) && !mismatch) return;
      normalizeDrillHash();
      YQ.render();
    } catch (e) { /* ignore */ }
  }

  function scheduleDrillFallback() {
    if (global.setTimeout) global.setTimeout(ensureDrillRendered, 120);
  }

  function setScope(level) {
    if (!session) return;
    level = normalizeScope(level);
    if (level === session.level) return;
    // Keep the word browser's active scope in sync when the drill switches.
    try {
      var settings = YQ && YQ.state && YQ.state.settings;
      if (settings) {
        if (level === 'LEARNED') settings.wordScope = 'learned';
        else {
          settings.wordScope = 'dict';
          // The shared word browser only understands ALL/LEARNED/N1–N5;
          // the drill can still reopen directly in the inherited scope.
          settings.wordLevel = level === 'UNLOCKED' ? 'ALL' : level;
        }
        if (typeof YQ.save === 'function') YQ.save();
      }
    } catch (e0) { /* ignore */ }
    // Leaving a lesson preset deck: drop its words so a scope switch drills
    // the chosen library instead of re-inheriting the old lesson list.
    destroyFlick();
    rememberDrill({ mode: session.mode, level: level, prompt: session.prompt });
    var path = drillPath(session.mode, level);
    if (YQ && typeof YQ.go === 'function') {
      try { YQ.go(path, true); scheduleDrillFallback(); return; } catch (e) { /* fall through */ }
    }
    if (global.location) global.location.replace(global.location.href.split('#')[0] + '#' + path);
    scheduleDrillFallback();
  }

  function togglePrompt(prompt) {
    if (!session) return;
    prompt = prompt === 'meaning' ? 'meaning' : 'audio';
    if (session.prompt === prompt) return;
    session.prompt = prompt;
    if (session.tiles && !session.tiles.correct && !session.tiles.revealed) {
      session.tiles = null;
    }
    session.spokenKey = '';
    paint(false);
  }

  function backToWords() {
    var completed = !!(session && session._cpCompleted);
    destroyFlick();
    if (global.YQ && typeof global.YQ.stopSpeak === 'function') {
      try { global.YQ.stopSpeak(); } catch (e) { /* ignore */ }
    }
    if (!completed && global.YQ && typeof global.YQ.cancelCampaignNode === 'function') {
      try { global.YQ.cancelCampaignNode(); } catch (e2) { /* ignore */ }
    }
    if (YQ && typeof YQ.back === 'function') {
      try { YQ.back('/learn/words'); return; } catch (e3) { /* fall through */ }
    }
    if (global.location) global.location.hash = '#/learn/words';
  }

  function backHome() {
    destroyFlick();
    if (global.YQ && typeof global.YQ.stopSpeak === 'function') {
      try { global.YQ.stopSpeak(); } catch (e) { /* ignore */ }
    }
    if (YQ && typeof YQ.go === 'function') {
      try { YQ.go('/home', true); return; } catch (e2) { /* fall through */ }
    }
    if (global.location) global.location.hash = '#/home';
  }

  function onDocumentClick(event) {
    if (!event || !event.target) return;
    if (Date.now() < suppressClickUntil) {
      var suppressingCard = closest(event.target, '.wd-quick-card');
      if (suppressingCard) {
        if (event.preventDefault) event.preventDefault();
        if (event.stopPropagation) event.stopPropagation();
        return;
      }
    }

    // The mode bar may be inserted by screens.js.  Handle it here first so the
    // level baked into the cards (opts.level) is always honoured.
    var modeEl = closest(event.target, '[data-word-mode]');
    if (modeEl && !closest(event.target, '[data-wd-act]')) {
      var mode = modeEl.getAttribute('data-word-mode');
      if (mode === 'tiles' || mode === 'quick') {
        if (event.preventDefault) event.preventDefault();
        if (event.stopImmediatePropagation) event.stopImmediatePropagation();
        else if (event.stopPropagation) event.stopPropagation();
        var modeLevel = modeEl.getAttribute('data-level') || defaultLevel();
        if (mode === 'tiles') openTiles({ level: modeLevel });
        else openQuickCards({ level: modeLevel });
        return;
      }
    }

    var el = closest(event.target, '[data-wd-act]');
    if (!el) return;
    var nativeAct = closest(event.target, '[data-act]');
    if (nativeAct && nativeAct !== el) return;
    if (el.disabled) return;

    var act = el.getAttribute('data-wd-act');
    if (event.preventDefault) event.preventDefault();

    switch (act) {
      case 'back':
        backToWords();
        break;
      case 'home':
        backHome();
        break;
      case 'scope':
        setScope(el.getAttribute('data-level'));
        break;
      case 'prompt':
        togglePrompt(el.getAttribute('data-prompt'));
        break;
      case 'ime':
        setIme(el.getAttribute('data-ime'));
        break;
      case 'flickHint':
        flickHint();
        break;
      case 'flickCheck':
        checkFlickAnswer();
        break;
      case 'tile':
        placeTile(el.getAttribute('data-id'));
        break;
      case 'unslot':
        unslot(Number(el.getAttribute('data-i')));
        break;
      case 'undo':
        undo();
        break;
      case 'clear':
        clearTiles();
        break;
      case 'hint':
        if (session && session.ime === 'flick' && flickAvailable()) flickHint();
        else hintFirstMora();
        break;
      case 'check':
        checkTiles();
        break;
      case 'retry':
        retryTiles();
        break;
      case 'reveal':
        revealTiles();
        break;
      case 'next':
        nextWord();
        break;
      case 'replay':
        speakWord(currentWord(), false, el);
        break;
      case 'slow':
        speakWord(currentWord(), true, el);
        toast('慢速朗读 0.72×');
        break;
      case 'flip':
        flipQuick();
        break;
      case 'grade':
        gradeQuick(el.getAttribute('data-wd-kind') || (el.getAttribute('data-wd-grade') === '1' ? 'again' : (el.getAttribute('data-wd-grade') === '2' ? 'hard' : 'easy')));
        break;
      case 'againDeck':
        againDeck();
        break;
      case 'retryMissed':
        retryMissed();
        break;
      default:
        break;
    }
  }

  function onDocumentKeydown(event) {
    if (event.key !== 'Enter' && event.key !== ' ') return;
    var tag = event.target && event.target.tagName ? String(event.target.tagName).toUpperCase() : '';
    if (tag === 'BUTTON' || tag === 'A' || tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    var el = closest(event.target, '[data-wd-act]');
    if (!el) return;
    if (event.preventDefault) event.preventDefault();
    el.click();
  }

  // ----------------------------------------------------------------- routing
  function parseQuery(hash) {
    var text = String(hash == null ? '' : hash);
    var index = text.indexOf('?');
    if (index < 0) return {};
    var query = text.slice(index + 1);
    var out = Object.create(null);
    if (!query) return out;
    query.split('&').forEach(function (pair) {
      if (!pair) return;
      var eq = pair.indexOf('=');
      var key = eq >= 0 ? pair.slice(0, eq) : pair;
      var value = eq >= 0 ? pair.slice(eq + 1) : '';
      try {
        key = decodeURIComponent(key.replace(/\+/g, ' '));
        value = decodeURIComponent(value.replace(/\+/g, ' '));
      } catch (e) { /* keep raw */ }
      if (key) out[key] = value;
    });
    return out;
  }

  function drillPath(mode, level) {
    return '/word-drill?mode=' + encodeURIComponent(normalizeMode(mode)) +
      '&level=' + encodeURIComponent(normalizeScope(level));
  }

  function historyDrillInfo(source) {
    var out = {
      mode: normalizeMode(source.mode),
      level: normalizeScope(source.level),
      prompt: source.prompt === 'meaning' ? 'meaning' : 'audio'
    };
    if (Array.isArray(source.words) && source.words.length) {
      out.words = source.words;
      if (source.title) out.title = String(source.title);
    }
    return out;
  }

  function readHistoryDrill() {
    try {
      var state = global.history && global.history.state;
      var info = state && state.wordDrill;
      if (info && typeof info === 'object') return historyDrillInfo(info);
    } catch (e) { /* ignore */ }
    try {
      var raw = global.sessionStorage && global.sessionStorage.getItem('yq.wordDrill.last');
      if (raw) {
        var saved = JSON.parse(raw);
        if (saved && typeof saved === 'object') return historyDrillInfo(saved);
      }
    } catch (e2) { /* ignore */ }
    return null;
  }

  function rememberDrill(info) {
    pendingDrill = info;
    try {
      if (global.sessionStorage) {
        global.sessionStorage.setItem('yq.wordDrill.last', JSON.stringify(info));
      }
    } catch (e) { /* ignore */ }
  }

  function normalizeDrillHash() {
    if (!global.location) return false;
    var hash = String(global.location.hash || '').replace(/^#/, '');
    var index = hash.indexOf('?');
    if (index < 0) return false;
    var head = hash.slice(0, index);
    if (head !== '/word-drill') return false;
    var query = parseQuery(hash.slice(index));
    var previous = pendingDrill || readHistoryDrill() || {};
    var info = {
      mode: query.mode ? normalizeMode(query.mode) : normalizeMode(previous.mode || 'tiles'),
      level: query.level ? normalizeScope(query.level) : normalizeScope(previous.level || defaultLevel()),
      prompt: query.prompt === 'meaning' ? 'meaning' : (query.prompt === 'audio' ? 'audio' : (previous.prompt || 'audio'))
    };
    if (Array.isArray(previous.words) && previous.words.length) {
      info.words = previous.words;
      if (previous.title) info.title = String(previous.title);
    }
    rememberDrill(info);

    var base = global.location.href.split('#')[0];
    var canonical = base + '#/word-drill';
    try {
      if (global.history && typeof global.history.replaceState === 'function') {
        global.history.replaceState({ wordDrill: info }, '', canonical);
      } else {
        global.location.replace(canonical);
      }
    } catch (e) {
      try { global.location.replace(canonical); } catch (e2) { /* ignore */ }
    }
    return true;
  }

  function onHashChange() {
    if (!global.location) return;
    var hash = String(global.location.hash || '').replace(/^#/, '');
    var head = hash.split('?')[0];
    if (head === '/word-drill') {
      if (hash.indexOf('?') >= 0) normalizeDrillHash();
      else {
        var saved = readHistoryDrill();
        if (saved) pendingDrill = saved;
      }
      // Safety net for listener order: if some other hashchange handler ran
      // first, re-render the now-canonical drill route.
      if (global.setTimeout) {
        global.setTimeout(function () {
          if (!onDrillHash()) return;
          if (!YQ || typeof YQ.render !== 'function' || typeof YQ.current !== 'function') return;
          try {
            if (!isWordDrillRouteName(YQ.current().name)) YQ.render();
          } catch (e) { /* ignore */ }
        }, 0);
      }
    } else {
      destroyFlick();
      pendingDrill = null;
      lastNavigation = { path: '', at: 0 };
    }
  }

  function renderWordDrillRoute(params) {
    ensureStyles();
    params = params || {};
    var query = parseQuery(global.location && global.location.hash);
    var saved = pendingDrill || readHistoryDrill() || {};
    var mode = normalizeMode(query.mode || params.mode || saved.mode || 'tiles');
    var level = normalizeScope(query.level || params.level || saved.level || defaultLevel());
    var prompt = query.prompt === 'meaning' || query.prompt === 'audio'
      ? query.prompt
      : (params.prompt === 'meaning' || params.prompt === 'audio'
        ? params.prompt
        : (saved.prompt === 'meaning' ? 'meaning' : 'audio'));
    var presetWords = Array.isArray(saved.words) && saved.words.length ? saved.words : null;
    var title = presetWords && saved.title ? String(saved.title) : '';
    pendingDrill = { mode: mode, level: level, prompt: prompt };
    if (presetWords) {
      pendingDrill.words = presetWords;
      if (title) pendingDrill.title = title;
    }
    destroyFlick();
    session = createSession(mode, level, presetWords);
    session.title = title;
    session.prompt = prompt;
    return {
      html: renderPage(),
      immersive: true,
      after: afterPaint
    };
  }

  function navigateDrill(mode, level, preset) {
    mode = normalizeMode(mode);
    level = normalizeScope(level);
    var path = drillPath(mode, level);
    var now = Date.now();
    if (lastNavigation.path === path && now - lastNavigation.at < 180) return path;
    lastNavigation = { path: path, at: now };
    var info = { mode: mode, level: level, prompt: 'audio' };
    if (preset && Array.isArray(preset.words) && preset.words.length) {
      info.words = preset.words.slice();
      if (preset.title) info.title = String(preset.title);
    }
    rememberDrill(info);
    var current = String(global.location && global.location.hash || '').replace(/^#/, '');
    if (current === path) {
      // YQ.go(path) would call render() directly and miss the query route.
      normalizeDrillHash();
      if (YQ && typeof YQ.render === 'function') {
        try {
          if (typeof YQ.current !== 'function' || !isWordDrillRouteName(YQ.current().name)) YQ.render();
        } catch (e) { /* ignore */ }
      }
      return path;
    }
    if (YQ && typeof YQ.go === 'function') {
      try {
        YQ.go(path);
        scheduleDrillFallback();
        return path;
      } catch (e2) { /* fall through */ }
    }
    if (global.location) global.location.hash = '#' + path;
    scheduleDrillFallback();
    return path;
  }

  function openTiles(opts) {
    var isOpts = !!opts && typeof opts === 'object';
    var level = typeof opts === 'string' ? opts : (isOpts && (opts.level || opts.scope)) || defaultLevel();
    var preset = isOpts && Array.isArray(opts.words) && opts.words.length
      ? { words: opts.words, title: opts.title }
      : null;
    return navigateDrill('tiles', level, preset);
  }

  function openQuickCards(opts) {
    var isOpts = !!opts && typeof opts === 'object';
    var level = typeof opts === 'string' ? opts : (isOpts && (opts.level || opts.scope)) || defaultLevel();
    var preset = isOpts && Array.isArray(opts.words) && opts.words.length
      ? { words: opts.words, title: opts.title }
      : null;
    return navigateDrill('quick', level, preset);
  }

  // ----------------------------------------------------------------- exports
  YQ.WordDrills = {
    findConfusables: findConfusables,
    splitMoras: splitMoras,
    renderModeBar: renderModeBar,
    openTiles: openTiles,
    openQuickCards: openQuickCards
  };

  var routeRegistered = false;
  if (typeof YQ.register === 'function') {
    try { YQ.register('/word-drill', renderWordDrillRoute); routeRegistered = true; } catch (e) { /* fall through */ }
  }
  if (typeof YQ.route === 'function') {
    try { YQ.route('/word-drill', renderWordDrillRoute); routeRegistered = true; } catch (e2) { /* ignore */ }
  }

  // The shipped core's router does not strip `?query` from the hash.  These
  // aliases are a safety net for a direct `YQ.render()` on a pasted drill URL;
  // a normal hashchange is canonicalised to `/word-drill` before it renders.
  if (typeof YQ.route === 'function') {
    var MODE_IDS = ['tiles', 'quick'];
    var LEVEL_IDS = SCOPES.map(function (scope) { return scope.id; });
    var addAlias = function (name) {
      try { YQ.route(name, renderWordDrillRoute); } catch (e) { /* ignore */ }
    };
    MODE_IDS.forEach(function (mode) {
      LEVEL_IDS.forEach(function (level) {
        addAlias('/word-drill?mode=' + mode + '&level=' + level);
        addAlias('/word-drill?level=' + level + '&mode=' + mode);
      });
      addAlias('/word-drill?mode=' + mode);
    });
    LEVEL_IDS.forEach(function (level) {
      addAlias('/word-drill?level=' + level);
    });
  }

  // Canonicalise the query form before the app's hashchange listener renders.
  // Load order in index.html is core -> word_drills -> screens -> boot, so this
  // listener always runs first and the route keeps the clean /word-drill name
  // (the Android back handler depends on it).
  if (global.addEventListener) {
    global.addEventListener('hashchange', onHashChange, false);
  }
  if (global.document && global.document.addEventListener) {
    global.document.addEventListener('click', onDocumentClick, false);
    global.document.addEventListener('keydown', onDocumentKeydown, false);
  }
  if (global.location) {
    var initialHash = String(global.location.hash || '').replace(/^#/, '');
    if (initialHash.split('?')[0] === '/word-drill') {
      if (initialHash.indexOf('?') >= 0) normalizeDrillHash();
      else {
        var initialSaved = readHistoryDrill();
        if (initialSaved) pendingDrill = initialSaved;
      }
      if (YQ && typeof YQ.current === 'function' && !isWordDrillRouteName(YQ.current().name) &&
          global.document && global.document.body && global.document.body.classList &&
          global.document.body.classList.contains('ready')) {
        scheduleDrillFallback();
      }
    }
  }
})(window);