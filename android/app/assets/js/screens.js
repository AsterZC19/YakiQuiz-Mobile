/* YakiQuiz Android — screens */
(function (global) {
  'use strict';

  var YQ = global.YQ;
  var D = global.YQ_DATA;
  var state = YQ.state;

  var draft = '';
  var vocabShown = 60;
  var lessonState = { id: null };
  var practiceTab = 'gen';
  var flash = null;
  var picked = {};

  function esc(s) { return YQ.esc(s); }

  var STAGES = [
    { id: 'S0', label: 'S0 零基础' },
    { id: 'N5', label: 'N5 入门' },
    { id: 'N4', label: 'N4 进阶' },
    { id: 'N3', label: 'N3 阅读' },
    { id: 'N2', label: 'N2 实战' },
    { id: 'N1', label: 'N1 精通' }
  ];

  function fmt(n) {
    n = Number(n);
    if (!isFinite(n)) n = 0;
    return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  }

  function statNum(key, fallback) {
    var stats = global.YQ_STATS || D.stats || {};
    var value = Number(stats[key]);
    return isFinite(value) && value > 0 ? value : fallback;
  }

  function stageLabel(id) {
    for (var i = 0; i < STAGES.length; i++) if (STAGES[i].id === id) return STAGES[i].label;
    return id;
  }

  // One-tap FSRS enrolment button shared by the vocab browser / lesson words.
  function srsEnroll(w, r, m, lv, ex) {
    var engine = global.YQ_SRS;
    var key = engine && engine.vocabKey ? engine.vocabKey(w, r) : ('v:' + w + '|' + r);
    var on = !!(engine && typeof engine.isEnrolled === 'function' && engine.isEnrolled(key));
    return '<button type="button" class="srs-enroll' + (on ? ' on' : '') + '" data-act="enrollWord"' +
      ' data-w="' + esc(w) + '" data-r="' + esc(r || '') + '" data-m="' + esc(m || '') + '"' +
      ' data-lv="' + esc(lv || 'N5') + '"' + (ex ? ' data-ex="' + esc(ex) + '"' : '') +
      (on ? ' disabled' : '') + '>' + (on ? '✓ 已复习' : '＋ 复习') + '</button>';
  }

  function levelChips(active, act) {
    return ['N5', 'N4', 'N3', 'N2', 'N1'].map(function (lv) {
      return '<button class="chip' + (lv === active ? ' on' : '') + '" data-act="' + act + '" data-v="' + lv + '">' + lv + '</button>';
    }).join('');
  }

  function pageHead(title, sub, right) {
    return '<header class="page-head">' +
      '<div><h1>' + esc(title) + '</h1>' + (sub ? '<p>' + esc(sub) + '</p>' : '') + '</div>' +
      (right || '') + '</header>';
  }

  function empty(title, text) {
    return '<div class="empty"><div class="empty-title">' + esc(title) + '</div><div class="empty-text">' + esc(text) + '</div></div>';
  }

  function progressRow(label, value, max, tone) {
    var pct = max ? Math.min(100, Math.round((value / max) * 100)) : 0;
    return '<div class="plan-row">' +
      '<span class="pr-label">' + esc(label) + '</span>' +
      '<span class="progress ' + (tone || '') + '"><i style="width:' + pct + '%"></i></span>' +
      '<b class="pr-num">' + value + '<small>/' + max + '</small></b>' +
      '</div>';
  }

  // =====================================================================
  // 今日系统学习计划计算器（课程 1 节 + 今日 10 词 + 语法 5 题 + 遗忘复习）
  // =====================================================================
  var DAILY_LOG_KEY = 'yq_daily_done_v1';
  function loadDailyLog() {
    try {
      var obj = JSON.parse(localStorage.getItem(DAILY_LOG_KEY) || '{}') || {};
      if (obj.day !== YQ.todayKey()) return { day: YQ.todayKey(), words: false, quiz: false };
      return obj;
    } catch (e) {
      return { day: YQ.todayKey(), words: false, quiz: false };
    }
  }
  function markDailyFlag(field) {
    var log = loadDailyLog();
    log[field] = true;
    try { localStorage.setItem(DAILY_LOG_KEY, JSON.stringify(log)); } catch (e) {}
  }

  function buildDailyPlan() {
    var level = state.settings.level || 'N5';
    var lessons = global.YQ_LESSONS || [];
    var nextLesson = null;
    for (var i = 0; i < lessons.length; i++) {
      if (!state.lessons[lessons[i].i]) { nextLesson = lessons[i]; break; }
    }
    var allLessonsDone = !nextLesson;
    if (!nextLesson && lessons.length) nextLesson = lessons[lessons.length - 1];

    var pool = D.vocabOfLevel(level);
    var unlearned = pool.filter(function (v) { return !state.words.known[v.w]; });
    var dailyWords = (unlearned.length ? unlearned : pool).slice(0, 10);

    var due = 0, srsToday = 0;
    if (global.YQ_SRS && typeof global.YQ_SRS.getSummary === 'function') {
      try {
        var sum = global.YQ_SRS.getSummary();
        due = sum.dueCount || 0;
        srsToday = sum.todayCount || 0;
      } catch (e) {}
    }

    var log = loadDailyLog();
    var lessonDone = allLessonsDone || (nextLesson && !!state.lessons[nextLesson.i]);
    var wordsDone = !!log.words || (dailyWords.length > 0 && dailyWords.every(function (v) { return !!state.words.known[v.w]; }));
    var quizDone = !!log.quiz || YQ.todayCount() >= 5;
    var reviewDone = due === 0 && srsToday > 0;

    var doneCount = (lessonDone ? 1 : 0) + (wordsDone ? 1 : 0) + (quizDone ? 1 : 0) + (reviewDone ? 1 : 0);
    return {
      level: level,
      lesson: nextLesson,
      lessonDone: lessonDone,
      words: dailyWords,
      wordsDone: wordsDone,
      quizDone: quizDone,
      due: due,
      srsToday: srsToday,
      reviewDone: reviewDone,
      doneCount: doneCount
    };
  }

  // =====================================================================
  // 今日首页（极简内容优先：去冗余文案，一眼直达今日学习与核心功能）
  // =====================================================================
  function home() {
    var plan = buildDailyPlan();
    var today = YQ.todayCount();
    var vocabTotal = statNum('vocab', 8564);

    var previewWords = plan.words.slice(0, 6).map(function (v) {
      return '<button type="button" class="dh-word" data-act="speak" data-ja="1" data-text="' + esc(v.w) +
        '" data-reading="' + esc(v.r) + '"><b>' + esc(v.w) + '</b><span>' + esc(v.r) + '</span></button>';
    }).join('');

    var lessonTitle = plan.lesson ? (plan.lesson.lv + ' · ' + plan.lesson.t) : '课程已全部学完';

    return '<div class="pad home">' +
      (YQ.Progress && YQ.Progress.renderHomeSpine ? YQ.Progress.renderHomeSpine() : '') +
      '<div class="home-meta">' +
        '<div class="home-meta-left">' +
          '<span class="hg-dot-matrix" aria-hidden="true"><span></span><span></span><span></span><span></span><span></span><span></span><span></span><span></span><span></span></span>' +
          '<span><b>' + esc(plan.level) + '</b> · 连续 <b>' + YQ.streak() + '</b> 天 · 今日 <b>' + today + '</b> 题</span>' +
        '</div>' +
        '<span>' + plan.doneCount + '/4</span>' +
      '</div>' +

      '<section class="card daily-hero" data-guide="daily-hero">' +
        '<div class="dh-lesson-box" data-act="dailyLesson" role="button" tabindex="0">' +
          '<div class="dh-lesson-kicker">今日课程</div>' +
          '<div class="dh-lesson-title">' + esc(lessonTitle) + '</div>' +
        '</div>' +
        '<div class="dh-words-label"><span>今日新词（点击发音）</span><span>10 词</span></div>' +
        '<div class="dh-words" data-guide="preview-words">' + previewWords + '</div>' +
        '<button type="button" class="dh-cta" data-guide="start-daily" data-act="goto" data-to="/daily">开始今日学习（' + plan.doneCount + '/4）→</button>' +
      '</section>' +

      '<div class="home-grid-4">' +
        '<button class="hg-tile" data-act="goto" data-to="/learn"><b>五十音</b><span>假名 · 手写</span></button>' +
        '<button class="hg-tile" data-act="goto" data-to="/learn/words"><b>词库</b><span>' + fmt(vocabTotal) + ' 词</span></button>' +
        '<button class="hg-tile" data-act="goto" data-to="/practice"><b>语法刷题</b><span>错题 ' + state.wrong.length + '</span></button>' +
        '<button class="hg-tile" data-act="goto" data-to="/lab"><b>自写朗读</b><span>查词 · 跟读</span></button>' +
      '</div>' +
    '</div>';
  }

  // =====================================================================
  // 每日系统学习页（/daily：极简四步任务流）
  // =====================================================================
  function dailyScreen() {
    var plan = buildDailyPlan();
    var nextAct = !plan.lessonDone ? 'dailyLesson'
      : (!plan.wordsDone ? 'dailyWords'
      : (!plan.quizDone ? 'dailyQuiz' : 'dailyReview'));
    var nextLabel = !plan.lessonDone ? '开始第 1 步：今日课程 →'
      : (!plan.wordsDone ? '开始第 2 步：10 词速记 →'
      : (!plan.quizDone ? '开始第 3 步：5 题小测 →'
      : '开始第 4 步：遗忘复习 →'));

    var wordChips = plan.words.map(function (v) {
      return '<button type="button" class="dh-word" data-act="speak" data-ja="1" data-text="' + esc(v.w) +
        '" data-reading="' + esc(v.r) + '"><b>' + esc(v.w) + '</b><span>' + esc(v.r) + '</span></button>';
    }).join('');

    return '<div class="pad">' +
      '<button type="button" class="dh-cta" style="margin-bottom:12px" data-guide="daily-next" data-act="' + nextAct + '">' +
        esc(nextLabel) + '</button>' +

      '<section class="card daily-task-card' + (plan.lessonDone ? ' done' : ' next') + '" data-guide="daily-t1">' +
        '<div class="dtc-head"><span class="dtc-step">01 · 课程</span>' +
          '<span class="badge' + (plan.lessonDone ? ' src-jlpt' : '') + '">' + (plan.lessonDone ? '已学' : '待学') + '</span></div>' +
        '<div class="dtc-title">' + esc(plan.lesson ? (plan.lesson.lv + ' · ' + plan.lesson.t) : '全部已学完') + '</div>' +
        '<button type="button" class="btn ' + (plan.lessonDone ? 'ghost' : 'primary') + ' sm mt8" data-act="dailyLesson">' +
          (plan.lessonDone ? '再看一遍' : '去上课') + '</button>' +
      '</section>' +

      '<section class="card daily-task-card' + (plan.wordsDone ? ' done' : (plan.lessonDone ? ' next' : '')) + '" data-guide="daily-t2">' +
        '<div class="dtc-head"><span class="dtc-step">02 · 新词（' + esc(plan.level) + ' · 10 词）</span>' +
          '<span class="badge' + (plan.wordsDone ? ' src-jlpt' : '') + '">' + (plan.wordsDone ? '已背' : '待学') + '</span></div>' +
        '<div class="dh-words" style="margin-top:6px">' + wordChips + '</div>' +
        '<button type="button" class="btn ' + (plan.wordsDone ? 'ghost' : 'primary') + ' sm" data-act="dailyWords">' +
          (plan.wordsDone ? '再背一遍' : '10 词速记') + '</button>' +
      '</section>' +

      '<section class="card daily-task-card' + (plan.quizDone ? ' done' : (plan.lessonDone && plan.wordsDone ? ' next' : '')) + '">' +
        '<div class="dtc-head"><span class="dtc-step">03 · 语法（' + esc(plan.level) + ' · 5 题）</span>' +
          '<span class="badge' + (plan.quizDone ? ' src-jlpt' : '') + '">' + (plan.quizDone ? '已完成' : '5 题') + '</span></div>' +
        '<button type="button" class="btn ' + (plan.quizDone ? 'ghost' : 'primary') + ' sm mt8" data-act="dailyQuiz">开始 5 题</button>' +
      '</section>' +

      '<section class="card daily-task-card' + (plan.reviewDone ? ' done' : '') + '">' +
        '<div class="dtc-head"><span class="dtc-step">04 · 遗忘复习</span>' +
          '<span class="badge' + (plan.reviewDone ? ' src-jlpt' : '') + '">' + (plan.due > 0 ? '待复习 ' + plan.due : '已清空') + '</span></div>' +
        '<button type="button" class="btn ghost sm mt8" data-act="goto" data-to="/review">进入复习</button>' +
      '</section>' +
    '</div>';
  }

  // =====================================================================
  // 入门：五十音
  // =====================================================================
  function learn() { return learnKana(); }

  function learnTabs(active) {
    var items = [
      { id: '/learn', label: '五十音' },
      { id: '/learn/words', label: '单词' },
      { id: '/learn/kanji', label: '汉字' },
      { id: '/learn/lessons', label: '入门课' }
    ];
    return '<div class="seg">' + items.map(function (t) {
      return '<button class="seg-btn' + (t.id === active ? ' on' : '') + '" data-act="goto" data-to="' + t.id + '">' + t.label + '</button>';
    }).join('') + '</div>';
  }

  function kanaKey(type, k) { return type + ':' + k; }

  // ---------- 五十音：平片同显 / 训练模式 / 卡拉OK 接线 ----------
  function toKatakanaStr(str) {
    var s = String(str || ''), out = '';
    for (var i = 0; i < s.length; i++) {
      var code = s.charCodeAt(i);
      if (code >= 0x3041 && code <= 0x3096) out += String.fromCharCode(code + 0x60);
      else out += s.charAt(i);
    }
    return out;
  }

  // 新版本默认「平片同显」；老用户若显式选过片假名则保留其选择。
  function currentKanaType() {
    var stored = state.settings.kanaType || 'hira';
    if (state.settings.kanaTypeTouched) {
      return stored === 'kata' ? 'kata' : (stored === 'both' ? 'both' : 'hira');
    }
    return stored === 'kata' ? 'kata' : 'both';
  }

  var KANA_PAIRS_CACHE = null;
  var KANA_PAIR_BY_HIRA = {};
  var KANA_PAIR_BY_KATA = {};
  // 平假名/片假名按数据表顺序一一配对（两表的清音〜拗音结构完全对齐）。
  function allKanaPairs() {
    if (KANA_PAIRS_CACHE) return KANA_PAIRS_CACHE;
    var hiraList = D.kanaList('hira');
    var kataList = D.kanaList('kata');
    var out = [];
    for (var i = 0; i < hiraList.length; i++) {
      var h = hiraList[i] || {};
      if (!h.k) continue;
      var kt = kataList[i] || {};
      var pair = {
        hira: h.k,
        kata: kt.k || toKatakanaStr(h.k),
        romaji: h.r || '',
        r: h.r || '',
        k: h.k,
        group: h.group || '',
        groupName: h.groupName || ''
      };
      out.push(pair);
      KANA_PAIR_BY_HIRA[pair.hira] = pair;
      KANA_PAIR_BY_KATA[pair.kata] = pair;
    }
    KANA_PAIRS_CACHE = out;
    return out;
  }

  function kanaPairFor(ch, type) {
    allKanaPairs();
    if (type === 'kata' && KANA_PAIR_BY_KATA[ch]) return KANA_PAIR_BY_KATA[ch];
    if (KANA_PAIR_BY_HIRA[ch]) return KANA_PAIR_BY_HIRA[ch];
    if (KANA_PAIR_BY_KATA[ch]) return KANA_PAIR_BY_KATA[ch];
    return {
      hira: type === 'kata' ? toHiraganaStr(ch) : ch,
      kata: type === 'kata' ? ch : toKatakanaStr(ch),
      romaji: '', r: '', k: ch
    };
  }

  function kanaLevel(ch) {
    var kd = global.YQ.KanaDrills;
    if (kd && typeof kd.masteryLevel === 'function') {
      try {
        var lv = Number(kd.masteryLevel(ch));
        if (isFinite(lv)) return Math.max(0, Math.min(3, Math.round(lv)));
      } catch (e) {}
    }
    return 0;
  }

  function kanaWeak(ch) {
    var kd = global.YQ.KanaDrills;
    if (kd && typeof kd.isWeak === 'function') {
      try { return !!kd.isWeak(ch); } catch (e) {}
    }
    return false;
  }

  function kanaWeakCount() {
    var list = allKanaPairs(), n = 0;
    for (var i = 0; i < list.length; i++) {
      if (kanaWeak(list[i].hira) || kanaWeak(list[i].kata)) n++;
    }
    return n;
  }

  function openKanaMode(mode, opts) {
    mode = String(mode || '');
    var kd = global.YQ.KanaDrills;
    if (!kd) { YQ.toast('五十音训练模块正在加载，请稍后再试'); return; }
    var fn = mode === 'sync' ? kd.openSyncDrill
      : (mode === 'sprint' ? kd.openSprint
      : (mode === 'pairs' ? kd.openMinimalPairs
      : (mode === 'weak' ? kd.openWeakDrill : null)));
    if (typeof fn !== 'function') { YQ.toast('该训练模式暂未就绪'); return; }
    try { fn.call(kd, opts || {}); } catch (e) { if (global.console) console.error(e); }
  }

  function currentWordLevel() {
    return state.settings.wordScope === 'learned' ? 'LEARNED' : (state.settings.wordLevel || 'ALL');
  }

  function openWordMode(mode, level) {
    mode = String(mode || '');
    var wd = global.YQ.WordDrills;
    if (!wd) { YQ.toast('单词训练模块正在加载，请稍后再试'); return; }
    var fn = mode === 'tiles' ? wd.openTiles : (mode === 'quick' ? wd.openQuickCards : null);
    if (typeof fn !== 'function') { YQ.toast('该训练模式暂未就绪'); return; }
    try { fn.call(wd, { level: level || 'ALL' }); } catch (e) { if (global.console) console.error(e); }
  }

  function karaokeHtmlFor(text) {
    var raw = String(text || '');
    if (global.YQ && typeof global.YQ.karaokeHtml === 'function') {
      try { return global.YQ.karaokeHtml(raw); } catch (e) {}
    }
    return esc(raw);
  }

  function closestAttr(node, attr) {
    while (node && node !== document.body) {
      if (node.getAttribute && node.getAttribute(attr) !== null) return node;
      node = node.parentNode;
    }
    return null;
  }

  function learnKana() {
    var type = currentKanaType();
    var group = state.settings.kanaGroup || 'seion';
    var dataType = type === 'kata' ? 'kata' : 'hira';
    var groups = D.kanaGroups(dataType);
    var cur = groups.filter(function (g) { return g.id === group; })[0] || groups[0];
    var data = global.YQ_KANA[dataType];
    var mastered = state.kana.mastered;
    var allKana = allKanaPairs();

    var hero = (global.YQ.KanaDrills && typeof global.YQ.KanaDrills.renderHeroSummary === 'function')
      ? global.YQ.KanaDrills.renderHeroSummary(allKana) : '';
    var modeBar = (global.YQ.KanaDrills && typeof global.YQ.KanaDrills.renderModeBar === 'function')
      ? global.YQ.KanaDrills.renderModeBar() : '';

    var groupTabs = '<div class="tabs-scroll">' + groups.map(function (g) {
      return '<button class="tab-chip' + (g.id === cur.id ? ' on' : '') + '" data-act="setKanaGroup" data-v="' + g.id + '">' + g.name + '</button>';
    }).join('') + '</div>';

    var head = '<div class="kana-colhead"><span></span>' + cur.cols.map(function (c) {
      return '<span>' + esc(c) + '</span>';
    }).join('') + '</div>';

    var rows = cur.rows.map(function (row) {
      var cells = row.cells.map(function (cell) {
        if (!cell) return '<span class="kana-cell empty"></span>';
        if (type === 'both') {
          var pair = KANA_PAIR_BY_HIRA[cell[0]] || kanaPairFor(cell[0], 'hira');
          var hira = pair.hira, kata = pair.kata, romaji = cell[1] || pair.romaji;
          var hLevel = kanaLevel(hira), kLevel = kanaLevel(kata);
          var heat = Math.min(hLevel, kLevel);
          var bothOn = !!mastered[kanaKey('hira', hira)] && !!mastered[kanaKey('kata', kata)];
          var weak = kanaWeak(hira) || kanaWeak(kata);
          var lag = kLevel < hLevel;
          return '<button class="kana-cell kana-cell-dual kana-heat-' + heat + (bothOn ? ' mastered' : '') +
            '" data-act="kanaDetail" data-k="' + esc(hira) + '" data-kata="' + esc(kata) +
            '" data-r="' + esc(romaji) + '" data-type="both">' +
            '<span class="k">' + esc(hira) + '</span>' +
            '<span class="kata">' + esc(kata) + '</span>' +
            '<span class="r">' + esc(romaji) + '</span>' +
            (weak ? '<span class="kana-dot-weak" title="易错假名"></span>'
              : (lag ? '<span class="kana-lag-dot" title="片假名落后于平假名"></span>' : '')) +
            '</button>';
        }
        var key = kanaKey(type, cell[0]);
        var on = !!mastered[key];
        var level = kanaLevel(cell[0]);
        return '<button class="kana-cell kana-heat-' + level + (on ? ' mastered' : '') +
          '" data-act="kanaDetail" data-k="' + esc(cell[0]) + '" data-r="' + esc(cell[1]) +
          '" data-type="' + type + '">' +
          '<span class="k">' + esc(cell[0]) + '</span><span class="r">' + esc(cell[1]) + '</span>' +
          (kanaWeak(cell[0]) ? '<span class="kana-dot-weak" title="易错假名"></span>' : '') +
          '</button>';
      }).join('');
      return '<div class="kana-row"><span class="kana-label">' + esc(row.label) + '</span>' + cells + '</div>';
    }).join('');

    var footText;
    if (type === 'both') {
      var allHira = 0, doneHira = 0, doneKata = 0;
      allKana.forEach(function (p) {
        allHira++;
        if (mastered[kanaKey('hira', p.hira)]) doneHira++;
        if (mastered[kanaKey('kata', p.kata)]) doneKata++;
      });
      footText = '平假名 ' + doneHira + ' / ' + allHira + ' · 片假名 ' + doneKata + ' / ' + allHira;
    } else {
      var done = 0, all = 0;
      D.kanaList(type).forEach(function (k) { all++; if (mastered[kanaKey(type, k.k)]) done++; });
      footText = '已掌握 ' + done + ' / ' + all;
    }

    var hint = type === 'both'
      ? '平假名 + 片假名同屏对照，点格子看双字源、口诀、发音要领与易混对比。'
      : ((data && data.hint) || '');

    return '<div class="pad">' +
      learnTabs('/learn') +
      '<div data-guide="kana-hero">' + hero + '</div>' +
      '<div class="card kana-card">' +
        '<div class="seg small">' +
          '<button class="seg-btn' + (type === 'both' ? ' on' : '') + '" data-act="setKanaType" data-v="both">平片同显</button>' +
          '<button class="seg-btn' + (type === 'hira' ? ' on' : '') + '" data-act="setKanaType" data-v="hira">平假名</button>' +
          '<button class="seg-btn' + (type === 'kata' ? ' on' : '') + '" data-act="setKanaType" data-v="kata">片假名</button>' +
        '</div>' +
        '<div class="muted tiny kana-hint">' + esc(hint) + '</div>' +
        '<div data-guide="kana-modes">' + modeBar + '</div>' +
        groupTabs +
        '<div class="kana-grid cols-' + cur.cols.length + '" data-guide="kana-grid">' + head + rows + '</div>' +
        '<div class="kana-foot"><span class="muted tiny">' + esc(footText) + '</span>' +
          '<button class="btn ghost xs" data-act="kanaReset">清空标记</button></div>' +
      '</div>' +
      '<div class="row-actions">' +
        '<button class="btn primary" data-act="kanaPractice">假名练习</button>' +
        '<button class="btn ghost" data-act="writePickMode">手写练习</button>' +
      '</div>' +
      '<div class="foot-note">点击任意假名可以听发音、看字源口诀、练书写</div>' +
      '</div>';
  }

  // ---------- 入门：单词（五十音分类词典 + 已学单词） ----------
  var KANA_ROWS = [
    { id: 'a',  label: 'あ', title: 'あ行 · あ〜お', chars: 'あいうえおぁぃぅぇぉゔ' },
    { id: 'ka', label: 'か', title: 'か行 · か〜ご', chars: 'かきくけこがぎぐげご' },
    { id: 'sa', label: 'さ', title: 'さ行 · さ〜ぞ', chars: 'さしすせそざじずぜぞ' },
    { id: 'ta', label: 'た', title: 'た行 · た〜ど', chars: 'たちつてとだぢづでどっ' },
    { id: 'na', label: 'な', title: 'な行 · な〜の', chars: 'なにぬねの' },
    { id: 'ha', label: 'は', title: 'は行 · は〜ぽ', chars: 'はひふへほばびぶべぼぱぴぷぺぽ' },
    { id: 'ma', label: 'ま', title: 'ま行 · ま〜も', chars: 'まみむめも' },
    { id: 'ya', label: 'や', title: 'や行 · や〜よ', chars: 'やゆよゃゅょ' },
    { id: 'ra', label: 'ら', title: 'ら行 · ら〜ろ', chars: 'らりるれろ' },
    { id: 'wa', label: 'わ', title: 'わ行 · わ〜ん', chars: 'わをんゎゐゑ' }
  ];
  var KANA_ROW_MAP = {};
  var KANA_CHAR_TO_ROW = {};
  KANA_ROWS.forEach(function (row, idx) {
    row.order = idx;
    KANA_ROW_MAP[row.id] = row;
    for (var i = 0; i < row.chars.length; i++) KANA_CHAR_TO_ROW[row.chars.charAt(i)] = row.id;
  });

  function toHiraganaStr(str) {
    var s = String(str || '');
    var out = '';
    for (var i = 0; i < s.length; i++) {
      var code = s.charCodeAt(i);
      if (code >= 0x30A1 && code <= 0x30F6) out += String.fromCharCode(code - 0x60);
      else out += s.charAt(i);
    }
    return out;
  }

  function kanaRowOfWord(v) {
    var h = toHiraganaStr((v && (v.r || v.w)) || '').trim();
    for (var i = 0; i < h.length; i++) {
      var rid = KANA_CHAR_TO_ROW[h.charAt(i)];
      if (rid) return rid;
    }
    return 'other';
  }

  function buildLearnedWordsList() {
    var byKey = {};
    var out = [];
    var allVocab = global.YQ_VOCAB || [];
    var vocabLookup = {};
    for (var i = 0; i < allVocab.length; i++) {
      var it = allVocab[i];
      if (!it) continue;
      vocabLookup[it.w + '|' + it.r] = it;
      if (!vocabLookup[it.w]) vocabLookup[it.w] = it;
    }

    function upsert(v, tag) {
      if (!v || !v.w) return;
      var r = v.r || '';
      var k = v.w + '|' + r;
      if (!byKey[k]) {
        byKey[k] = {
          w: v.w, r: r, m: v.m || '', lv: v.lv || v.l || 'N5', ex: v.ex || '',
          tags: tag ? [tag] : []
        };
        out.push(byKey[k]);
      } else {
        if (tag && byKey[k].tags.indexOf(tag) < 0) byKey[k].tags.push(tag);
        if (!byKey[k].m && v.m) byKey[k].m = v.m;
        if (!byKey[k].ex && v.ex) byKey[k].ex = v.ex;
      }
    }

    // 1. Marked known in flash cards / daily words
    var knownKeys = Object.keys(state.words.known || {});
    for (var ki = 0; ki < knownKeys.length; ki++) {
      var kk = knownKeys[ki];
      if (!state.words.known[kk]) continue;
      var found = vocabLookup[kk];
      if (found) upsert(found, '已认识');
      else {
        var parts = kk.split('|');
        upsert({ w: parts[0], r: parts[1] || '', m: '', lv: 'N5' }, '已认识');
      }
    }

    // 2. Tracked / reviewed in FSRS SRS engine
    if (global.YQ_SRS && typeof global.YQ_SRS.getAllCards === 'function') {
      try {
        var cards = global.YQ_SRS.getAllCards() || [];
        for (var ci = 0; ci < cards.length; ci++) {
          var c = cards[ci];
          if (!c || (c.type !== 'v' && c.type !== 'u') || !c.w) continue;
          var label = (c.reps || 0) >= 2 ? '已掌握' : ((c.reps || 0) >= 1 ? '已复习' : '复习中');
          upsert({ w: c.w, r: c.r || '', m: c.m || '', lv: c.lv || 'N5', ex: c.ex || '' }, label);
        }
      } catch (e) {}
    }

    // 3. Saved in wordbook
    var saved = state.words.saved || [];
    for (var si = 0; si < saved.length; si++) {
      var sv = saved[si];
      if (!sv || !sv.w) continue;
      var full = vocabLookup[sv.w + '|' + (sv.r || '')] || sv;
      upsert(full, '已收藏');
    }

    return out;
  }

  function sortDictWords(arr) {
    return arr.slice().sort(function (a, b) {
      var ra = kanaRowOfWord(a), rb = kanaRowOfWord(b);
      var oa = KANA_ROW_MAP[ra] ? KANA_ROW_MAP[ra].order : 99;
      var ob = KANA_ROW_MAP[rb] ? KANA_ROW_MAP[rb].order : 99;
      if (oa !== ob) return oa - ob;
      var ha = toHiraganaStr(a.r || a.w);
      var hb = toHiraganaStr(b.r || b.w);
      return ha < hb ? -1 : (ha > hb ? 1 : 0);
    });
  }

  function renderWordItem(v, isLearnedView) {
    var saved = state.words.saved.some(function (s) { return s.w === v.w && s.r === v.r; });
    var known = !!(state.words.known && (state.words.known[v.w + '|' + v.r] || state.words.known[v.w]));
    var ex = v.ex ? String(v.ex) : '';
    var meaning = String(v.m || '');
    var tagsHtml = '';
    if (isLearnedView && v.tags && v.tags.length) {
      tagsHtml = v.tags.slice(0, 2).map(function (t) {
        return '<span class="wd-tag' + (t === '已掌握' || t === '已认识' ? ' ok' : '') + '">' + esc(t) + '</span>';
      }).join('');
    } else if (known) {
      tagsHtml = '<span class="wd-tag ok">已学</span>';
    }
    return '<div class="word-card' + (ex ? ' has-ex' : '') + '">' +
      '<div class="word-row">' +
        '<button class="word-main" data-act="wordDetail" data-w="' + esc(v.w) + '" data-r="' + esc(v.r) + '">' +
          '<span class="w">' + esc(v.w) + (v.lv ? ' <em class="wd-lv">' + esc(v.lv) + '</em>' : '') + tagsHtml + '</span>' +
          '<span class="r">' + esc(v.r) + '</span>' +
          '<span class="m">' + esc(meaning.split('；').slice(0, 2).join('；')) + '</span>' +
        '</button>' +
        YQ.speechButton('mini-speak', '朗读单词', v.w, { isJa: true, reading: v.r }) +
        srsEnroll(v.w, v.r, meaning, v.lv, ex) +
        '<button class="star-btn' + (saved ? ' on' : '') + '" data-act="toggleWord" data-w="' + esc(v.w) + '" data-r="' + esc(v.r) + '">' + (saved ? '★' : '☆') + '</button>' +
      '</div>' +
      (ex ? '<div class="word-ex" data-kara="1"><span>例：<span class="kara-box" data-kara="1">' + karaokeHtmlFor(ex) + '</span></span>' +
        YQ.speechButton('mini-speak', '朗读例句', ex, { isJa: true }) + '</div>' : '') +
      '</div>';
  }

  function learnWords() {
    var wordScope = state.settings.wordScope || 'dict';
    var level = state.settings.wordLevel || 'ALL';
    var kanaRow = state.settings.wordKanaRow || 'all';
    var q = (state.settings.wordQuery || '').trim();
    var qLower = q.toLowerCase();
    var qHira = toHiraganaStr(qLower);
    var activeLevel = wordScope === 'learned' ? 'LEARNED' : level;
    var wordModeBar = (global.YQ.WordDrills && typeof global.YQ.WordDrills.renderModeBar === 'function')
      ? global.YQ.WordDrills.renderModeBar({ level: activeLevel }) : '';

    var learnedAll = buildLearnedWordsList();
    var basePool = wordScope === 'learned'
      ? learnedAll.filter(function (v) { return level === 'ALL' || v.lv === level; })
      : D.vocabOfLevel(level);

    // Compute per-kana-row counts for the current level + scope before filtering by kanaRow
    var rowCounts = {};
    for (var bi = 0; bi < basePool.length; bi++) {
      var rid = kanaRowOfWord(basePool[bi]);
      rowCounts[rid] = (rowCounts[rid] || 0) + 1;
    }

    var filtered = basePool.filter(function (v) {
      if (kanaRow !== 'all' && kanaRowOfWord(v) !== kanaRow) return false;
      if (!qLower) return true;
      var w = String(v.w || '').toLowerCase();
      var r = String(v.r || '').toLowerCase();
      var m = String(v.m || '').toLowerCase();
      return w.indexOf(qLower) >= 0 || r.indexOf(qLower) >= 0 ||
        toHiraganaStr(r).indexOf(qHira) >= 0 || m.indexOf(qLower) >= 0;
    });

    var sorted = sortDictWords(filtered);
    var total = sorted.length;
    var visible = sorted.slice(0, vocabShown);

    // Group visible words by kana row so dictionary entries stay neatly organized together
    var rowsHtml = '';
    var lastRow = null;
    for (var vi = 0; vi < visible.length; vi++) {
      var item = visible[vi];
      var itemRow = kanaRowOfWord(item);
      if (itemRow !== lastRow) {
        var meta = KANA_ROW_MAP[itemRow];
        var hdrTitle = meta ? meta.title : '其他 · 符号/外来';
        var hdrCount = rowCounts[itemRow] || 0;
        rowsHtml += '<div class="dict-group-hd"><b>' + esc(hdrTitle) + '</b><span>' + fmt(hdrCount) + ' 词</span></div>';
        lastRow = itemRow;
      }
      rowsHtml += renderWordItem(item, wordScope === 'learned');
    }

    var scopeSeg = '<div class="seg small" data-guide="word-tabs">' +
      '<button type="button" class="seg-btn' + (wordScope === 'dict' ? ' on' : '') + '" data-act="setWordScope" data-v="dict">五十音词典</button>' +
      '<button type="button" class="seg-btn' + (wordScope === 'learned' ? ' on' : '') + '" data-act="setWordScope" data-v="learned">已学单词 (' + fmt(learnedAll.length) + ')</button>' +
    '</div>';

    var kanaBar = '<div class="dict-kana-grid">' +
      '<button type="button" class="dk-btn' + (kanaRow === 'all' ? ' on' : '') + '" data-act="setWordKanaRow" data-v="all"><b>全</b><span>' + fmt(basePool.length) + '</span></button>' +
      KANA_ROWS.map(function (kr) {
        var cnt = rowCounts[kr.id] || 0;
        return '<button type="button" class="dk-btn' + (kanaRow === kr.id ? ' on' : '') + (cnt === 0 ? ' dim' : '') + '" data-act="setWordKanaRow" data-v="' + kr.id + '"><b>' + kr.label + '</b><span>' + cnt + '</span></button>';
      }).join('') +
    '</div>';

    var scopeText = (wordScope === 'learned' ? '已学单词' : '离线词典') + ' · ' +
      (level === 'ALL' ? 'N5–N1 全部' : level) +
      (kanaRow !== 'all' && KANA_ROW_MAP[kanaRow] ? ' · ' + KANA_ROW_MAP[kanaRow].label + '行' : '');

    var emptyBlock = wordScope === 'learned' && learnedAll.length === 0
      ? empty('还没有已学单词', '去「每日学习」背词、在复习中打卡或点 ☆ 收藏后会自动归入这里')
      : empty('没有找到匹配单词', '试试切换假名行、级别或换个关键词');

    return '<div class="pad">' +
      scopeSeg +
      '<div data-guide="word-modes" data-level="' + esc(activeLevel) + '">' + wordModeBar + '</div>' +
      '<div class="card dict-panel">' +
        '<div class="tabs-scroll" style="margin-bottom:8px">' +
          '<button type="button" class="tab-chip' + (level === 'ALL' ? ' on' : '') + '" data-act="setWordLevel" data-v="ALL">全部</button>' +
          ['N5', 'N4', 'N3', 'N2', 'N1'].map(function (lv) {
            return '<button type="button" class="tab-chip' + (lv === level ? ' on' : '') + '" data-act="setWordLevel" data-v="' + lv + '">' + lv + '</button>';
          }).join('') +
        '</div>' +
        '<input class="input" id="vocab-search" placeholder="查词典：输入日文、假名或中文释义" value="' + esc(q) + '">' +
        kanaBar +
        '<div class="muted tiny" style="margin-top:8px">命中 <b>' + fmt(total) + '</b> 词 · ' + esc(scopeText) + '</div>' +
      '</div>' +
      '<div class="row-actions">' +
        '<button class="btn primary" data-act="startFlash">' + (wordScope === 'learned' ? '复习已学闪卡' : '记忆模式') + '</button>' +
        '<button class="btn ghost" data-act="startVocabQuiz">' + (wordScope === 'learned' ? '抽测已学单词' : '单词测试') + '</button>' +
      '</div>' +
      '<div class="word-list" data-guide="word-list">' + (rowsHtml || emptyBlock) + '</div>' +
      (visible.length < total ? '<button class="btn ghost wide" data-act="vocabMore">加载更多（已显 ' + visible.length + ' / ' + total + '）</button>' : '') +
      '</div>';
  }

  // ---------- 入门：汉字（优先呈现已学词中出现过的汉字） ----------
  var kanjiFilter = 'INHERITED';
  var kanjiShown = 120;

  function inheritedKanjiData() {
    var progress = global.YQ && global.YQ.Progress;
    if (!progress || typeof progress.getInheritedKanji !== 'function') {
      return { list: [], sources: {} };
    }
    try {
      var data = progress.getInheritedKanji() || {};
      return {
        list: Array.isArray(data.list) ? data.list : [],
        sources: data.sources && typeof data.sources === 'object' ? data.sources : {}
      };
    } catch (e) {
      return { list: [], sources: {} };
    }
  }

  function kanjiReading(k) {
    var on = Array.isArray(k.on) ? k.on.slice(0, 2).join('・') : '';
    var kun = Array.isArray(k.kun) ? k.kun.slice(0, 1).join('・') : '';
    return [on, kun].filter(Boolean).join(' · ');
  }

  function kanjiSourceBadge(k, inherited) {
    var source = inherited.sources ? inherited.sources[k.c] : '';
    var word = Array.isArray(source) ? (source.filter(Boolean)[0] || '') : (source || '');
    return word ? '<div class="kanji-from-word">出自：' + esc(word) + '</div>' : '';
  }

  function learnKanji() {
    var inherited = inheritedKanjiData();
    var all = Array.isArray(global.YQ_KANJI) ? global.YQ_KANJI : [];
    var inheritedCount = inherited.list.length;
    var levels = ['N5', 'N4', 'N3', 'N2', 'N1'];
    var counts = {};

    all.forEach(function (k) {
      var lv = k && k.lv ? k.lv : 'N5';
      counts[lv] = (counts[lv] || 0) + 1;
    });

    var list;
    if (kanjiFilter === 'INHERITED') {
      list = inherited.list.slice();
    } else {
      list = all.filter(function (k) { return kanjiFilter === 'ALL' || (k.lv || 'N5') === kanjiFilter; });
      // Characters already seen in learned words surface first.
      list.sort(function (a, b) {
        return (inherited.sources[b.c] ? 1 : 0) - (inherited.sources[a.c] ? 1 : 0);
      });
    }

    var total = list.length;
    var visible = list.slice(0, kanjiShown);
    var tiles = visible.map(function (k) {
      if (!k || !k.c) return '';
      var reading = kanjiReading(k);
      return '<div class="v2-card v2-kanji">' +
        '<span class="v2-icon">' + esc(k.lv || 'KANJI') + (k.s ? ' · ' + k.s + '画' : '') + '</span>' +
        '<b class="v2-name" style="font-size:30px;line-height:1.15">' + esc(k.c) + '</b>' +
        (reading ? '<span class="v2-desc">' + esc(reading) + '</span>' : '') +
        kanjiSourceBadge(k, inherited) +
      '</div>';
    }).join('');

    var filterBar = '<div class="tabs-scroll" role="tablist" aria-label="汉字级别筛选">' +
      '<button type="button" class="tab-chip' + (kanjiFilter === 'INHERITED' ? ' on' : '') + '" data-act="setKanjiFilter" data-v="INHERITED">已学词中出现 (' + inheritedCount + ')</button>' +
      '<button type="button" class="tab-chip' + (kanjiFilter === 'ALL' ? ' on' : '') + '" data-act="setKanjiFilter" data-v="ALL">全部 (' + all.length + ')</button>' +
      levels.map(function (lv) {
        return '<button type="button" class="tab-chip' + (kanjiFilter === lv ? ' on' : '') + '" data-act="setKanjiFilter" data-v="' + lv + '">' + lv + ' (' + (counts[lv] || 0) + ')</button>';
      }).join('') +
    '</div>';

    var emptyBlock = kanjiFilter === 'INHERITED'
      ? empty('还没有从已学词中继承汉字', '先完成一课或背几个单词，这里会自动收拢它们出现过的汉字')
      : empty('没有找到汉字', '换一个级别看看吧');

    return '<div class="pad">' +
      learnTabs('/learn/kanji') +
      pageHead('汉字', 'N5–N1 常用汉字 · 已学词中出现 ' + inheritedCount + ' 个') +
      '<div class="card dict-panel">' + filterBar +
        '<div class="muted tiny" style="margin-top:8px">命中 <b>' + fmt(total) + '</b> 个汉字' +
          (kanjiFilter === 'ALL' ? ' · 已学词来源优先' : '') + '</div>' +
      '</div>' +
      (tiles ? '<div class="v2-grid">' + tiles + '</div>' : emptyBlock) +
      (visible.length < total ? '<button class="btn ghost wide" data-act="kanjiMore">加载更多（已显 ' + visible.length + ' / ' + total + '）</button>' : '') +
      '</div>';
  }

  // ---------- 入门：课程 ----------
  function learnLessons() {
    var lessons = global.YQ_LESSONS || [];
    var doneMap = state.lessons || {};
    var done = 0;
    lessons.forEach(function (l) { if (doneMap[l.i]) done++; });

    var active = state.settings.lessonStage || 'all';
    var knownStage = active === 'all';
    for (var si = 0; si < STAGES.length; si++) if (STAGES[si].id === active) knownStage = true;
    if (!knownStage) active = 'all';

    var visible = lessons.filter(function (l) { return active === 'all' || l.lv === active; });
    var visibleDone = 0;
    visible.forEach(function (l) { if (doneMap[l.i]) visibleDone++; });

    var stageRows = STAGES.map(function (st) {
      var stageLessons = lessons.filter(function (l) { return l.lv === st.id; });
      var finished = 0;
      stageLessons.forEach(function (l) { if (doneMap[l.i]) finished++; });
      return progressRow(st.label, finished, stageLessons.length);
    }).join('');

    var chips = [{ id: 'all', label: '全部' }].concat(STAGES).map(function (st) {
      return '<button class="tab-chip' + (active === st.id ? ' on' : '') +
        '" data-act="setLessonStage" data-v="' + st.id + '">' + esc(st.label) + '</button>';
    }).join('');

    var cards = visible.map(function (l) {
      var ok = !!doneMap[l.i];
      var index = lessons.indexOf(l) + 1;
      return '<button class="lesson-card' + (ok ? ' done' : '') + '" data-act="openLesson" data-id="' + l.i + '">' +
        '<span class="lc-index">' + index + '</span>' +
        '<span class="lc-body">' +
          '<span class="lc-top"><span class="lc-title">' + esc(l.t) + '</span>' +
            '<span class="badge badge-lvl">' + esc(l.lv) + '</span></span>' +
          '<span class="lc-sub">' + esc(l.s) + '</span>' +
          (l.goal ? '<span class="lc-goal">🎯 ' + esc(l.goal) + '</span>' : '') +
          '<span class="lc-meta">' + esc(l.tag) + ' · ' + l.mins + ' 分钟' + (ok ? ' · 已完成' : '') + '</span>' +
        '</span>' +
        '<span class="lc-arrow">›</span>' +
        '</button>';
    }).join('');

    return '<div class="pad">' +
      learnTabs('/learn/lessons') +
      '<div class="card">' +
        '<div class="row-between"><div><div class="card-title">N5→N1 系统日语课</div>' +
          '<div class="muted tiny">6 个阶段 · 共 ' + lessons.length + ' 节 · 从零基础到 N1</div></div>' +
          '<div class="ring">' + done + '/' + lessons.length + '</div></div>' +
        '<div class="stage-summary">' + stageRows + '</div>' +
      '</div>' +
      '<div class="tabs-scroll">' + chips + '</div>' +
      '<div class="muted tiny stage-progress">' + esc(active === 'all' ? '全部阶段' : stageLabel(active)) +
        ' · 已完成 ' + visibleDone + ' / ' + visible.length + ' 课</div>' +
      (cards || empty('这个阶段还没有课', '换一个阶段看看吧')) +
      '</div>';
  }

  function lessonDetail(params) {
    var lessons = global.YQ_LESSONS || [];
    var l = null;
    for (var i = 0; i < lessons.length; i++) if (lessons[i].i === params.id) l = lessons[i];
    if (!l) return '<div class="pad"><div class="card">没有找到这一课</div></div>';

    var secs = l.secs.map(function (s) {
      var items = (s.items || []).map(function (it) {
        return '<button class="example" data-act="speak" data-ja="1" data-text="' + esc(it.jp) + '"' +
          (it.rd ? ' data-reading="' + esc(it.rd) + '"' : '') + '>' +
          '<div class="ex-jp">' + esc(it.jp) + '</div>' +
          (it.rd && it.rd !== it.jp ? '<div class="ex-rd">' + esc(it.rd) + '</div>' : '') +
          '<div class="ex-cn">' + esc(it.cn) + (it.note ? '<span class="ex-note">' + esc(it.note) + '</span>' : '') + '</div>' +
          '</button>';
      }).join('');
      return '<section class="lesson-sec"><h3>' + esc(s.h) + '</h3>' +
         (s.p ? '<div class="lesson-prose"><p class="sec-p">' + YQ.formatInlineQuotes(s.p) + '</p>' +
          YQ.speechButton('mini-speak', '朗读讲解日语', s.p, { mixed: true }) + '</div>' : '') + items + '</section>';
    }).join('');

    var done = !!state.lessons[l.i];
    var level = l.lv === 'S0' ? 'N5' : (l.lv || 'N5');
    var gq = l.gSearch || l.tag || '';

    var words = (Array.isArray(l.words) ? l.words : []).map(function (raw) {
      var w = Array.isArray(raw) ? raw[0] : (raw && raw.w);
      var r = Array.isArray(raw) ? (raw[1] || '') : (raw && raw.r) || '';
      var m = Array.isArray(raw) ? (raw[2] || '') : (raw && raw.m) || '';
      if (!w) return '';
      return '<div class="word-row">' +
        '<button class="word-main" data-act="speak" data-ja="1" data-text="' + esc(w) + '"' +
          (r ? ' data-reading="' + esc(r) + '"' : '') + '>' +
          '<span class="w">' + esc(w) + '</span>' +
          '<span class="r">' + esc(r) + '</span>' +
          '<span class="m">' + esc(m) + '</span>' +
        '</button>' +
        srsEnroll(w, r, m, level, '') +
        '</div>';
    }).join('');

    var backLabel = '← 返回' + (YQ.prevLabel ? YQ.prevLabel('系统课') : '系统课');

    return '<div class="pad lesson-detail">' +
      '<button class="back-btn" data-act="lessonBack">' + esc(backLabel) + '</button>' +
      '<header class="lesson-head"><h1>' + esc(l.t) + '</h1>' +
        '<p>' + esc(l.s) + '</p>' +
        '<div class="hh-sub"><span class="pill">' + esc(l.lv) + '</span><span class="pill">' + esc(l.tag) + '</span><span class="pill">约 ' + l.mins + ' 分钟</span></div>' +
        (l.goal ? '<div class="lesson-goal">🎯 ' + esc(l.goal) + '</div>' : '') +
      '</header>' +
      secs +
      (words ? '<section class="card lesson-vocab"><div class="card-title">本课核心词汇</div>' +
        '<div class="muted tiny">点单词即朗读 · 点「＋ 复习」加入遗忘曲线</div>' + words + '</section>' : '') +
      '<button class="btn ghost wide" data-act="lessonGrammar" data-q="' + esc(gq) + '">📚 相关语法练习' +
        (gq ? ' · ' + esc(gq) : '') + ' →</button>' +
      '<div class="row-actions">' +
        '<button class="btn primary" data-act="lessonQuiz" data-id="' + l.i + '">做本课练习</button>' +
        '<button class="btn ghost" data-act="lessonDone" data-id="' + l.i + '">' + (done ? '已完成 ✓' : '标记为已学') + '</button>' +
      '</div>' +
      (YQ.Progress && YQ.Progress.renderHandoffCard ? YQ.Progress.renderHandoffCard('lesson', { lesson: l, done: done }) : '') +
      '</div>';
  }

  // =====================================================================
  // 语法练习（二级页签拆分：指定出题 / 随机错题 / 记录）
  // =====================================================================
  function practice() {
    var level = state.settings.level;
    var tab = practiceTab || 'gen';
    var recent = state.history.slice(0, 6).map(function (h) {
      return '<button class="hist-row" data-act="openHistory" data-id="' + h.id + '">' +
        '<span class="hr-main"><b>' + esc(h.title) + '</b><em>' + esc(YQ.timeLabel(h.at)) + '</em></span>' +
        '<span class="hr-score">' + h.correct + '/' + h.total + '</span></button>';
    }).join('');

    var tabs = '<div class="seg">' +
      '<button class="seg-btn' + (tab === 'gen' ? ' on' : '') + '" data-act="setPracticeTab" data-v="gen">指定出题</button>' +
      '<button class="seg-btn' + (tab === 'quick' ? ' on' : '') + '" data-act="setPracticeTab" data-v="quick">随机与错题</button>' +
      '<button class="seg-btn' + (tab === 'hist' ? ' on' : '') + '" data-act="setPracticeTab" data-v="hist">记录 (' + state.history.length + ')</button>' +
    '</div>';

    var body = '';
    if (tab === 'gen') {
      body = '<section class="card">' +
        '<div class="card-title">今天学了哪些语法？</div>' +
        '<div class="muted tiny">每行一个，支持假名 / 汉字 / 罗马字</div>' +
        '<textarea id="grammar-input" class="input area" placeholder="例如：&#10;〜ばかりか&#10;〜に限らず&#10;bakari ka">' + esc(draft) + '</textarea>' +
        '<div class="chip-row">' + levelChips(level, 'setLevel') + '</div>' +
        '<div class="row-between mt8">' +
          '<button class="btn ghost sm" data-act="pickGrammar">从题库挑选</button>' +
          '<button class="btn primary" data-act="genGrammar">生成练习</button>' +
        '</div>' +
        '<div class="muted tiny mt8">每个语法 ' + state.settings.minQ + '-' + state.settings.maxQ + ' 题 · 内置 904 语法点 / 2,432 题</div>' +
      '</section>';
    } else if (tab === 'quick') {
      body = '<section class="card action-card">' +
        '<div class="ac-text"><div class="ac-title">错题专练 <span class="hg-tag-en">WRONG</span></div><div class="muted tiny">' + (state.wrong.length ? '错题本里还有 ' + state.wrong.length + ' 道题' : '错题本是空的，先做几道题吧') + '</div></div>' +
        '<button class="btn primary sm" data-act="startReview">开始</button>' +
      '</section>' +
      '<section class="card">' +
        '<div class="card-title">按级别随机抽题</div>' +
        '<div class="chip-row">' + levelChips(level, 'setLevel') + '</div>' +
        '<div class="action-card mt8">' +
          '<div class="muted tiny">' + esc(level) + ' 难度 · 每次抽取 ' + state.settings.randomCount + ' 题</div>' +
          '<button class="btn primary sm" data-act="startRandom">开始随机</button>' +
        '</div>' +
      '</section>';
    } else {
      body = recent
        ? '<section class="card"><div class="card-title">最近练习记录</div>' + recent + '</section>'
        : empty('还没有练习记录', '完成一次语法练习后会显示在这里');
    }

    return '<div class="pad">' +
      pageHead('语法题库刷题', '904 个 N5–N1 语法点 · 选择 / 排序 / 星号题') +
      tabs + body +
      '</div>';
  }

  // =====================================================================
  // 我的
  // =====================================================================
  function me() {
    var mastered = Object.keys(state.kana.mastered).length;
    var known = Object.keys(state.words.known).length;
    var answered = state.stats.answered || 0;
    var correct = state.stats.correct || 0;
    var rate = answered ? Math.round((correct / answered) * 100) : 0;

    return '<div class="pad">' +
      '<header class="me-head">' +
        '<div class="me-avatar">や</div>' +
        '<div><div class="me-name">YakiQuiz</div><div class="muted tiny">N5–N1 · 单词 · 汉字 · 遗忘曲线复习</div></div>' +
      '</header>' +
      '<div class="stat-grid">' +
        '<div class="stat"><b>' + answered + '</b><span>累计做题</span></div>' +
        '<div class="stat"><b>' + rate + '%</b><span>正确率</span></div>' +
        '<div class="stat"><b>' + YQ.streak() + '</b><span>连续天数</span></div>' +
      '</div>' +
      '<section class="card list-card">' +
        '<button class="list-row" data-act="goto" data-to="/me/wrong"><span>错题本</span><em>' + state.wrong.length + ' 道</em><i>›</i></button>' +
        '<button class="list-row" data-act="goto" data-to="/me/history"><span>练习记录</span><em>' + state.history.length + ' 次</em><i>›</i></button>' +
        '<button class="list-row" data-act="goto" data-to="/me/words"><span>单词本</span><em>' + state.words.saved.length + ' 个</em><i>›</i></button>' +
      '</section>' +
      '<section class="card list-card">' +
        '<button class="list-row" data-act="goto" data-to="/guides"><span>新手教程中心</span><em>重看引导</em><i>›</i></button>' +
        '<button class="list-row" data-act="goto" data-to="/settings"><span>设置</span><em>' + state.settings.level + '</em><i>›</i></button>' +
        '<button class="list-row" data-act="goto" data-to="/about"><span>关于与数据来源</span><em>2.8.03</em><i>›</i></button>' +
      '</section>' +
      '<div class="stat-mini">掌握假名 ' + mastered + ' 个 · 会写 ' + Object.keys(state.kana.written || {}).length + ' 个 · 认识单词 ' + known + ' 个</div>' +
      '<div class="foot-note">数据仅保存在本机，不会上传</div>' +
      '</div>';
  }

  function wrongBook() {
    var list = state.wrong;
    var qmap = {};
    D.questions.forEach(function (q) { qmap[q.i] = q; });

    var rows = list.map(function (w) {
      var q = qmap[w.id];
      var g = D.grammarById(w.g);
      var stem = q ? q.s.replace(/\n/g, ' ') : '（题目已不存在）';
      if (stem.length > 46) stem = stem.slice(0, 46) + '…';
      return '<div class="wrong-row">' +
        '<div class="wr-main">' +
          '<div class="wr-top"><b>' + esc(g ? D.grammarName(g) : w.g) + '</b><span class="badge badge-lvl">' + esc(w.l) + '</span></div>' +
          '<div class="wr-stem">' + esc(stem) + '</div>' +
        '</div>' +
        (q ? YQ.speechButton('mini-speak', '朗读错题题干', q.s, { isJa: true }) : '') +
        '<button class="icon-btn" data-act="delWrong" data-id="' + esc(w.id) + '">✕</button>' +
        '</div>';
    }).join('');

    return '<div class="pad">' +
      '<button class="back-btn" data-act="back" data-fallback="/me">← 返回' + esc(YQ.prevLabel('我的')) + '</button>' +
      pageHead('错题本', list.length ? '共 ' + list.length + ' 道待复习' : '', list.length ? '<button class="btn primary sm" data-act="startReview">复习</button>' : '') +
      (list.length ? rows : empty('还没有错题', '做错的题会自动出现在这里')) +
      '</div>';
  }

  function historyScreen() {
    var rows = state.history.map(function (h) {
      return '<button class="hist-row big" data-act="openHistory" data-id="' + h.id + '">' +
        '<span class="hr-main"><b>' + esc(h.title) + '</b><em>' + esc(YQ.timeLabel(h.at)) + ' · ' + esc(h.level || '') + '</em></span>' +
        '<span class="hr-score">' + h.correct + '/' + h.total + '</span></button>';
    }).join('');
    return '<div class="pad">' +
      '<button class="back-btn" data-act="back" data-fallback="/me">← 返回' + esc(YQ.prevLabel('我的')) + '</button>' +
      pageHead('练习记录', state.history.length ? '共 ' + state.history.length + ' 次练习' : '') +
      (rows || empty('还没有记录', '完成一次练习后会出现在这里')) +
      '</div>';
  }

  function wordBook() {
    var rows = state.words.saved.map(function (v, i) {
      return '<div class="word-row">' +
        '<button class="word-main" data-act="speak" data-text="' + esc(v.w) + '" data-reading="' + esc(v.r) + '">' +
          '<span class="w">' + esc(v.w) + '</span><span class="r">' + esc(v.r) + '</span>' +
          '<span class="m">' + esc(String(v.m).split('；').slice(0, 2).join('；')) + '</span>' +
        '</button>' +
        '<button class="icon-btn" data-act="removeSaved" data-i="' + i + '">✕</button>' +
        '</div>';
    }).join('');
    return '<div class="pad">' +
      '<button class="back-btn" data-act="back" data-fallback="/me">← 返回' + esc(YQ.prevLabel('我的')) + '</button>' +
      pageHead('单词本', state.words.saved.length ? '共 ' + state.words.saved.length + ' 个单词' : '') +
      (rows || empty('单词本还是空的', '在单词列表里点 ☆ 就能收藏')) +
      '</div>';
  }

  function settings() {
    var s = state.settings;
    var stepper = function (label, key, min, max) {
      return '<div class="set-row"><span>' + label + '</span>' +
        '<span class="stepper">' +
          '<button data-act="step" data-key="' + key + '" data-d="-1">−</button>' +
          '<b>' + s[key] + '</b>' +
          '<button data-act="step" data-key="' + key + '" data-d="1">+</button>' +
        '</span></div>';
    };

    return '<div class="pad">' +
      '<button class="back-btn" data-act="back" data-fallback="/me">← 返回' + esc(YQ.prevLabel('我的')) + '</button>' +
      pageHead('设置') +
      '<section class="card">' +
        '<div class="card-title">外观模式</div>' +
        '<div class="seg theme-seg" role="group" aria-label="外观模式">' +
          [['light', '浅色'], ['dark', '深色'], ['system', '跟随系统']].map(function (option) {
            var active = option[0] === s.theme;
            return '<button type="button" class="seg-btn' + (active ? ' on' : '') + '" data-act="setTheme" data-v="' +
              option[0] + '" aria-pressed="' + active + '">' + option[1] + '</button>';
          }).join('') + '</div>' +
      '</section>' +
      '<section class="card">' +
        '<div class="card-title">学习级别</div>' +
        '<div class="chip-row">' + ['N5', 'N4', 'N3', 'N2', 'N1'].map(function (lv) {
          return '<button class="chip' + (lv === s.level ? ' on' : '') + '" data-act="setLevel" data-v="' + lv + '">' + lv + '</button>';
        }).join('') + '</div>' +
        '<div class="muted tiny">N5 最简单，N1 最难。零基础建议从 N5 开始。</div>' +
      '</section>' +
      '<section class="card">' +
        '<div class="card-title">每个语法出几道题</div>' +
        stepper('最少', 'minQ', 1, 5) +
        stepper('最多', 'maxQ', 1, 8) +
        stepper('每日复习抽题', 'reviewCount', 5, 40) +
        stepper('随机做题数量', 'randomCount', 5, 40) +
      '</section>' +
      '<section class="card">' +
        '<div class="card-title">语音与体验</div>' +
        '<div class="set-row"><span>单词卡自动发音</span>' +
          '<button class="switch' + (s.autoSpeak ? ' on' : '') + '" data-act="toggleAutoSpeak"><i></i></button></div>' +
        '<div class="set-row"><span>语速</span>' +
          '<input type="range" min="0.6" max="1.4" step="0.02" value="' + s.rate + '" id="rate-range">' +
          '<b class="rate-num">' + s.rate.toFixed(2) + '</b></div>' +
        '<div class="muted tiny">日语由手机上的神经语音模型实时合成，断网也可朗读。点击题目与解析里的 ' + YQ.speakerIcon() + ' 可读出其中的日语。</div>' +
      '</section>' +
      '<section class="card">' +
        '<div class="card-title">诊断与崩溃日志' + (YQ.bridge && YQ.bridge.hasCrashLog && YQ.bridge.hasCrashLog() ? ' <span class="wd-tag bad">检测到上次异常</span>' : '') + '</div>' +
        '<div class="muted tiny">如果出现播音闪退或异常，点下方复制或导出日志发给开发者即可定位原因。</div>' +
        '<div class="diag-actions">' +
          '<button type="button" class="btn primary sm" data-act="diagView">查看日志</button>' +
          '<button type="button" class="btn ghost sm" data-act="diagCopy">复制日志</button>' +
          '<button type="button" class="btn ghost sm" data-act="diagShare">导出 / 分享</button>' +
          '<button type="button" class="btn ghost sm" data-act="diagClear">清空</button>' +
        '</div>' +
        '<pre id="diag-log-box" class="diag-log-box" style="display:none"></pre>' +
      '</section>' +
      '<section class="card">' +
        '<div class="card-title">数据</div>' +
        '<button class="btn danger wide" data-act="resetAll">清除全部学习数据</button>' +
        '<div class="muted tiny mt8">会清空进度、错题本、单词本和练习记录。</div>' +
      '</section>' +
      '</div>';
  }

  function about() {
    var vocabTotal = statNum('vocab', 8564);
    var kanjiTotal = statNum('kanji', 2383);
    var grammarTotal = statNum('grammars', 904);
    var questionTotal = statNum('questions', 2432);
    var lessonTotal = statNum('lessons', 30);
    return '<div class="pad">' +
      '<button class="back-btn" data-act="back" data-fallback="/me">← 返回' + esc(YQ.prevLabel('我的')) + '</button>' +
      pageHead('关于', 'YAKIQUIZ ANDROID // v2.8.03') +
      '<section class="card">' +
        '<div class="card-title">这是什么</div>' +
        '<p class="about-p">这是把 Windows 版「YakiQuiz 做题机」移植到安卓的应用。v2.0 将它扩展为完整的 N5→N1 学习体系：五十音、' +
          fmt(vocabTotal) + ' 个单词、' + fmt(kanjiTotal) + ' 个常用汉字、' + fmt(lessonTotal) +
          ' 节系统课，以及 FSRS-lite 每日遗忘曲线复习与「自写词朗读实验室」。</p>' +
        '<p class="about-p">题库包含 <b>' + fmt(questionTotal) + '</b> 道语法题（<b>' + fmt(grammarTotal) +
          '</b> 个语法点，N5–N1），支持选择、排序、星号三种题型，做完可以看到逐题解析与每个选项的含义。</p>' +
      '</section>' +
      '<section class="card">' +
        '<div class="card-title">数据来源与许可</div>' +
        '<div class="src-item"><b>语法题库</b><span>提取自 YakiQuiz v1.0（作者 @H8x0n）。其中 JLPT 真题由第三方整理，jpnotes.dev 模拟题采用 CC BY-NC 4.0。</span></div>' +
        '<div class="src-item"><b>词汇 · Kotoba JLPT / OpenJLPT</b><span>N5–N1 共 ' + fmt(vocabTotal) +
          ' 个单词的词表与 JLPT 分级参考 Kotoba JLPT / OpenJLPT 开放数据；例句随单词卡展示。特此致谢。</span></div>' +
        '<div class="src-item"><b>词典 · JMdict</b><span>词条与释义来自 JMdict（© EDRDG），采用 CC BY-SA 4.0 许可，随应用离线分发。</span></div>' +
        '<div class="src-item"><b>汉字 · KANJIDIC2</b><span>' + fmt(kanjiTotal) +
          ' 个 N5–N1 常用汉字的音读、训读、笔画与例词来自 KANJIDIC2（© EDRDG），采用 CC BY-SA 4.0 许可。</span></div>' +
        '<div class="src-item"><b>发音 · VOICEVOX Nemo</b><span>使用 VOICEVOX Core 0.17.1 + VOICEVOX Nemo（n0.vvm）在设备上离线合成日语语音，OpenJTalk 提供分词与读音。VOICEVOX Nemo 语音模型由 VOICEVOX 项目提供，按其官方许可使用，特此致谢。</span></div>' +
        '<div class="src-item"><b>五十音与系统课</b><span>为本应用编写，可自由使用。</span></div>' +
        '<div class="src-item"><b>本应用</b><span>个人学习用途的移植版本，与原作者无隶属关系。若你喜欢原版，请支持原作者。</span></div>' +
      '</section>' +
      '<section class="card">' +
        '<div class="card-title">小提示</div>' +
        '<p class="about-p">所有数据都在本地，断网也能用。答题与复习记录保存在手机本地，卸载应用会一起删除。</p>' +
      '</section>' +
      '</div>';
  }

  // =====================================================================
  // 单词卡 / 假名详情 / 挑选语法 —— sheet 与全屏
  // =====================================================================
  function flashScreen() {
    if (!flash || !flash.deck.length) {
      return { html: '<div class="pad"><div class="card">没有单词卡。<button class="btn primary wide" data-act="goto" data-to="/learn/words">去选单词</button></div></div>' };
    }
    var v = flash.deck[flash.i];
    var flipped = flash.flipped;
    var pct = Math.round(((flash.i) / flash.deck.length) * 100);
    return {
      html: '<div class="quiz-top">' +
          '<div class="quiz-head"><div class="quiz-count"><b>' + (flash.i + 1) + '</b> / ' + flash.deck.length + '</div>' +
          '<div class="quiz-title">单词记忆</div>' +
          '<button class="quiz-exit" data-act="flashExit">退出</button></div>' +
          '<div class="bar"><i style="width:' + pct + '%"></i></div>' +
        '</div>' +
        '<div class="flash-wrap">' +
          '<div class="flash-card" data-act="flashFlip">' +
            '<div class="flash-word">' + esc(v.w) + '</div>' +
            (flipped
              ? '<div class="flash-reading">' + esc(v.r) + '</div><div class="flash-meaning">' + esc(v.m) + '</div>'
              : '<div class="flash-tip">点一下看读音和意思</div>') +
            '<button class="speak-btn" data-act="speak" data-text="' + esc(v.w) + '" data-reading="' + esc(v.r) + '">' + YQ.speakerIcon() + '</button>' +
          '</div>' +
        '</div>' +
        '<div class="quiz-foot">' +
          '<button class="btn ghost" data-act="flashNo">不认识</button>' +
          '<button class="btn primary" data-act="flashYes">认识</button>' +
        '</div>',
      immersive: true,
      after: function () {
        if (!state.settings.autoSpeak) return;
        var card = document.querySelector('.flash-card');
        setTimeout(function () {
          if (card && card.isConnected && !card.querySelector('.speaking')) {
            YQ.speak(v.w, { reading: v.r, el: card.querySelector('.speak-btn') });
          }
        }, 220);
      }
    };
  }

  // =====================================================================
  // actions
  // =====================================================================
  YQ.action('dailyLesson', function () {
    var plan = buildDailyPlan();
    if (plan.lesson) YQ.go('/lesson/' + plan.lesson.i);
    else YQ.go('/learn/lessons');
  });

  YQ.action('lessonBack', function () {
    YQ.back('/learn/lessons');
  });

  YQ.action('dailyWords', function () {
    var plan = buildDailyPlan();
    if (!plan.words.length) { YQ.toast('当前级别暂无词条'); return; }
    if (global.YQ_SRS && typeof global.YQ_SRS.ensureEnrolled === 'function') {
      plan.words.forEach(function (v) {
        var key = global.YQ_SRS.vocabKey ? global.YQ_SRS.vocabKey(v.w, v.r) : ('v:' + v.w + '|' + v.r);
        global.YQ_SRS.ensureEnrolled(key, { type: 'v', w: v.w, r: v.r, m: v.m, lv: v.lv || v.l || plan.level, ex: v.ex || '' });
      });
      if (typeof global.YQ_SRS.flush === 'function') global.YQ_SRS.flush();
    }
    markDailyFlag('words');
    flash = { deck: plan.words.slice(), i: 0, flipped: false, known: 0 };
    YQ.go('/flash');
  });

  YQ.action('dailyQuiz', function () {
    var level = state.settings.level || 'N5';
    var qs = D.randomQuestions(level, 5);
    if (!qs.length) { YQ.toast('这个级别暂时没有题目'); return; }
    markDailyFlag('quiz');
    YQ_QUIZ.startGrammar({
      title: '每日语法巩固',
      subtitle: level + ' 今日 5 题',
      questions: qs,
      level: level,
      mode: 'random'
    });
  });

  YQ.action('dailyReview', function () {
    YQ.go('/review');
  });

  YQ.action('setPracticeTab', function (el) {
    practiceTab = el.getAttribute('data-v') || 'gen';
    YQ.render();
  });

  YQ.action('setLevel', function (el) {
    state.settings.level = el.getAttribute('data-v');
    YQ.save();
    YQ.render();
  });

  YQ.action('setWordLevel', function (el) {
    state.settings.wordLevel = el.getAttribute('data-v');
    vocabShown = 60;
    YQ.save();
    YQ.render();
  });

  YQ.action('setWordScope', function (el) {
    state.settings.wordScope = el.getAttribute('data-v') || 'dict';
    vocabShown = 60;
    YQ.save();
    YQ.render();
  });

  YQ.action('setWordKanaRow', function (el) {
    state.settings.wordKanaRow = el.getAttribute('data-v') || 'all';
    vocabShown = 60;
    YQ.save();
    YQ.render();
  });

  YQ.action('setKanjiFilter', function (el) {
    kanjiFilter = el.getAttribute('data-v') || 'INHERITED';
    kanjiShown = 120;
    YQ.render();
  });

  YQ.action('kanjiMore', function () {
    kanjiShown += 120;
    YQ.render();
  });

  YQ.action('setLessonStage', function (el) {
    state.settings.lessonStage = el.getAttribute('data-v') || 'all';
    YQ.save();
    YQ.render();
  });

  YQ.action('enrollWord', function (el) {
    var engine = global.YQ_SRS;
    if (!engine || typeof engine.ensureEnrolled !== 'function') {
      YQ.toast('复习引擎未加载，请重新打开应用');
      return;
    }
    var w = el.getAttribute('data-w') || '';
    if (!w) return;
    var r = el.getAttribute('data-r') || '';
    var m = el.getAttribute('data-m') || '';
    var lv = el.getAttribute('data-lv') || 'N5';
    var ex = el.getAttribute('data-ex') || '';
    var key = engine.vocabKey ? engine.vocabKey(w, r) : ('v:' + w + '|' + r);
    engine.ensureEnrolled(key, { type: 'v', w: w, r: r, m: m, lv: lv, ex: ex });
    if (typeof engine.flush === 'function') engine.flush();
    el.classList.add('on');
    el.textContent = '✓ 已复习';
    el.disabled = true;
    YQ.haptic(12);
    YQ.toast('已把「' + w + '」加入每日复习', 2000);
  });

  YQ.action('setKanaType', function (el) {
    var v = el.getAttribute('data-v') || 'both';
    state.settings.kanaType = (v === 'kata' || v === 'hira') ? v : 'both';
    state.settings.kanaTypeTouched = 1;
    YQ.save();
    YQ.render();
  });

  YQ.action('setKanaGroup', function (el) {
    state.settings.kanaGroup = el.getAttribute('data-v');
    YQ.save();
    YQ.render();
  });

  YQ.action('kanaDetail', function (el) {
    var dataType = el.getAttribute('data-type') || currentKanaType();
    if (dataType !== 'kata' && dataType !== 'hira' && dataType !== 'both') dataType = 'hira';
    var clicked = el.getAttribute('data-k') || '';
    var r = el.getAttribute('data-r') || '';
    var pair = kanaPairFor(clicked, dataType);
    var hiraChar = pair.hira, kataChar = pair.kata;
    var displayChar = dataType === 'kata' ? kataChar : (dataType === 'both' ? hiraChar : clicked);
    var displayRomaji = pair.romaji || r;
    var markType = dataType === 'kata' ? 'kata' : 'hira';
    var markChar = markType === 'kata' ? kataChar : hiraChar;
    var key = kanaKey(markType, markChar);
    var mastered = !!state.kana.mastered[key];
    var ex = D.examplesForKana(markType, markChar, 3);
    var examples = ex.map(function (v) {
      return '<button class="ex-row" data-act="speak" data-text="' + esc(v.w) + '" data-reading="' + esc(v.r) + '">' +
        '<b>' + esc(v.w) + '</b><span>' + esc(v.r) + '</span><em>' + esc(String(v.m || '').split('；')[0]) + '</em></button>';
    }).join('');
    var kanaObj = { hira: hiraChar, kata: kataChar, romaji: displayRomaji, r: displayRomaji, k: displayChar, group: pair.group || '' };
    var detailAid = (global.YQ.KanaDrills && typeof global.YQ.KanaDrills.renderDetailAid === 'function')
      ? global.YQ.KanaDrills.renderDetailAid(kanaObj) : '';
    YQ.sheet(
      '<div class="kana-sheet">' +
        '<div class="ks-main"><span class="ks-kana">' + esc(displayChar) + '</span>' +
          '<span class="ks-romaji">' + esc(displayRomaji) + '</span>' +
          '<button class="speak-btn big" data-act="speak" data-kana="1" data-text="' + esc(displayChar) + '">' + YQ.speakerIcon() + '</button>' +
        '</div>' +
        (dataType === 'both'
          ? '<div class="muted tiny ks-pair-line">' + esc(hiraChar) + ' ⇄ ' + esc(kataChar) + ' · ' + esc(displayRomaji) + '</div>'
          : '') +
        (detailAid ? '<div class="kana-aid-wrap" data-guide="kana-detail-aid">' + detailAid + '</div>' : '') +
        (examples ? '<div class="ks-label">包含这个假名的单词</div>' + examples : '') +
        '<button class="btn ghost wide" data-act="writeFromKana" data-k="' + esc(markChar) + '" data-r="' + esc(displayRomaji) + '">练习书写</button>' +
        '<button class="btn ' + (mastered ? 'ghost' : 'primary') + ' wide mt8" data-act="kanaMaster" data-k="' + esc(markChar) + '" data-type="' + markType + '">' +
          (mastered ? '取消「已掌握」' : '标记为已掌握') + '</button>' +
      '</div>',
      { after: function () { YQ.speak(displayChar, { isKana: true, el: document.querySelector('#sheet .speak-btn') || el, user: true }); } }
    );
  });

  YQ.action('kanaMaster', function (el) {
    var type = el.getAttribute('data-type') || currentKanaType();
    type = type === 'kata' ? 'kata' : 'hira';
    var k = el.getAttribute('data-k');
    var key = kanaKey(type, k);
    if (state.kana.mastered[key]) delete state.kana.mastered[key];
    else state.kana.mastered[key] = 1;
    YQ.save();
    YQ.closeSheet();
    YQ.render();
  });

  YQ.action('kanaReset', function () {
    YQ.confirm('清空假名掌握标记？', '只清除「已掌握」记录，不影响其他学习数据。', '清空').then(function (ok) {
      if (!ok) return;
      state.kana.mastered = {};
      YQ.save();
      YQ.render();
    });
  });

  YQ.action('kanaPractice', function () {
    var type = currentKanaType();
    if (type !== 'kata') type = 'hira';
    YQ.sheet(
      '<div class="sheet-title">假名练习</div>' +
      '<div class="muted tiny">选择一种练习方式，每次 10 题</div>' +
      '<button class="sheet-opt" data-act="startKanaDrill" data-mode="k2r" data-type="' + type + '"><b>看假名选读音</b><span>あ → a</span></button>' +
      '<button class="sheet-opt" data-act="startKanaDrill" data-mode="r2k" data-type="' + type + '"><b>看读音选假名</b><span>ka → か</span></button>' +
      '<button class="sheet-opt" data-act="startKanaDrill" data-mode="listen" data-type="' + type + '"><b>听发音选假名</b><span>' + YQ.speakerIcon() + ' → か</span></button>',
      { tall: true }
    );
  });

  YQ.action('startKanaDrill', function (el) {
    var mode = el.getAttribute('data-mode');
    var type = el.getAttribute('data-type') || 'hira';
    YQ.closeSheet();
    var pool = D.kanaList(type, 'seion').concat(D.kanaList(type, 'dakuon')).concat(D.kanaList(type, 'yoon'));
    pool = pool.filter(function (k) { return k.k; });
    var picks = YQ.sample(pool, 10);
    var qs = picks.map(function (k) {
      var others = YQ.sample(pool.filter(function (x) { return x.r !== k.r; }), 3);
      if (mode === 'k2r') {
        var opts = YQ.shuffle([k.r].concat(others.map(function (o) { return o.r; })));
        return { drill: true, head: k.k, hint: '这个假名的读音是？', options: opts, answer: opts.indexOf(k.r), explain: k.k + ' 读作 ' + k.r, speak: k.k, isKana: true, autoSpeak: false };
      }
      if (mode === 'r2k') {
        var opts2 = YQ.shuffle([k.k].concat(others.map(function (o) { return o.k; })));
        return { drill: true, head: k.r, hint: '这个读音对应哪个假名？', options: opts2, answer: opts2.indexOf(k.k), explain: k.r + ' 写作 ' + k.k, speak: k.k, isKana: true, autoSpeak: false };
      }
      var opts3 = YQ.shuffle([k.k].concat(others.map(function (o) { return o.k; })));
      return { drill: true, head: '🎧', hint: '听发音，选出正确的假名', options: opts3, answer: opts3.indexOf(k.k), explain: '读作 ' + k.r + '，写作 ' + k.k, speak: k.k, isKana: true, autoSpeak: true, replay: true };
    });
    YQ_QUIZ.startDrill({ title: '假名练习', subtitle: type === 'hira' ? '平假名' : '片假名', questions: qs, level: type });
  });

  YQ.action('wordDetail', function (el) {
    var w = el.getAttribute('data-w'), r = el.getAttribute('data-r');
    var saved = state.words.saved.some(function (s) { return s.w === w && s.r === r; });
    var known = !!(state.words.known && (state.words.known[w + '|' + r] || state.words.known[w]));
    var v = null;
    D.vocab.forEach(function (x) { if (x.w === w && x.r === r) v = x; });
    if (!v) return;
    YQ.sheet(
      '<div class="kana-sheet">' +
        '<div class="ks-main"><span class="ks-kana word">' + esc(v.w) + '</span>' +
          '<span class="ks-romaji">' + esc(v.r) + '</span>' +
          '<button class="speak-btn big" data-act="speak" data-text="' + esc(v.w) + '" data-reading="' + esc(v.r) + '">' + YQ.speakerIcon() + '</button>' +
        '</div>' +
        '<div class="ks-label">中文意思</div>' +
        '<div class="word-meaning">' + esc(v.m) + '</div>' +
        (v.ex ? '<div class="ks-label">例句</div>' +
          '<div class="word-ex" data-kara="1"><span class="kara-box" data-kara="1">' + karaokeHtmlFor(v.ex) + '</span>' +
          YQ.speechButton('mini-speak', '朗读例句', v.ex, { isJa: true }) + '</div>' : '') +
        '<div class="ks-label">词性 / 级别</div>' +
        '<div class="muted small">' + esc(v.p) + ' · ' + esc(v.l) + '</div>' +
        '<button class="btn ' + (known ? 'ghost' : 'primary') + ' wide mt12" data-act="toggleKnownWord" data-w="' + esc(v.w) + '" data-r="' + esc(v.r) + '">' +
          (known ? '取消「已学」标记' : '标记为已学单词') + '</button>' +
        '<button class="btn ghost wide mt8" data-act="toggleWord" data-w="' + esc(v.w) + '" data-r="' + esc(v.r) + '">' +
          (saved ? '从单词本移除' : '加入单词本') + '</button>' +
      '</div>',
      { after: function () { YQ.speak(v.w, { reading: v.r, el: document.querySelector('#sheet .speak-btn') || el, user: true }); } }
    );
  });

  YQ.action('toggleKnownWord', function (el) {
    var w = el.getAttribute('data-w'), r = el.getAttribute('data-r');
    var k = w + '|' + r;
    if (state.words.known[k] || state.words.known[w]) {
      delete state.words.known[k];
      delete state.words.known[w];
      YQ.toast('已取消已学标记');
    } else {
      state.words.known[k] = 1;
      YQ.recordStudy(1, 1);
      YQ.toast('已标记为已学单词');
    }
    YQ.save();
    if (YQ.isSheetOpen()) YQ.closeSheet();
    YQ.render();
  });

  YQ.action('toggleWord', function (el) {
    var w = el.getAttribute('data-w'), r = el.getAttribute('data-r');
    var idx = -1;
    state.words.saved.forEach(function (s, i) { if (s.w === w && s.r === r) idx = i; });
    if (idx >= 0) {
      state.words.saved.splice(idx, 1);
      YQ.toast('已从单词本移除');
    } else {
      var v = null;
      D.vocab.forEach(function (x) { if (x.w === w && x.r === r) v = x; });
      if (v) state.words.saved.unshift({ w: v.w, r: v.r, m: v.m, p: v.p, l: v.l });
      YQ.toast('已加入单词本');
    }
    YQ.save();
    if (YQ.isSheetOpen()) YQ.closeSheet();
    YQ.render();
  });

  YQ.action('removeSaved', function (el) {
    var i = parseInt(el.getAttribute('data-i'), 10);
    state.words.saved.splice(i, 1);
    YQ.save();
    YQ.render();
  });

  function activeWordPool() {
    var wordScope = state.settings.wordScope || 'dict';
    var level = state.settings.wordLevel || 'ALL';
    var kanaRow = state.settings.wordKanaRow || 'all';
    var base = wordScope === 'learned'
      ? buildLearnedWordsList().filter(function (v) { return level === 'ALL' || v.lv === level; })
      : D.vocabOfLevel(level);
    return base.filter(function (v) { return kanaRow === 'all' || kanaRowOfWord(v) === kanaRow; });
  }

  YQ.action('startFlash', function () {
    var pool = activeWordPool();
    if (!pool.length) { YQ.toast('当前分类下还没有可用单词'); return; }
    flash = { deck: YQ.sample(pool, Math.min(20, pool.length)), i: 0, flipped: false };
    YQ.go('/flash');
  });

  YQ.action('flashFlip', function () { flash.flipped = !flash.flipped; YQ.render(); });
  YQ.action('flashYes', function () {
    if (!flash) return;
    var v = flash.deck[flash.i];
    state.words.known[v.w + '|' + v.r] = 1;
    YQ.recordStudy(1, 1);
    nextFlash();
  });
  YQ.action('flashNo', function () {
    if (!flash) return;
    var v = flash.deck[flash.i];
    delete state.words.known[v.w + '|' + v.r];
    YQ.recordStudy(1, 0);
    nextFlash();
  });

  function nextFlash() {
    YQ.save();
    flash.flipped = false;
    if (flash.i >= flash.deck.length - 1) {
      YQ.toast('这一组记完了');
      flash = null;
      YQ.back('/learn/words');
      return;
    }
    flash.i += 1;
    YQ.render();
  }

  YQ.action('flashExit', function () { flash = null; YQ.back('/learn/words'); });

  YQ.action('startVocabQuiz', function () {
    var level = state.settings.wordLevel || 'ALL';
    var pool = activeWordPool();
    if (!pool.length) { YQ.toast('当前分类下还没有可用单词'); return; }
    var distractorPool = D.vocabOfLevel(level === 'ALL' ? 'N5' : level);
    var picks = YQ.sample(pool, Math.min(10, pool.length));
    var qs = picks.map(function (v) {
      var others = YQ.sample(distractorPool.filter(function (x) { return x.m !== v.m; }), 3);
      var opts = YQ.shuffle([v.m].concat(others.map(function (o) { return o.m; })));
      return {
        drill: true, head: v.w, hint: v.r + ' · ' + '选择正确的中文意思',
        options: opts.map(function (o) { return o.split('；')[0]; }),
        answer: opts.indexOf(v.m), explain: v.w + '（' + v.r + '）：' + v.m,
        speak: v.w, reading: v.r, autoSpeak: true, chineseOptions: true
      };
    });
    YQ_QUIZ.startDrill({ title: state.settings.wordScope === 'learned' ? '已学单词抽测' : '单词测试', subtitle: level === 'ALL' ? '全部' : level, questions: qs, level: level });
  });

  YQ.action('vocabMore', function () { vocabShown += 60; YQ.render(); });

  YQ.action('openLesson', function (el) {
    YQ.go('/lesson/' + el.getAttribute('data-id'));
  });

  YQ.action('lessonDone', function (el) {
    var id = el.getAttribute('data-id');
    var res = null;
    if (state.lessons[id]) delete state.lessons[id];
    else {
      state.lessons[id] = 1;
      YQ.recordStudy(1, 1);
      res = YQ.Progress && YQ.Progress.enrollLesson ? YQ.Progress.enrollLesson(id) : null;
    }
    YQ.save();
    YQ.render();
    if (res) {
      YQ.toast('已完成本课！已自动继承 ' + (res.wordsAdded || 0) + ' 个本课词到拼词与复习池');
    }
  });

  YQ.action('lessonQuiz', function (el) {
    var id = el.getAttribute('data-id');
    var lessons = global.YQ_LESSONS || [];
    var l = null;
    lessons.forEach(function (x) { if (x.i === id) l = x; });
    if (!l || !l.quiz) return;
    var qs = l.quiz.map(function (q) {
      return { drill: true, head: q.q, hint: '', options: q.o, answer: q.a, explain: q.e, small: true };
    });
    YQ_QUIZ.startDrill({ title: l.t, subtitle: '本课练习', questions: qs, level: l.tag });
  });

  YQ.action('lessonGrammar', function (el) {
    var q = el.getAttribute('data-q') || '';
    var found = q ? D.searchGrammars(q, '', 6) : [];
    var lines = found.map(function (g) { return D.grammarName(g); }).filter(Boolean);
    draft = lines.length ? lines.join('\n') : q;
    YQ.go('/practice');
    YQ.toast(lines.length ? '已填入相关语法，点「生成练习」' : '已填入关键词，可点「从题库挑选」', 2400);
  });

  // ---------- 语法练习：生成 / 挑选 / 复习 / 随机 ----------
  function readDraft() {
    var ta = document.getElementById('grammar-input');
    if (ta) draft = ta.value;
    return draft;
  }

  YQ.action('genGrammar', function () {
    var text = readDraft();
    var parsed = D.parseGrammarInput(text);
    if (!parsed.length) {
      YQ.toast('先输入今天学的语法吧');
      return;
    }
    var found = [], missing = [];
    parsed.forEach(function (p) {
      if (p.grammar) found.push(p.grammar.i);
      else missing.push(p.text);
    });
    if (!found.length) {
      YQ.toast('没有匹配到题库中的语法：' + missing[0]);
      return;
    }
    if (missing.length) YQ.toast('有 ' + missing.length + ' 条没匹配到，已忽略');
    var qs = D.buildQuizFromGrammars(found, state.settings.minQ, state.settings.maxQ);
    var titles = parsed.filter(function (p) { return p.grammar; }).map(function (p) { return D.grammarName(p.grammar); });
    YQ_QUIZ.startGrammar({
      title: '今日练习',
      subtitle: titles.slice(0, 4).join(' · ') + (titles.length > 4 ? ' 等' : ''),
      questions: qs,
      level: state.settings.level,
      mode: 'grammar'
    });
  });

  YQ.action('pickGrammar', function () {
    picked = {};
    var level = state.settings.level;
    var html =
      '<div class="sheet-title">从题库挑选语法</div>' +
      '<div class="chip-row">' + ['N5', 'N4', 'N3', 'N2', 'N1'].map(function (lv) {
        return '<button class="chip' + (lv === level ? ' on' : '') + '" data-act="pickLevel" data-v="' + lv + '">' + lv + '</button>';
      }).join('') + '</div>' +
      '<input class="input" id="g-search" placeholder="搜索语法 / 意思" data-autofocus>' +
      '<div class="pick-list" id="pick-list"></div>' +
      '<div class="sheet-foot"><span class="muted tiny" id="pick-count">已选 0 个</span>' +
        '<button class="btn primary sm" data-act="confirmPick">生成练习</button></div>';

    YQ.sheet(html, {
      tall: true,
      after: function (box) {
        var listEl = box.querySelector('#pick-list');
        var searchEl = box.querySelector('#g-search');
        var countEl = box.querySelector('#pick-count');

        function draw() {
          var res = D.searchGrammars(searchEl.value, state.settings.level, 40);
          listEl.innerHTML = res.map(function (g) {
            var on = !!picked[g.i];
            return '<button class="pick-row' + (on ? ' on' : '') + '" data-act="pickToggle" data-id="' + g.i + '">' +
              '<span class="pr-pattern">' + esc(g.p) + '</span>' +
              '<span class="pr-meaning">' + esc(g.m) + '</span>' +
              '<span class="pr-check">' + (on ? '✓' : '') + '</span></button>';
          }).join('') || '<div class="empty tiny">没有找到</div>';
          countEl.textContent = '已选 ' + Object.keys(picked).length + ' 个';
        }
        searchEl.addEventListener('input', draw);
        box.querySelectorAll('[data-act="pickLevel"]').forEach(function (b) {
          b.addEventListener('click', function () {
            state.settings.level = b.getAttribute('data-v');
            YQ.save();
            box.querySelectorAll('[data-act="pickLevel"]').forEach(function (x) { x.classList.remove('on'); });
            b.classList.add('on');
            draw();
          });
        });
        draw();
      }
    });
  });

  YQ.action('pickToggle', function (el) {
    var id = el.getAttribute('data-id');
    if (picked[id]) delete picked[id];
    else picked[id] = 1;
    el.classList.toggle('on');
    el.querySelector('.pr-check').textContent = picked[id] ? '✓' : '';
    var c = document.getElementById('pick-count');
    if (c) c.textContent = '已选 ' + Object.keys(picked).length + ' 个';
  });

  YQ.action('confirmPick', function () {
    var ids = Object.keys(picked);
    if (!ids.length) { YQ.toast('先选几个语法点'); return; }
    var names = ids.map(function (id) { var g = D.grammarById(id); return g ? g.p : id; });
    draft = names.join('\n');
    YQ.closeSheet();
    var qs = D.buildQuizFromGrammars(ids, state.settings.minQ, state.settings.maxQ);
    YQ_QUIZ.startGrammar({
      title: '语法练习',
      subtitle: names.slice(0, 4).join(' · ') + (names.length > 4 ? ' 等' : ''),
      questions: qs,
      level: state.settings.level,
      mode: 'pick'
    });
  });

  YQ.action('startReview', function () {
    if (!state.wrong.length) { YQ.toast('错题本是空的'); return; }
    var qmap = {};
    D.questions.forEach(function (q) { qmap[q.i] = q; });
    var ids = state.wrong.slice(0, state.settings.reviewCount).map(function (w) { return w.id; });
    var qs = ids.map(function (id) { return qmap[id]; }).filter(Boolean);
    if (!qs.length) { YQ.toast('错题对应的题目找不到了'); return; }
    YQ_QUIZ.startGrammar({
      title: '每日复习',
      subtitle: '错题回顾',
      questions: qs,
      level: '',
      mode: 'review'
    });
  });

  YQ.action('startRandom', function () {
    var level = state.settings.level;
    var qs = D.randomQuestions(level, state.settings.randomCount);
    if (!qs.length) { YQ.toast('这个级别暂时没有题目'); return; }
    YQ_QUIZ.startGrammar({
      title: '随机做题',
      subtitle: level + ' 随机 ' + qs.length + ' 题',
      questions: qs,
      level: level,
      mode: 'random'
    });
  });

  YQ.action('openHistory', function (el) {
    var id = el.getAttribute('data-id');
    var h = null;
    state.history.forEach(function (x) { if (x.id === id) h = x; });
    if (!h) return;
    var qmap = {};
    D.questions.forEach(function (q) { qmap[q.i] = q; });
    var questions = h.qids.map(function (qid) { return qmap[qid]; }).filter(Boolean);
    if (!questions.length) { YQ.toast('题目数据缺失'); return; }
    var details = questions.map(function (q, i) {
      var ans = h.answers[i];
      var ok = YQ_QUIZ.isCorrect(q, ans);
      return { q: q, ans: ans, ok: ok };
    });
    // 用只读结果视图展示
    YQ_QUIZ.showHistory({
      id: h.id, at: h.at, title: h.title, subtitle: h.subtitle, level: h.level,
      total: h.total, correct: h.correct, details: details
    });
  });

  YQ.action('delWrong', function (el) {
    var id = el.getAttribute('data-id');
    state.wrong = state.wrong.filter(function (w) { return w.id !== id; });
    YQ.save();
    YQ.render();
  });

  YQ.action('step', function (el) {
    var key = el.getAttribute('data-key');
    var d = parseInt(el.getAttribute('data-d'), 10);
    var limits = { minQ: [1, 5], maxQ: [1, 8], reviewCount: [5, 40], randomCount: [5, 40] };
    var lim = limits[key] || [1, 20];
    var v = (state.settings[key] || lim[0]) + d;
    if (v < lim[0]) v = lim[0];
    if (v > lim[1]) v = lim[1];
    state.settings[key] = v;
    if (key === 'minQ' && state.settings.maxQ < v) state.settings.maxQ = v;
    if (key === 'maxQ' && state.settings.minQ > v) state.settings.minQ = v;
    YQ.save();
    YQ.render();
  });

  YQ.action('toggleAutoSpeak', function () {
    state.settings.autoSpeak = !state.settings.autoSpeak;
    YQ.save();
    YQ.render();
  });

  YQ.action('diagView', function () {
    var box = document.getElementById('diag-log-box');
    if (!box) return;
    var text = '';
    if (YQ.bridge && YQ.bridge.getDiagnosticsLog) {
      try { text = String(YQ.bridge.getDiagnosticsLog() || ''); } catch (e) { text = '读取日志失败：' + e.message; }
    } else {
      text = '=== Browser Preview Diagnostics ===\nUA: ' + navigator.userAgent + '\n(原生崩溃与系统退出日志仅在安卓 APK 内可用)';
    }
    box.textContent = text || '(暂无日志)';
    box.style.display = 'block';
    box.scrollTop = box.scrollHeight;
  });

  YQ.action('diagCopy', function () {
    if (YQ.bridge && YQ.bridge.copyDiagnosticsLog) {
      var ok = false;
      try { ok = !!YQ.bridge.copyDiagnosticsLog(); } catch (e) {}
      YQ.toast(ok ? '已复制诊断日志，可直接粘贴发送' : '复制失败，请点「查看日志」手动复制', 2600);
      return;
    }
    var box = document.getElementById('diag-log-box');
    if (box && navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(box.textContent || '').then(function () { YQ.toast('已复制诊断日志'); });
    } else {
      YQ.toast('请在安卓端使用复制或分享功能');
    }
  });

  YQ.action('diagShare', function () {
    if (YQ.bridge && YQ.bridge.shareDiagnosticsLog) {
      try { YQ.bridge.shareDiagnosticsLog(); } catch (e) { YQ.toast('分享失败，请使用「复制日志」'); }
    } else {
      YQ.toast('导出分享仅在安卓 APK 内可用');
    }
  });

  YQ.action('diagClear', function () {
    if (YQ.bridge && YQ.bridge.clearDiagnosticsLog) {
      try { YQ.bridge.clearDiagnosticsLog(); } catch (e) {}
    }
    var box = document.getElementById('diag-log-box');
    if (box) { box.textContent = '(日志已清空)'; }
    YQ.toast('诊断日志已清空');
  });

  YQ.action('resetAll', function () {
    YQ.confirm('清除全部学习数据？', '进度、错题本、单词本、练习记录都会被清空，且无法恢复。', '清除').then(function (ok) {
      if (!ok) return;
      YQ.reset();
      YQ.toast('已清除');
      YQ.go('/home', 'reset');
      setTimeout(function () { YQ.render(); }, 50);
    });
  });

  // 搜索框与语速滑杆（渲染后绑定）
  function bindInputs() {
    var vs = document.getElementById('vocab-search');
    if (vs) {
      vs.value = state.settings.wordQuery || '';
      var timer = null;
      vs.addEventListener('input', function () {
        state.settings.wordQuery = vs.value;
        if (timer) clearTimeout(timer);
        timer = setTimeout(function () {
          vocabShown = 60;
          var scrollY = window.scrollY;
          YQ.render();
          window.scrollTo(0, scrollY);
          var again = document.getElementById('vocab-search');
          if (again) { again.focus(); again.setSelectionRange(again.value.length, again.value.length); }
        }, 260);
      });
    }
    var ta = document.getElementById('grammar-input');
    if (ta) {
      ta.addEventListener('input', function () { draft = ta.value; });
    }
    var rr = document.getElementById('rate-range');
    if (rr) {
      rr.addEventListener('input', function () {
        state.settings.rate = parseFloat(rr.value);
        var num = document.querySelector('.rate-num');
        if (num) num.textContent = state.settings.rate.toFixed(2);
        YQ.save();
      });
      rr.addEventListener('change', function () { YQ.speak('こんにちは'); });
    }
  }

  // ---- 训练模式 / 英雄卡 CTA 事件委托（新模块按钮可能只带 data-kana-mode / data-word-mode） ----
  document.addEventListener('click', function (e) {
    var target = e.target;
    if (!target) return;

    var kanaModeEl = closestAttr(target, 'data-kana-mode');
    if (kanaModeEl) {
      var kanaMode = kanaModeEl.getAttribute('data-kana-mode');
      if (kanaMode === 'sync' || kanaMode === 'sprint' || kanaMode === 'pairs' || kanaMode === 'weak') {
        e.preventDefault();
        e.stopPropagation();
        openKanaMode(kanaMode);
        return;
      }
    }

    var wordModeEl = closestAttr(target, 'data-word-mode');
    if (wordModeEl) {
      var wordMode = wordModeEl.getAttribute('data-word-mode');
      if (wordMode === 'tiles' || wordMode === 'quick') {
        e.preventDefault();
        e.stopPropagation();
        openWordMode(wordMode, currentWordLevel());
        return;
      }
    }

    // 英雄卡 CTA：优先读取 data-kana-cta，否则按薄弱数量智能推荐
    var hero = null, node = target;
    while (node && node !== document.body) {
      if (node.getAttribute && node.getAttribute('data-guide') === 'kana-hero') { hero = node; break; }
      node = node.parentNode;
    }
    if (!hero) return;
    var btn = target;
    while (btn && btn !== hero && btn.nodeType === 1 && btn.tagName !== 'BUTTON' && btn.getAttribute('role') !== 'button') {
      btn = btn.parentNode;
    }
    if (!btn || btn === hero || btn.nodeType !== 1) return;
    if (btn.tagName !== 'BUTTON' && btn.getAttribute('role') !== 'button') return;
    var ctaMode = btn.getAttribute('data-kana-cta') || btn.getAttribute('data-mode') || '';
    if (!ctaMode) {
      var dual = null;
      try {
        if (global.YQ.KanaDrills && typeof global.YQ.KanaDrills.getDualProgress === 'function') {
          dual = global.YQ.KanaDrills.getDualProgress(allKanaPairs());
        }
      } catch (e2) {}
      if (dual && dual.weakCount > 0) ctaMode = 'weak';
      else if (dual && dual.kataLagCount > 0) ctaMode = 'sync';
      else ctaMode = kanaWeakCount() > 0 ? 'weak' : 'sprint';
    }
    e.preventDefault();
    e.stopPropagation();
    openKanaMode(ctaMode);
  }, true);

  global.YQ_SCREENS = { bindInputs: bindInputs, home: home, flash: flashScreen };

  YQ.route('/home', home);
  YQ.route('/daily', dailyScreen);
  YQ.route('/learn', learnKana);
  YQ.route('/learn/kana', learnKana); // alias: drill 返回 / guide 深链兼容
  YQ.route('/learn/words', learnWords);
  YQ.route('/learn/kanji', learnKanji);
  YQ.route('/kanji', learnKanji); // alias: progress.js deep links
  YQ.route('/learn/lessons', learnLessons);
  YQ.route('/lesson/:id', lessonDetail);
  YQ.route('/practice', practice);
  YQ.route('/me', me);
  YQ.route('/me/wrong', wrongBook);
  YQ.route('/me/history', historyScreen);
  YQ.route('/me/words', wordBook);
  YQ.route('/settings', settings);
  YQ.route('/about', about);
  YQ.route('/flash', flashScreen);
})(window);
