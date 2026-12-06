/* YakiQuiz Android — quiz engine: grammar sessions (choice / order / star) and light drills */
(function (global) {
  'use strict';

  var YQ = global.YQ;
  var D = global.YQ_DATA;
  var session = null;
  var resultFilter = 'all';

  function ensureQuizStyles() {
    if (!global.document || typeof global.document.createElement !== 'function') return;
    try {
      if (global.document.getElementById('yq-quiz-thumb-style')) return;
      var style = global.document.createElement('style');
      style.id = 'yq-quiz-thumb-style';
      style.type = 'text/css';
      style.textContent = [
        '.quiz-guide{border:1px solid var(--line);background:var(--card);color:var(--ink2);font-size:12.5px;font-weight:700;flex:none;padding:7px 10px;min-height:34px;}',
        '.quiz-guide:active{border-color:var(--pink);color:var(--pink-d);}',
        '.quiz-exit{font-size:13px;font-weight:700;min-height:34px;padding:7px 10px;}',
        '.quiz-title{font-size:13.5px;}',
        '.quiz-foot.hg-quiz-foot{padding:14px 15px calc(20px + env(safe-area-inset-bottom));gap:12px;}',
        '.hg-quiz-foot .btn{flex:1;min-height:52px;font-size:16px;font-weight:800;letter-spacing:.02em;}',
        '.hg-quiz-foot .btn.primary.is-ready{background:var(--hg-volt);border-color:#141416;color:#141416;box-shadow:0 0 0 3px rgba(212,225,0,.25);animation:yqQuizReady 1.6s ease-in-out infinite;}',
        '@keyframes yqQuizReady{0%,100%{box-shadow:0 0 0 2px rgba(212,225,0,.22);transform:translateY(0);}50%{box-shadow:0 0 0 7px rgba(212,225,0,.08);transform:translateY(-1px);}}',
        '@media (prefers-reduced-motion:reduce){.hg-quiz-foot .btn.primary.is-ready{animation:none;}}'
      ].join('\n');
      var head = global.document.head || global.document.documentElement;
      if (head) head.appendChild(style);
    } catch (e) { /* ignore */ }
  }

  function nowId() { return 's' + Date.now().toString(36) + Math.floor(Math.random() * 1000); }

  function startGrammar(spec) {
    if (!spec.questions || !spec.questions.length) {
      YQ.toast('没有找到可以练习的题目');
      return false;
    }
    session = {
      id: nowId(),
      kind: 'grammar',
      title: spec.title || '练习',
      subtitle: spec.subtitle || '',
      level: spec.level || '',
      questions: spec.questions,
      index: 0,
      answers: spec.questions.map(function () { return null; }),
      startedAt: Date.now(),
      mode: spec.mode || 'practice',
      result: null
    };
    YQ.go('/quiz', !!spec.replace);
    return true;
  }

  function startDrill(spec) {
    if (!spec.questions || !spec.questions.length) {
      YQ.toast('没有可以练习的题目');
      return false;
    }
    session = {
      id: nowId(),
      kind: 'drill',
      title: spec.title || '练习',
      subtitle: spec.subtitle || '',
      level: spec.level || '',
      questions: spec.questions,
      index: 0,
      answers: spec.questions.map(function () { return null; }),
      startedAt: Date.now(),
      mode: spec.mode || 'drill',
      result: null
    };
    YQ.go('/quiz', !!spec.replace);
    return true;
  }

  // ---------------- correctness ----------------
  function sameArray(a, b) {
    if (!a || !b || a.length !== b.length) return false;
    for (var i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
    return true;
  }

  function isCorrect(q, ans) {
    if (ans === null || ans === undefined) return false;
    // 假名/单词/课程练习用的是简化结构：{ drill: true, options, answer }
    if (q.drill) {
      var target = Array.isArray(q.answer) ? q.answer : [q.answer];
      return target.indexOf(ans) >= 0;
    }
    if (q.t === 'order') return sameArray(ans, q.a);
    if (Array.isArray(q.a)) return q.a.indexOf(ans) >= 0;
    return q.a === ans;
  }

  // ---------------- rendering ----------------
  var TYPE_LABEL = { choice: '选择', order: '排序', star: '星号' };

  function sourceMeta(q) {
    if (q.st === 'jlpt') {
      var m = String(q.sn || '').match(/(\d{4})[.\-年](\d{1,2})/);
      var qm = String(q.sn || '').match(/Q(\d+)/);
      var label = '真题';
      if (m) label += '·' + m[1] + '.' + ('0' + m[2]).slice(-2);
      if (qm) label += ' Q' + qm[1];
      return { cls: 'src-jlpt', label: label };
    }
    if (q.st === 'jpnotes') return { cls: 'src-sim', label: 'jpnotes 模拟' };
    return { cls: 'src-self', label: '自编' };
  }

  var SLOT = /（\s*）|\(\s*\)|\[\s*[_＿]+\s*\]|[_＿]{2,}/g;
  var STAR_TOKEN = /\[\s*★\s*\]|★|\[\s*[_＿]+\s*\]|[_＿]{2,}|（\s*）|\(\s*\)/g;

  // JLPT 「星号」题：三个空位 + 一个 ★，统一渲染成同一基线上的下划线槽位。
  // 文本片段仍然交给 YQ.formatStemSegments，保留逐段朗读（data-act="speakSeg"）。
  function starStemHtml(raw) {
    var text = String(raw || '');
    var html = '';
    var last = 0;
    var re = new RegExp(STAR_TOKEN.source, 'g');
    var m;
    while ((m = re.exec(text)) !== null) {
      if (m.index > last) html += YQ.formatStemSegments(text.slice(last, m.index));
      html += m[0].indexOf('★') >= 0
        ? '<span class="star-mark">★</span>'
        : '<span class="star-slot" aria-label="空位"></span>';
      last = m.index + m[0].length;
    }
    if (last < text.length) html += YQ.formatStemSegments(text.slice(last));
    return html;
  }

  function stemHtml(q) {
    return q && q.t === 'star' ? starStemHtml(q.s) : YQ.formatStemSegments(q.s);
  }

  function mixedRow(text, cls, buttonClass, label, elementClass) {
    if (!text) return '';
    return '<div class="' + cls + '"><div class="' + elementClass + '">' + YQ.formatInlineQuotes(text) + '</div>' +
      YQ.speechButton(buttonClass, label, text, { mixed: true }) + '</div>';
  }

  function promptHtml(text) {
    if (!text) return '';
    return '<div class="prompt-row"><div class="prompt">' + YQ.formatInlineQuotes(text, { isJa: true }) + '</div>' +
      YQ.speechButton('mini-speak', '朗读题目指示', text, { isJa: true }) + '</div>';
  }

  function explanation(text) {
    if (!text) return '';
    return '<div class="explain"><div class="explain-head"><b>解析与注释</b>' +
      YQ.speechButton('explain-speak', '朗读解析日语', text, { mixed: true, showLabel: true }) +
      '</div><div>' + YQ.formatInlineQuotes(text) + '</div></div>';
  }

  function drillHead(q, review) {
    var sound = q.speak || q.head;
    var audio = YQ.speechButton('q-speak inline', '朗读题目', sound, {
      isKana: q.isKana, reading: q.reading, isJa: !!q.speak, mixed: !q.speak
    });
    return '<div class="drill-head' + (q.small || review ? ' small' : '') + '">' +
      (q.speak ? YQ.esc(q.head) : YQ.formatInlineQuotes(q.head)) + ((q.head !== '🎧' || review) ? audio : '') + '</div>';
  }

  function completedSentence(q) {
    if (q.t === 'order') {
      var ordered = (q.a || []).map(function (i) { return optText(q.o[i]); });
      var slots = (q.s.match(SLOT) || []).length;
      if (slots === ordered.length) return q.s.replace(SLOT, function () { return ordered.shift(); });
      if (slots === 1) return q.s.replace(SLOT, function () { return ordered.join(''); });
      return ordered.join('');
    }
    if (q.t === 'choice' && (q.s.match(SLOT) || []).length) {
      return q.s.replace(SLOT, function () { return correctText(q); });
    }
    return '';
  }

  // 选项在题库里是 [文本, 含义, 用法, 级别, 高频度] 的数组
  function optText(opt) {
    if (opt === null || opt === undefined) return '';
    return Array.isArray(opt) ? String(opt[0]) : String(opt);
  }

  function optNote(opt) {
    if (!Array.isArray(opt)) return null;
    var parts = [];
    if (opt[1]) parts.push('含义：' + opt[1]);
    if (opt[2]) parts.push('用法：' + opt[2]);
    if (opt[3]) parts.push(opt[3]);
    if (opt[4]) parts.push(opt[4] + '频');
    return parts.length ? parts.join(' · ') : null;
  }

  function optionRow(q, i, opt, checked) {
    var text = optText(opt);
    return '<div class="opt-row"><button type="button" class="opt' + (checked ? ' checked' : '') +
      '" data-act="quizSelect" data-i="' + i + '">' +
      '<span class="opt-mark">' + (checked ? '✓' : String(i + 1)) + '</span>' +
      '<span class="opt-text">' + YQ.esc(text) + '</span></button>' +
      (q.chineseOptions ? '' : YQ.speechButton('opt-speak', '朗读选项', text, { isJa: !q.drill, isKana: q.isKana })) + '</div>';
  }

  function orderChip(q, i, position) {
    var text = optText(q.o[i]);
    return '<span class="chip-wrap"><button type="button" class="chip-word' + (position ? ' picked' : '') +
      '" data-act="' + (position ? 'orderUnpick' : 'orderPick') + '" data-i="' + i + '">' +
      (position ? '<em>' + position + '</em>' : '') + YQ.esc(text) + '</button>' +
      YQ.speechButton('chip-speak', '朗读词语', text, { isJa: true }) + '</span>';
  }

  function renderOrder(q, ans) {
    var picked = Array.isArray(ans) ? ans : [];
    var pool = q.o.map(function (o, i) { return i; }).filter(function (i) { return picked.indexOf(i) < 0; });
    var build = '';
    if (picked.length) {
      build = picked.map(function (idx, pos) {
        return orderChip(q, idx, pos + 1);
      }).join('');
    } else {
      build = '<span class="order-hint">按正确顺序点选下面的词语</span>';
    }
    var poolHtml = pool.map(function (idx) {
      return orderChip(q, idx);
    }).join('');
    return '' +
      '<div class="order-build" id="order-build">' + build + '</div>' +
      '<div class="order-pool" id="order-pool">' + poolHtml + '</div>';
  }

  function questionHtml(q, ans, index, total) {
    if (q.drill) {
      return '<div class="qcard drill">' +
        drillHead(q, false) +
        mixedRow(q.hint, 'prompt-row', 'mini-speak', '朗读提示', 'drill-hint') +
        '<div class="options simple">' + q.options.map(function (opt, i) {
          return optionRow(q, i, opt, ans === i);
        }).join('') + '</div>' +
        (q.replay ? '<button class="speak-line" data-act="quizReplay">' + YQ.speakerIcon() + ' 再听一次</button>' : '') +
        '</div>';
    }
    var meta = sourceMeta(q);
    var badges =
      '<span class="badge badge-q">Q' + (index + 1) + '</span>' +
      '<span class="badge">' + (TYPE_LABEL[q.t] || '选择') + '</span>' +
      '<span class="badge badge-lvl">' + YQ.esc(q.l) + '</span>' +
      '<span class="src-tag ' + meta.cls + '">' + YQ.esc(meta.label) + '</span>';

    var body;
    if (q.t === 'order') {
      body = renderOrder(q, ans);
    } else {
      body = '<div class="options">' + q.o.map(function (opt, i) {
        return optionRow(q, i, opt, ans === i);
      }).join('') + '</div>';
    }

    return '<div class="qcard">' +
      '<div class="qmeta">' + badges + YQ.speechButton('q-speak', '朗读完整题干', q.s, { isJa: true }) + '</div>' +
      '<div class="stem' + (q.t === 'star' ? ' star' : '') + '">' + stemHtml(q) + '</div>' +
      promptHtml(q.p) +
      body +
      '</div>';
  }

  function renderQuiz() {
    ensureQuizStyles();
    if (!session) {
      return { html: '<div class="pad"><div class="card">没有正在进行的练习。<button class="btn primary wide" data-act="goto" data-to="/home">回到首页</button></div></div>' };
    }
    var q = session.questions[session.index];
    var ans = session.answers[session.index];
    var total = session.questions.length;
    var pct = Math.round(((session.index + (ans !== null ? 1 : 0)) / total) * 100);
    var last = session.index === total - 1;
    var ready = ans !== null && (q.drill || q.t === 'choice' || q.t === 'star');

    var html =
      '<div class="quiz-top">' +
        '<div class="quiz-head">' +
          '<div class="quiz-count"><b>' + (session.index + 1) + '</b> / ' + total + '</div>' +
          '<div class="quiz-title">' + YQ.esc(session.title) + '</div>' +
          '<button type="button" class="quiz-guide" data-act="openPageGuide">引导</button>' +
          '<button class="quiz-exit" data-act="quizExit">退出</button>' +
        '</div>' +
        '<div class="bar"><i style="width:' + pct + '%"></i></div>' +
      '</div>' +
      '<div class="quiz-body" id="quiz-body">' +
        questionHtml(q, ans, session.index, total) +
        (!q.drill ? YQ.speechButton('speak-line', '朗读完整题干', q.s, { isJa: true, showLabel: true }) : '') +
      '</div>' +
      '<div class="quiz-foot hg-quiz-foot">' +
        '<button class="btn ghost" data-act="quizPrev"' + (session.index === 0 ? ' disabled' : '') + '>上一题</button>' +
        (last
          ? '<button class="btn primary' + (ready ? ' is-ready' : '') + '" data-act="quizSubmit">提交交卷 ✓</button>'
          : '<button class="btn primary' + (ready ? ' is-ready' : '') + '" data-act="quizNext">下一题 →</button>') +
      '</div>';

    return {
      html: html,
      immersive: true,
      after: function () {
        if (!q.autoSpeak || !q.speak) return;
        var body = document.getElementById('quiz-body');
        setTimeout(function () {
          if (body && body.isConnected && !body.querySelector('.speaking')) {
            YQ.speak(q.speak, { isKana: q.isKana, reading: q.reading, isJa: !!q.speak, el: body.querySelector('.q-speak, .speak-line') });
          }
        }, 260);
      }
    };
  }

  // ---------------- interactions ----------------
  function repaint() {
    // 只更新选项选中状态，避免整页重绘导致的滚动跳动
    var q = session.questions[session.index];
    var ans = session.answers[session.index];
    var body = document.getElementById('quiz-body');
    if (!body) return;
    if (q.t === 'order') {
      var card = body.querySelector('.qcard');
      var old = card.querySelector('.order-build');
      var oldPool = card.querySelector('.order-pool');
      var tmp = document.createElement('div');
      tmp.innerHTML = renderOrder(q, ans);
      card.replaceChild(tmp.querySelector('.order-build'), old);
      card.replaceChild(tmp.querySelector('.order-pool'), oldPool);
    } else {
      var opts = body.querySelectorAll('.opt');
      for (var i = 0; i < opts.length; i++) {
        var on = ans === i;
        opts[i].classList.toggle('checked', on);
        var mark = opts[i].querySelector('.opt-mark');
        if (mark) mark.textContent = on ? '✓' : String(i + 1);
      }
    }
    var bar = document.querySelector('.quiz-top .bar i');
    if (bar) {
      var pct = Math.round(((session.index + (ans !== null ? 1 : 0)) / session.questions.length) * 100);
      bar.style.width = pct + '%';
    }
    var nextBtn = document.querySelector('.quiz-foot .btn.primary');
    if (nextBtn) {
      nextBtn.classList.toggle('is-ready', ans !== null && !!(q.drill || q.t === 'choice' || q.t === 'star'));
    }
  }

  YQ.action('quizSelect', function (el) {
    if (!session) return;
    var i = parseInt(el.getAttribute('data-i'), 10);
    session.answers[session.index] = i;
    YQ.haptic(8);
    repaint();
  });

  YQ.action('quizReplay', function (el) {
    if (!session) return;
    var q = session.questions[session.index];
    if (q && q.speak) YQ.speak(q.speak, { el: el, isKana: q.isKana, reading: q.reading, isJa: !!q.speak });
  });

  YQ.action('orderPick', function (el) {
    if (!session) return;
    var i = parseInt(el.getAttribute('data-i'), 10);
    var q = session.questions[session.index];
    var ans = session.answers[session.index];
    if (!Array.isArray(ans)) ans = [];
    ans = ans.concat([i]);
    session.answers[session.index] = ans;
    YQ.haptic(8);
    repaint();
    var q2 = session.questions[session.index];
    if (ans.length === q2.o.length) checkAfterFullOrder();
  });

  function checkAfterFullOrder() {
    // 全部词都排好了：不自动提交，只提示
    YQ.toast('排好了，点「' + (session.index === session.questions.length - 1 ? '提交' : '下一题') + '」', 1200);
  }

  YQ.action('orderUnpick', function (el) {
    if (!session) return;
    var i = parseInt(el.getAttribute('data-i'), 10);
    var ans = session.answers[session.index] || [];
    session.answers[session.index] = ans.filter(function (x) { return x !== i; });
    YQ.haptic(8);
    repaint();
  });

  YQ.action('quizPrev', function () {
    if (!session || session.index === 0) return;
    session.index -= 1;
    YQ.render();
  });

  YQ.action('quizNext', function () {
    if (!session) return;
    if (session.answers[session.index] === null) {
      YQ.toast('先选一个答案吧');
      return;
    }
    if (session.answers[session.index] instanceof Array &&
        session.answers[session.index].length !== session.questions[session.index].o.length) {
      YQ.toast('还没排完，把所有词语都用上');
      return;
    }
    if (session.index >= session.questions.length - 1) return;
    session.index += 1;
    YQ.render();
  });

  YQ.action('quizExit', function () {
    YQ.confirm('退出练习？', '本次作答不会记录。', '退出').then(function (ok) {
      if (!ok) return;
      session = null;
      YQ.back('/home');
    });
  });

  YQ.action('quizSubmit', function () {
    if (!session) return;
    var unanswered = session.answers.filter(function (a) { return a === null; }).length;
    var doSubmit = function () { finish(); };
    if (unanswered > 0) {
      YQ.confirm('还有 ' + unanswered + ' 题没答', '未作答的题目会算错，确定提交吗？', '提交').then(function (ok) {
        if (ok) doSubmit();
      });
    } else {
      doSubmit();
    }
  });

  function finish() {
    var total = session.questions.length;
    var correct = 0;
    var clearedCount = 0;
    var details = [];
    var state = YQ.state;

    session.questions.forEach(function (q, i) {
      var ans = session.answers[i];
      var ok = isCorrect(q, ans);
      if (ok) correct++;
      details.push({ q: q, ans: ans, ok: ok });
      if (session.kind === 'grammar') {
        if (!ok) {
          var rec = null;
          for (var k = 0; k < state.wrong.length; k++) if (state.wrong[k].id === q.i) { rec = state.wrong[k]; break; }
          if (rec) { rec.n = (rec.n || 1) + 1; rec.at = Date.now(); }
          else state.wrong.unshift({ id: q.i, g: q.g, l: q.l, at: Date.now(), n: 1 });
        } else {
          for (var j = state.wrong.length - 1; j >= 0; j--) {
            if (state.wrong[j].id === q.i) {
              state.wrong[j].n = (state.wrong[j].n || 1) - 1;
              clearedCount++;
              if (state.wrong[j].n <= 0) state.wrong.splice(j, 1);
            }
          }
        }
      }
    });

    session.result = {
      id: session.id,
      at: Date.now(),
      title: session.title,
      subtitle: session.subtitle,
      kind: session.kind,
      level: session.level,
      total: total,
      correct: correct,
      details: details
    };

    if (session.kind === 'grammar') {
      var entry = {
        id: session.id,
        at: session.result.at,
        title: session.title,
        subtitle: session.subtitle,
        level: session.level,
        total: total,
        correct: correct,
        qids: session.questions.map(function (q) { return q.i; }),
        answers: session.answers.slice()
      };
      state.history.unshift(entry);
      if (state.history.length > 60) state.history.length = 60;
      state.lastSession = entry;
    }

    YQ.recordStudy(total, correct);
    YQ.save(true);
    if (global.YQ && global.YQ.Progress && global.YQ.Progress.pulseGain) {
      global.YQ.Progress.pulseGain('grammar', { correct: correct, total: total, cleared: clearedCount });
    }
    resultFilter = 'all';
    YQ.go('/result', true);
  }

  // ---------------- result ----------------
  function answerText(q, ans) {
    if (ans === null || ans === undefined) return '未作答';
    if (q.t === 'order') {
      if (!Array.isArray(ans) || !ans.length) return '未作答';
      return ans.map(function (i) { return optText(q.o[i]); }).join('　');
    }
    if (q.drill) return q.options[ans];
    return optText(q.o[ans]);
  }

  function correctText(q) {
    if (q.drill) {
      var target = Array.isArray(q.answer) ? q.answer[0] : q.answer;
      return q.options[target];
    }
    if (q.t === 'order') {
      return (q.a || []).map(function (i) { return optText(q.o[i]); }).join('　');
    }
    return optText(q.o[Array.isArray(q.a) ? q.a[0] : q.a]);
  }

  function reviewOptions(q, ans) {
    var options = q.drill ? q.options : q.o;
    var order = q.t === 'order';
    var indices = order ? (q.a || []) : options.map(function (opt, i) { return i; });
    var correct = q.drill ? q.answer : q.a;
    return '<div class="review-opts">' + indices.map(function (i, pos) {
      var opt = options[i];
      var text = optText(opt);
      var isAns = Array.isArray(correct) ? correct.indexOf(i) >= 0 : correct === i;
      var isPick = order ? Array.isArray(ans) && ans[pos] === i : ans === i;
      var cls = isAns ? 'right' : (isPick ? 'wrong' : '');
      var tag = order ? '' : (isAns ? (isPick ? '你的选择 · 正确' : '正确答案') : (isPick ? '你的选择' : ''));
      var optionJa = !q.drill || !!q.isKana;
      var speech = !q.chineseOptions && YQ.canSpeak(text, { isJa: optionJa }) ? ' data-act="speak" role="button" tabindex="0" data-text="' +
        YQ.esc(text) + '"' + (optionJa ? ' data-ja="1"' : '') + (q.isKana ? ' data-kana="1"' : '') : '';
      return '<div class="review-opt ' + cls + '"' + speech + '>' +
        '<span class="ro-mark">' + (order ? pos + 1 : (isAns ? '✓' : (isPick ? '✕' : ''))) + '</span>' +
        '<div class="ro-body"><span class="ro-text">' + YQ.esc(text) + '</span>' +
        mixedRow(optNote(opt), 'ro-note-row', 'mini-speak', '朗读选项注释', 'ro-note') + '</div>' +
        (tag ? '<span class="ro-tag">' + tag + '</span>' : '') + '</div>';
    }).join('') + '</div>';
  }

  function reviewLine(label, text, cls, opts) {
    return '<div class="review-line">' + label + '<b class="' + cls + '">' + YQ.esc(text) + '</b>' +
      YQ.speechButton('mini-speak', '朗读' + label.slice(0, -1), text, opts) + '</div>';
  }

  function reviewCard(item, index) {
    var q = item.q, ans = item.ans, ok = item.ok;
    var badge = '<span class="badge badge-q">Q' + (index + 1) + '</span>';
    var tag = '<span class="' + (ok ? 'tag-ok' : 'tag-bad') + '">' + (ok ? '正确' : '错误') + '</span>';
    var start = '<div class="review-card ' + (ok ? 'ok' : 'bad') + '" id="review-q-' + index + '">';
    if (q.drill) {
      return start + '<div class="review-head">' + badge + tag + '</div>' +
        drillHead(q, true) + mixedRow(q.hint, 'prompt-row', 'mini-speak', '朗读提示', 'drill-hint') +
        reviewLine('你选：', answerText(q, ans), '', { isKana: q.isKana }) +
        (!ok ? reviewLine('正确：', correctText(q), 'good', { isKana: q.isKana }) : '') +
        reviewOptions(q, ans) + explanation(q.explain) + '</div>';
    }

    var sentence = completedSentence(q);
    return start + '<div class="qmeta">' + badge +
      '<span class="badge">' + (TYPE_LABEL[q.t] || '选择') + '</span>' +
      '<span class="badge badge-lvl">' + YQ.esc(q.l) + '</span>' + tag +
      YQ.speechButton('q-speak', '朗读完整题干', q.s, { isJa: true }) + '</div>' +
      '<div class="stem">' + stemHtml(q) + '</div>' + promptHtml(q.p) +
      (ok ? '' : reviewLine('你的答案：', answerText(q, ans), 'bad', { isJa: ans != null })) +
      (ok ? '' : reviewLine('正确答案：', correctText(q), 'good', { isJa: true })) +
      (sentence ? '<div class="complete-sent"><div><b>完整句子</b><div>' +
        YQ.formatStemSegments(sentence) + '</div></div>' +
        YQ.speechButton('mini-speak', '朗读完整句子', sentence, { isJa: true }) + '</div>' : '') +
      reviewOptions(q, ans) + explanation(q.e) + '</div>';
  }

  function renderResult() {
    var res = session && session.result;
    if (!res) {
      return { html: '<div class="pad"><div class="card">没有可以显示的结果。<button class="btn primary wide" data-act="goto" data-to="/home">回到首页</button></div></div>' };
    }
    var rate = Math.round((res.correct / res.total) * 100);
    var wrongN = res.total - res.correct;
    var handoffCorrect = typeof res.correct === 'number' ? res.correct : (res.details || []).filter(function (d) { return d.ok; }).length;
    var handoffTotal = typeof res.total === 'number' && res.total ? res.total : (res.details || []).length;
    var handoffWrong = Math.max(0, handoffTotal - handoffCorrect);
    var backTxt = YQ.prevLabel ? YQ.prevLabel('首页') : '首页';
    if (resultFilter !== 'all' && resultFilter !== 'wrong' && resultFilter !== 'ok') resultFilter = 'all';

    function filterBtn(value, label, count) {
      var on = resultFilter === value;
      return '<button type="button" class="seg-btn' + (on ? ' on' : '') + '" data-act="resultFilter" data-v="' +
        value + '" aria-pressed="' + (on ? 'true' : 'false') + '">' + label + ' (' + count + ')</button>';
    }

    var tiles = res.details.map(function (d, i) {
      return '<button type="button" class="as-tile ' + (d.ok ? 'ok' : 'bad') +
        '" data-act="resultJump" data-i="' + i + '" aria-label="第 ' + (i + 1) + ' 题，' +
        (d.ok ? '正确' : '错误') + '">' + (i + 1) + '</button>';
    }).join('');

    var cards = '';
    res.details.forEach(function (d, i) {
      if (resultFilter === 'ok' && !d.ok) return;
      if (resultFilter === 'wrong' && d.ok) return;
      cards += reviewCard(d, i);
    });
    if (!cards) {
      cards = '<div class="review-empty">' +
        (resultFilter === 'wrong' ? '这次没有错题，全部正确。' :
          resultFilter === 'ok' ? '这次还没有答对的题。' : '没有符合筛选的题目。') +
        '</div>';
    }

    var html =
      '<div class="result-top">' +
        '<button class="back-btn" data-act="resultHome">← 返回' + YQ.esc(backTxt) + '</button>' +
        '<div class="result-summary">' +
          '<div class="rs-main">' +
            '<div class="rs-title">' + (wrongN === 0 ? '全部正确，太棒了！' : '完成，错题已收录') + '</div>' +
            '<div class="rs-sub">正确率 ' + rate + '%' + (wrongN ? ' · ' + wrongN + ' 道错题已加入错题本' : '') + '</div>' +
          '</div>' +
          '<div class="rs-score"><b>' + res.correct + '</b><span>/ ' + res.total + '</span></div>' +
        '</div>' +
        '<div class="seg small result-filter" role="group" aria-label="筛选答题结果">' +
          filterBtn('all', '全部', res.total) +
          filterBtn('wrong', '错题', wrongN) +
          filterBtn('ok', '正确', res.correct) +
        '</div>' +
        '<div class="answer-sheet" aria-label="答题卡">' +
          '<div class="as-head"><b>答题卡</b><span>点击题号直达</span></div>' +
          '<div class="as-grid">' + tiles + '</div>' +
        '</div>' +
      '</div>' +
      '<div class="review-list">' + cards + '</div>' +
      (YQ.Progress && YQ.Progress.renderHandoffCard
        ? YQ.Progress.renderHandoffCard('grammar', { correct: handoffCorrect, wrong: handoffWrong })
        : '') +
      '<div class="result-foot">' +
        '<div class="rf-score">得分 <b>' + res.correct + '</b> / ' + res.total + ' · 正确率 ' + rate + '%</div>' +
        '<div class="rf-actions">' +
          '<button class="btn ghost" data-act="resultRetry">再看一遍</button>' +
          '<button class="btn ghost" data-act="goto" data-to="/me/wrong">错题本</button>' +
          '<button class="btn primary" data-act="resultHome">返回' + YQ.esc(backTxt) + '</button>' +
        '</div>' +
      '</div>';

    return { html: html, immersive: true };
  }

  YQ.action('resultFilter', function (el) {
    var v = el.getAttribute('data-v');
    if (v !== 'all' && v !== 'wrong' && v !== 'ok') return;
    if (v === resultFilter) return;
    resultFilter = v;
    YQ.haptic(6);
    YQ.render();
  });

  YQ.action('resultJump', function (el) {
    if (!session || !session.result) return;
    var index = parseInt(el.getAttribute('data-i'), 10);
    var item = session.result.details[index];
    if (!item) return;
    var hidden = (resultFilter === 'ok' && !item.ok) || (resultFilter === 'wrong' && item.ok);
    if (hidden) {
      resultFilter = 'all';
      YQ.render();
    }
    YQ.haptic(6);
    setTimeout(function () {
      var target = document.getElementById('review-q-' + index);
      if (!target) return;
      try {
        target.scrollIntoView({ behavior: 'smooth', block: 'start' });
      } catch (e) {
        target.scrollIntoView();
      }
      target.classList.add('jump-hit');
      setTimeout(function () { target.classList.remove('jump-hit'); }, 1200);
    }, hidden ? 90 : 30);
  });

  YQ.action('resultHome', function () {
    session = null;
    YQ.back('/home');
  });

  YQ.action('resultRetry', function () {
    if (!session || !session.result) return;
    if (!session.questions || !session.questions.length) {
      YQ.toast('这次记录没有可重做的题目');
      return;
    }
    var qs = session.questions;
    var kind = session.kind;
    var title = session.title, subtitle = session.subtitle, level = session.level, mode = session.mode;
    if (kind === 'grammar') startGrammar({ title: title, subtitle: subtitle, questions: qs, level: level, mode: mode, replace: true });
    else startDrill({ title: title, subtitle: subtitle, questions: qs, level: level, mode: mode, replace: true });
  });

  YQ.route('/quiz', renderQuiz);
  YQ.route('/result', renderResult);

  /** 用历史记录打开只读结果页 */
  function showHistory(res) {
    session = {
      id: res.id,
      kind: 'grammar',
      title: res.title,
      subtitle: res.subtitle,
      level: res.level,
      questions: res.details.map(function (d) { return d.q; }),
      answers: res.details.map(function (d) { return d.ans; }),
      index: 0,
      startedAt: res.at,
      mode: 'history',
      result: res
    };
    resultFilter = 'all';
    YQ.go('/result');
  }

  global.YQ_QUIZ = {
    startGrammar: startGrammar,
    startDrill: startDrill,
    session: function () { return session; },
    clear: function () { session = null; },
    isCorrect: isCorrect,
    renderQuiz: renderQuiz,
    renderResult: renderResult,
    reviewCard: reviewCard,
    showHistory: showHistory
  };
})(window);
