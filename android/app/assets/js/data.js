/* YakiQuiz Android — data access layer (grammar bank, vocabulary, kana) */
(function (global) {
  'use strict';

  var YQ = global.YQ;
  var grammars = global.YQ_GRAMMARS || [];
  var questions = global.YQ_QUESTIONS || [];
  var vocab = global.YQ_VOCAB || [];
  var stats = global.YQ_STATS || {};

  var gById = {};
  var qByGid = {};
  var qByLevel = {};
  var vByLevel = {};

  function tune(s) { return (s || '').replace(/[\s\u3000]/g, ''); }

  function norm(s) {
    return tune(String(s || ''))
      .replace(/[〜～~]/g, '')
      .replace(/[\u30a1-\u30f6]/g, function (ch) { return String.fromCharCode(ch.charCodeAt(0) - 0x60); })
      .replace(/[「」『』（）()【】\[\]、。．，,\.・…!?！？:：;；]/g, '');
  }

  function romajiToKana(input) {
    var s = String(input || '').toLowerCase().replace(/[\s\-_]/g, '');
    var map = (global.YQ_ROMAJI && global.YQ_ROMAJI.map) || {};
    var keys = Object.keys(map).sort(function (a, b) { return b.length - a.length; });
    var out = '', i = 0;
    while (i < s.length) {
      var hit = null;
      for (var k = 0; k < keys.length; k++) {
        var key = keys[k];
        if (s.substr(i, key.length) === key) { hit = key; break; }
      }
      if (hit) { out += map[hit]; i += hit.length; continue; }
      // 促音 double consonant
      if (i + 1 < s.length && s.charAt(i) === s.charAt(i + 1) && /[bcdfghjkmpqrstvwxyz]/.test(s.charAt(i))) {
        out += 'っ'; i += 1; continue;
      }
      out += s.charAt(i); i += 1;
    }
    return out;
  }

  function buildIndexes() {
    grammars.forEach(function (g) {
      gById[g.i] = g;
      g._n = norm(g.p) + '|' + norm(g.r);
      g._aliases = (g.a || []).map(norm);
    });
    questions.forEach(function (q) {
      (qByGid[q.g] = qByGid[q.g] || []).push(q);
      (qByLevel[q.l] = qByLevel[q.l] || []).push(q);
    });
    vocab.forEach(function (v) {
      (vByLevel[v.l] = vByLevel[v.l] || []).push(v);
    });
  }
  buildIndexes();

  function grammarById(id) { return gById[id] || null; }

  function grammarName(g) {
    if (!g) return '';
    return g.p || g.r || g.i;
  }

  /** 匹配用户输入的一行语法（支持假名、汉字、罗马字） */
  function matchGrammarLine(line) {
    var raw = String(line || '').trim();
    if (!raw) return null;
    // 去掉级别后缀，如「〜ばかりか | N2」
    var body = raw.split('|')[0].trim();
    if (!body) return null;

    var cands = [norm(body)];
    var kana = romajiToKana(body);
    if (kana && kana !== body) cands.push(norm(kana));

    for (var i = 0; i < cands.length; i++) {
      var c = cands[i];
      if (!c) continue;
      // 1) 精确匹配 pattern / reading / alias
      var exact = grammars.filter(function (g) {
        return norm(g.p) === c || norm(g.r) === c || (g._aliases || []).indexOf(c) >= 0;
      });
      if (exact.length) return exact[0];
      // 2) 包含匹配（输入的是 pattern 的一部分）
      if (c.length >= 2) {
        var partial = grammars.filter(function (g) {
          return norm(g.p).indexOf(c) >= 0 || norm(g.r).indexOf(c) >= 0;
        });
        if (partial.length) {
          partial.sort(function (a, b) { return norm(a.p).length - norm(b.p).length; });
          return partial[0];
        }
      }
    }
    return null;
  }

  function parseGrammarInput(text) {
    var lines = String(text || '').split(/\r?\n/);
    var out = [];
    lines.forEach(function (line) {
      var t = line.trim();
      if (!t) return;
      out.push({ text: t, grammar: matchGrammarLine(t) });
    });
    return out;
  }

  function searchGrammars(query, level, limit) {
    var q = norm(query || '');
    var pool = grammars.filter(function (g) {
      return !level || level === 'ALL' || g.l === level;
    });
    if (!q) return pool.slice(0, limit || 60);
    var scored = [];
    pool.forEach(function (g) {
      var p = norm(g.p), r = norm(g.r), m = String(g.m || '');
      var score = 0;
      if (p === q || r === q) score = 100;
      else if (p.indexOf(q) === 0 || (g._aliases || []).indexOf(q) >= 0) score = 80;
      else if (p.indexOf(q) >= 0 || r.indexOf(q) >= 0) score = 60;
      else if (m.indexOf(query) >= 0) score = 40;
      if (score) scored.push({ g: g, s: score });
    });
    scored.sort(function (a, b) { return b.s - a.s; });
    return scored.slice(0, limit || 60).map(function (x) { return x.g; });
  }

  var SRC_RANK = { jlpt: 3, jpnotes: 2, original: 1 };

  function pickForGrammar(gid, min, max) {
    var pool = (qByGid[gid] || []).slice();
    if (!pool.length) return [];
    var want = min + Math.floor(Math.random() * (max - min + 1));
    want = Math.max(1, Math.min(want, pool.length));
    // 真题优先，其次模拟，最后自编；同优先级内随机
    pool = YQ.shuffle(pool);
    pool.sort(function (a, b) { return (SRC_RANK[b.st] || 0) - (SRC_RANK[a.st] || 0); });
    var head = pool.slice(0, want + 2);
    return YQ.shuffle(head).slice(0, want);
  }

  function buildQuizFromGrammars(gids, min, max) {
    var out = [];
    YQ.uniq(gids).forEach(function (gid) {
      out = out.concat(pickForGrammar(gid, min || 2, max || 5));
    });
    return out;
  }

  function questionsOfLevel(level) {
    if (!level || level === 'ALL') return questions.slice();
    return (qByLevel[level] || []).slice();
  }

  function randomQuestions(level, n) {
    var pool = questionsOfLevel(level);
    return YQ.sample(pool, n || 10);
  }

  function questionsByIds(ids) {
    var map = {};
    questions.forEach(function (q) { map[q.i] = q; });
    return ids.map(function (id) { return map[id]; }).filter(Boolean);
  }

  function vocabOfLevel(level) {
    if (!level || level === 'ALL') return vocab.slice();
    return (vByLevel[level] || []).slice();
  }

  function searchVocab(query, level, limit) {
    var q = String(query || '').trim().toLowerCase();
    var pool = vocabOfLevel(level);
    if (!q) return pool.slice(0, limit || 80);
    var out = [];
    for (var i = 0; i < pool.length && out.length < (limit || 80); i++) {
      var v = pool[i];
      if (v.w.indexOf(q) >= 0 || v.r.indexOf(q) >= 0 || String(v.m).toLowerCase().indexOf(q) >= 0) out.push(v);
    }
    return out;
  }

  function vocabKey(v) { return v.w + '|' + v.r; }

  function kanaGroups(type) {
    return (global.YQ_KANA[type] || global.YQ_KANA.hira).groups;
  }

  function kanaList(type, group) {
    var flat = (global.YQ_KANA_FLAT || {})[type] || [];
    if (!group) return flat.slice();
    return flat.filter(function (k) { return k.group === group; });
  }

  function examplesForKana(type, kana, limit) {
    if (type === 'kata') {
      var kw = (global.YQ_KATA_WORDS || []).filter(function (x) { return x.w.indexOf(kana) >= 0; });
      if (kw.length) return kw.slice(0, limit || 3);
    }
    var pool = vocabOfLevel('N5').concat(vocabOfLevel('N4'));
    var out = [];
    for (var i = 0; i < pool.length && out.length < (limit || 3); i++) {
      if (pool[i].r.indexOf(kana) >= 0 && pool[i].r.length <= 6) out.push(pool[i]);
    }
    return out;
  }

  global.YQ_DATA = {
    grammars: grammars,
    questions: questions,
    vocab: vocab,
    stats: stats,
    grammarById: grammarById,
    grammarName: grammarName,
    matchGrammarLine: matchGrammarLine,
    parseGrammarInput: parseGrammarInput,
    searchGrammars: searchGrammars,
    buildQuizFromGrammars: buildQuizFromGrammars,
    randomQuestions: randomQuestions,
    questionsByIds: questionsByIds,
    questionsOfLevel: questionsOfLevel,
    vocabOfLevel: vocabOfLevel,
    searchVocab: searchVocab,
    vocabKey: vocabKey,
    kanaGroups: kanaGroups,
    kanaList: kanaList,
    examplesForKana: examplesForKana,
    romajiToKana: romajiToKana,
    norm: norm
  };
})(window);