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
        '.quiz-guide{border:1px solid var(--line);background:var(--card);color:var(--ink2);font-size:calc(12.5px * var(--fz, 1));font-weight:700;flex:none;padding:7px 10px;min-height:34px;}',
        '.quiz-guide:active{border-color:var(--pink);color:var(--pink-d);}',
        '.quiz-exit{font-size:calc(13px * var(--fz, 1));font-weight:700;min-height:34px;padding:7px 10px;}',
        '.quiz-title{font-size:calc(13.5px * var(--fz, 1));}',
        '.quiz-foot.hg-quiz-foot{padding:14px 15px 20px !important;padding-bottom:calc(20px + env(safe-area-inset-bottom)) !important;gap:12px;}',
        '.quiz-foot.hg-quiz-foot .btn{flex:1;min-height:52px;font-size:calc(16px * var(--fz, 1));font-weight:800;letter-spacing:.02em;}',
        '.quiz-foot.hg-quiz-foot .btn.primary.is-ready{background:var(--hg-volt)!important;color:#141416!important;border-color:rgba(0,0,0,0.16)!important;box-shadow:none;transition:background .18s ease,color .18s ease,border-color .18s ease;}',
        '@media (prefers-reduced-motion:reduce){.q-deep-chev{transition:none;}}',
        '.q-segbar{display:flex;align-items:stretch;gap:3px;height:7px;margin-top:10px;}',
        '.q-seg{flex:1 1 0;min-width:3px;height:7px;background:var(--track);border:1px solid transparent;box-sizing:border-box;transition:background .18s ease,border-color .18s ease;}',
        '.q-seg.is-done{background:var(--line-strong);}',
        '.q-seg.is-ok{background:var(--ok,var(--green));}',
        '.q-seg.is-bad{background:var(--bad,var(--red));}',
        '.q-seg.is-retry{background:var(--signal-tint,#F4F6DC);border:1px dashed var(--gold,#8A7600);}',
        '.q-seg.is-retry.is-ok{background:var(--ok,var(--green));border-color:var(--gold,#8A7600);}',
        '.q-seg.is-retry.is-bad{background:var(--bad,var(--red));border-color:var(--gold,#8A7600);}',
        '.q-seg.is-cur{background:var(--hg-volt);border:1px solid var(--ink);box-shadow:0 0 0 2px var(--hg-volt-bg, rgba(212, 225, 0, 0.16));}',
        '.q-seg.is-cur.is-ok{background:var(--ok,var(--green));}',
        '.q-seg.is-cur.is-bad{background:var(--bad,var(--red));}',
        '.q-seg.is-cur.is-retry{border-style:solid;}',
        '.q-requeue-badge{flex:none;padding:2px 6px;border:1px dashed var(--gold,#8A7600);background:var(--signal-tint,#F4F6DC);color:var(--gold,#8A7600);font-family:var(--font-display);font-size:calc(10px * var(--fz, 1));font-weight:800;letter-spacing:.08em;line-height:1.5;}',
        '.opt.is-correct{border-color:var(--green-border);background:var(--green-bg);box-shadow:inset 3px 0 0 0 var(--ok,var(--green));}',
        '.opt.is-correct .opt-text{color:var(--green);font-weight:700;}',
        '.opt.is-correct .opt-mark{background:var(--ok,var(--green));border-color:var(--ok,var(--green));color:var(--card);}',
        '.opt.is-wrong{border-color:var(--red-border);background:var(--red-bg);box-shadow:inset 3px 0 0 0 var(--bad,var(--red));}',
        '.opt.is-wrong .opt-text{color:var(--red);font-weight:700;}',
        '.opt.is-wrong .opt-mark{background:var(--bad,var(--red));border-color:var(--bad,var(--red));color:var(--card);}',
        /* One-screen grammar micro-session (390x844 audit): sticky top bar,
           stem card flexes so the 4 options land in the thumb arc above the
           fixed .hg-quiz-foot, and the feedback block stays compact so
           下一题 → is always one thumb-reach away. */
        '.quiz-top{position:sticky;top:0;z-index:30;}',
        '.quiz-body{display:flex;flex-direction:column;min-height:calc(100vh - 158px);min-height:calc(100dvh - 158px);padding-top:10px;padding-bottom:calc(104px + env(safe-area-inset-bottom));}',
        '.quiz-body .qcard{display:flex;flex-direction:column;flex:1 1 auto;padding:14px;}',
        '.quiz-body .qmeta{margin-bottom:10px;}',
        '.quiz-body .stem{line-height:1.75;}',
        '.quiz-body .options{margin-top:auto;padding-top:14px;}',
        '.quiz-body .order-pool{margin-top:auto;padding-top:14px;}',
        '.quiz-body .q-speak-row{flex:none;margin-top:8px;}',
        '.q-micro-fb{margin-top:10px;border:1px solid var(--line);background:var(--surface-2);padding:10px 12px;box-shadow:none;}',
        '.q-micro-fb.ok{border-color:rgba(46, 125, 91, 0.28);border-left:3px solid var(--ok,var(--green));background:rgba(46, 125, 91, 0.08);}',
        '.q-micro-fb.bad{border-color:rgba(198, 70, 70, 0.28);border-left:3px solid var(--bad,var(--red));background:rgba(198, 70, 70, 0.08);}',
        '.q-micro-head{display:flex;align-items:flex-start;gap:8px;flex-wrap:wrap;}',
        '.q-micro-status{flex:1 1 150px;min-width:0;font-size:calc(13px * var(--fz, 1));font-weight:800;line-height:1.55;letter-spacing:.02em;}',
        '.q-micro-status.ok{color:var(--ok,var(--green));}',
        '.q-micro-status.bad{color:var(--bad,var(--red));}',
        '.q-micro-listen{flex:none;display:inline-flex;align-items:center;gap:5px;min-height:32px;padding:7px 9px;border:1px solid var(--line-strong);background:var(--card);color:var(--ink);font-size:calc(11.5px * var(--fz, 1));font-weight:700;letter-spacing:.02em;}',
        '.q-micro-listen:active{background:var(--hg-volt);border-color:#141416;color:#141416;}',
        '.q-micro-one{margin-top:6px;padding:6px 8px;border-left:2px solid var(--hg-volt);background:var(--card);color:var(--ink2);font-size:calc(12px * var(--fz, 1));line-height:1.6;}',
        '.q-micro-one b{margin-right:6px;color:var(--ink);font-family:var(--font-display);font-size:calc(10.5px * var(--fz, 1));letter-spacing:.1em;}',
        '.q-audio-pills{display:inline-flex;align-items:center;gap:5px;flex:none;}',
        '.qmeta .q-audio-pills{margin-left:auto;}',
        '.drill-head .q-audio-pills{margin-left:6px;vertical-align:middle;}',
        '.q-audio-pill{flex:none;display:inline-flex;align-items:center;justify-content:center;min-height:30px;padding:5px 8px;border:1px solid var(--line-strong);background:var(--card);color:var(--ink2);font-family:var(--font-mono,monospace);font-size:calc(10.5px * var(--fz, 1));font-weight:700;line-height:1;letter-spacing:.02em;white-space:nowrap;}',
        '.q-audio-pill:active{background:var(--hg-volt);border-color:#141416;color:#141416;}',
        '.q-audio-pill.on{border-color:var(--hg-volt);background:var(--hg-volt-bg, rgba(212, 225, 0, 0.16));color:var(--ink);}',
        '.q-micro-audio{display:flex;justify-content:flex-end;margin-top:6px;}',
        '.q-speak-row{display:flex;align-items:stretch;gap:6px;margin-top:10px;flex-wrap:wrap;}',
        '.q-speak-row .speak-line{flex:1;min-width:0;margin-top:0;}',
        '.q-speak-row .q-audio-pills{align-self:center;}',
        '.q-deep-exp{margin-top:9px;border-top:1px solid var(--line);}',
        '.q-deep-exp>summary{list-style:none;display:flex;align-items:center;justify-content:space-between;gap:8px;padding:7px 2px 2px;cursor:pointer;font-size:calc(12px * var(--fz, 1));font-weight:700;color:var(--ink2);}',
        '.q-deep-exp>summary::-webkit-details-marker{display:none;}',
        '.q-deep-chev{display:inline-block;color:var(--ink3);transition:transform .18s ease;}',
        '.q-deep-exp[open] .q-deep-chev{transform:rotate(180deg);}',
        '.q-deep-body{padding:8px 2px 2px;color:var(--ink-explain,var(--ink2));font-size:calc(12.5px * var(--fz, 1));line-height:1.75;white-space:pre-wrap;}',
        '.q-grammar-btn{display:block;width:100%;margin-top:9px;padding:10px;border:1px solid var(--line-strong);background:var(--card);color:var(--ink);font-size:calc(12px * var(--fz, 1));font-weight:700;letter-spacing:.03em;text-align:center;}',
        '.q-grammar-btn:active{border-color:var(--hg-volt);background:var(--signal-tint,#F4F6DC);}',
        '.q-requeue-cleared{margin-top:10px;padding:10px 12px;border:1px solid var(--green-border);border-left:3px solid var(--ok,var(--green));background:var(--green-bg);color:var(--green);font-size:calc(12.5px * var(--fz, 1));font-weight:800;letter-spacing:.02em;}',
        '.q-requeue-cleared span{display:block;margin-top:3px;color:var(--ink2);font-size:calc(11px * var(--fz, 1));font-weight:600;letter-spacing:0;}',
        '.q-requeue-note{margin-top:10px;padding:10px 12px;border:1px solid var(--line);border-left:3px solid var(--gold,#8A7600);background:var(--surface-2);color:var(--ink2);font-size:calc(12px * var(--fz, 1));line-height:1.6;}',
        '.result-again5{width:100%;min-height:52px;margin-bottom:8px;background:var(--hg-volt);border:1px solid #141416;color:#141416;font-size:calc(14.5px * var(--fz, 1));font-weight:800;letter-spacing:.03em;box-shadow:none;}',
        '.result-again5:active{background:#141416;border-color:#141416;color:var(--hg-volt);}',
        '.result-again-space{height:72px;}',
        '.result-foot.with-again5{padding-top:9px;}',
        '.q-gs{padding:2px 0 8px;}',
        '.q-gs-kicker{font-family:var(--font-display);font-size:calc(10px * var(--fz, 1));letter-spacing:.14em;color:var(--ink3);}',
        '.q-gs-pattern{margin-top:5px;padding-left:9px;border-left:3px solid var(--hg-volt);font-family:var(--font-jp);font-size:calc(22px * var(--fz, 1));font-weight:700;line-height:1.5;}',
        '.q-gs-reading{margin-top:2px;padding-left:12px;color:var(--ink3);font-size:calc(11.5px * var(--fz, 1));}',
        '.q-gs-meaning{margin-top:9px;color:var(--ink);font-size:calc(14px * var(--fz, 1));font-weight:700;line-height:1.6;}',
        '.q-gs-label{margin:12px 0 4px;color:var(--ink3);font-family:var(--font-display);font-size:calc(10px * var(--fz, 1));letter-spacing:.12em;}',
        '.q-gs-text{color:var(--ink2);font-size:calc(12.5px * var(--fz, 1));line-height:1.75;white-space:pre-wrap;}',
        '.q-gs-ex{display:flex;align-items:flex-start;gap:8px;margin-top:10px;padding:9px;border:1px solid var(--line);background:var(--surface-2);font-family:var(--font-jp);font-size:calc(14px * var(--fz, 1));line-height:1.7;}',
        '.q-gs-ex>span:first-child{flex:1;}',
        '.q-gs-close{width:100%;margin-top:12px;}'
      ].join('\n');
      var head = global.document.head || global.document.documentElement;
      if (head) head.appendChild(style);
    } catch (e) { /* ignore */ }
  }

  function nowId() { return 's' + Date.now().toString(36) + Math.floor(Math.random() * 1000); }

  function startGrammar(spec) {
    spec = spec || {};
    if (!spec.questions || !spec.questions.length) {
      YQ.toast('没有找到可以练习的题目');
      return false;
    }
    var questions = spec.questions.slice();
    var originUnitId = spec.unitId || (spec.originSpec && spec.originSpec.unitId) || '';
    session = {
      id: nowId(),
      kind: 'grammar',
      title: spec.title || '练习',
      subtitle: spec.subtitle || '',
      level: spec.level || '',
      questions: questions,
      index: 0,
      answers: questions.map(function () { return null; }),
      locked: questions.map(function () { return false; }),
      requeued: {},
      requeueCount: 0,
      startedAt: Date.now(),
      mode: spec.mode || 'micro',
      combo: 0,
      originSpec: null,
      result: null
    };
    session.originSpec = {
      level: session.level,
      title: session.title,
      subtitle: session.subtitle,
      mode: session.mode,
      unitId: originUnitId
    };
    YQ.go('/quiz', !!spec.replace);
    return true;
  }

  function startDrill(spec) {
    spec = spec || {};
    if (!spec.questions || !spec.questions.length) {
      YQ.toast('没有可以练习的题目');
      return false;
    }
    var questions = spec.questions.slice();
    session = {
      id: nowId(),
      kind: 'drill',
      title: spec.title || '练习',
      subtitle: spec.subtitle || '',
      level: spec.level || '',
      questions: questions,
      index: 0,
      answers: questions.map(function () { return null; }),
      locked: questions.map(function () { return false; }),
      requeued: {},
      requeueCount: 0,
      startedAt: Date.now(),
      mode: spec.mode || 'drill',
      combo: 0,
      originSpec: null,
      result: null
    };
    session.originSpec = {
      level: session.level,
      title: session.title,
      subtitle: session.subtitle,
      mode: session.mode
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

  function isMicroMode() {
    return !!session && session.mode !== 'exam';
  }

  function isCurrentLocked() {
    return !!(session && session.locked && session.locked[session.index]);
  }

  function questionKey(q, index) {
    if (q) {
      if (q.i !== null && q.i !== undefined) return String(q.i);
      if (q.id !== null && q.id !== undefined) return String(q.id);
    }
    return 'idx-' + index;
  }

  function cloneQuestion(q) {
    var copy = {};
    for (var key in q) {
      if (Object.prototype.hasOwnProperty.call(q, key)) copy[key] = q[key];
    }
    copy._requeue = true;
    return copy;
  }

  function optionIsCorrect(q, i) {
    if (!q) return false;
    if (q.drill) {
      var target = Array.isArray(q.answer) ? q.answer : [q.answer];
      return target.indexOf(i) >= 0;
    }
    if (q.t === 'order') return false;
    if (Array.isArray(q.a)) return q.a.indexOf(i) >= 0;
    return q.a === i;
  }

  function grammarFor(q) {
    if (!q || !q.g) return null;
    var list = D && (D.GRAMMARS && D.GRAMMARS.length ? D.GRAMMARS : D.grammars);
    if (list && list.length) {
      for (var i = 0; i < list.length; i++) {
        if (list[i] && String(list[i].i) === String(q.g)) return list[i];
      }
    }
    if (D && typeof D.grammarById === 'function') {
      try { return D.grammarById(q.g); } catch (e) { /* ignore */ }
    }
    return null;
  }

  function clipText(text, max) {
    var s = String(text == null ? '' : text).replace(/\s+/g, ' ').replace(/^\s+|\s+$/g, '');
    if (!s) return '';
    if (s.length > max) s = s.slice(0, max - 1).replace(/[，、,；;\s]+$/g, '') + '…';
    return s;
  }

  function firstSentence(text) {
    var raw = String(text || '').replace(/\r/g, '');
    if (!raw) return '';
    var lines = raw.split('\n');
    var pick = '';
    for (var i = 0; i < lines.length; i++) {
      var line = lines[i].replace(/^\s+|\s+$/g, '');
      if (!line) continue;
      if (!pick) pick = line;
      if (/^(规则|用法)[：:]/.test(line)) { pick = line; break; }
    }
    var m = pick.match(/^[\s\S]*?[。！？!?]/);
    if (m) pick = m[0];
    return pick.replace(/^(线索|规则|句意|解析)[：:]\s*/, '');
  }

  function microTakeaway(q) {
    var g = grammarFor(q);
    if (g && (g.p || g.m)) {
      return clipText((g.p || '') + (g.m ? '｜' + g.m : ''), 70);
    }
    return clipText(firstSentence(q.e || q.explain || q.note || q.n || q.hint || ''), 70);
  }

  function microExplain(q) {
    return String(q.e || q.explain || '').replace(/\s+$/g, '');
  }

  // 语法题的完整日语句：把题干空位替换成正确选项；排序/星号题直接朗读原句。
  function microSentence(q) {
    if (!q) return '';
    if (q.drill) return q.speak || q.s || q.head || '';
    if (q.t === 'star') return q.s || '';
    if (!q.s) return '';
    if (q.t === 'order') return completedSentence(q) || q.s || '';
    return completedSentence(q) || q.s || '';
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
      (q.speak ? YQ.esc(q.head) : YQ.formatInlineQuotes(q.head)) + ((q.head !== '🎧' || review) ? audio : '') +
      (review ? '' : audioPillsHtml()) + '</div>';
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

  function optionRow(q, i, opt, checked, locked) {
    var text = optText(opt);
    var correct = !!(locked && optionIsCorrect(q, i));
    var wrong = !!(locked && checked && !correct);
    var cls = 'opt';
    if (locked) {
      if (correct) cls += ' is-correct';
      else if (wrong) cls += ' is-wrong';
    } else if (checked) {
      cls += ' checked';
    }
    var mark = locked ? (correct ? '✓' : (wrong ? '✕' : String(i + 1))) : (checked ? '✓' : String(i + 1));
    return '<div class="opt-row"><button type="button" class="' + cls +
      '" data-act="quizSelect" data-i="' + i + '" aria-pressed="' + (checked ? 'true' : 'false') + '">' +
      '<span class="opt-mark">' + mark + '</span>' +
      '<span class="opt-text">' + YQ.esc(text) + '</span></button>' +
      (q.chineseOptions ? '' : YQ.speechButton('opt-speak', '朗读选项', text, { isJa: !q.drill, isKana: q.isKana })) + '</div>';
  }

  // Compact inline speed / phrase-chunk pills. The shared runtime owns the
  // data-act handlers, so these stay in sync wherever they are painted.
  function audioPillsHtml() {
    var rate = (YQ && typeof YQ.rateLabel === 'function') ? YQ.rateLabel() : '1.0×';
    var chunkOn = !!(YQ && typeof YQ.isChunkSpeak === 'function' && YQ.isChunkSpeak());
    return '<span class="q-audio-pills">' +
      '<button type="button" class="q-audio-pill" data-act="cycleRate" aria-label="切换朗读速度，当前 ' +
        YQ.esc(rate) + '">' + YQ.esc(rate) + '</button>' +
      '<button type="button" class="q-audio-pill' + (chunkOn ? ' on' : '') +
        '" data-act="toggleChunkSpeak" aria-pressed="' + (chunkOn ? 'true' : 'false') +
        '" aria-label="切换断句朗读，当前' + (chunkOn ? '开' : '关') + '">断句·' + (chunkOn ? '开' : '关') + '</button>' +
      '</span>';
  }

  function microFeedbackHtml(q, ans) {
    if (!session || session.mode === 'exam' || !isCurrentLocked()) return '';
    if (ans === null || ans === undefined) return '';
    var ok = isCorrect(q, ans);
    var correct = correctText(q);
    var fullSentence = microSentence(q);
    var oneLine = microTakeaway(q);
    var deep = microExplain(q);
    var hasGrammar = !!(q && q.g);
    var listen = '';
    if (fullSentence && YQ.canSpeak && YQ.canSpeak(fullSentence, { isJa: true })) {
      listen = '<button type="button" class="q-micro-listen" data-act="microSpeak" data-text="' +
        YQ.esc(fullSentence) + '">' + YQ.speakerIcon() + ' 再听整句</button>';
    }
    var status = ok
      ? '<b class="q-micro-status ok">✓ 回答正确</b>'
      : '<b class="q-micro-status bad">✗ 正确答案：' + YQ.esc(correct) + '</b>';
    var deepHtml = '';
    if (deep || hasGrammar) {
      deepHtml = '<details class="q-deep-exp">' +
        '<summary><span>展开深度解析</span><span class="q-deep-chev">▾</span></summary>' +
        '<div class="q-deep-body">' + (deep ? YQ.formatInlineQuotes(deep) : '') +
        (hasGrammar ? '<button type="button" class="q-grammar-btn" data-act="microGrammar" data-g="' +
          YQ.esc(q.g) + '">查看语法卡 →</button>' : '') +
        '</div></details>';
    }
    return '<div class="q-micro-fb ' + (ok ? 'ok' : 'bad') + '">' +
      '<div class="q-micro-head">' + status + listen + '</div>' +
      '<div class="q-micro-audio">' + audioPillsHtml() + '</div>' +
      (oneLine ? '<div class="q-micro-one"><b>核心</b>' + YQ.esc(oneLine) + '</div>' : '') +
      deepHtml +
      '</div>';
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
    var locked = isMicroMode() && isCurrentLocked();
    if (q.drill) {
      return '<div class="qcard drill">' +
        drillHead(q, false) +
        mixedRow(q.hint, 'prompt-row', 'mini-speak', '朗读提示', 'drill-hint') +
        '<div class="options simple">' + q.options.map(function (opt, i) {
          return optionRow(q, i, opt, ans === i, locked);
        }).join('') + '</div>' +
        microFeedbackHtml(q, ans) +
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
        return optionRow(q, i, opt, ans === i, locked);
      }).join('') + '</div>';
    }

    return '<div class="qcard">' +
      '<div class="qmeta">' + badges + YQ.speechButton('q-speak', '朗读完整题干', q.s, { isJa: true }) + '</div>' +
      '<div class="stem' + (q.t === 'star' ? ' star' : '') + '">' + stemHtml(q) + '</div>' +
      promptHtml(q.p) +
      body +
      microFeedbackHtml(q, ans) +
      '</div>';
  }

  function isAnswered(q, ans) {
    if (!q) return false;
    if (q.t === 'order') return Array.isArray(ans) && ans.length === q.o.length;
    return ans !== null && ans !== undefined;
  }

  function segBlocksHtml() {
    var html = '';
    for (var i = 0; i < session.questions.length; i++) {
      var q = session.questions[i];
      var ans = session.answers[i];
      var locked = !!(session.locked && session.locked[i]);
      var cls = 'q-seg';
      if (q && q._requeue) cls += ' is-retry';
      if (i === session.index) cls += ' is-cur';
      if (session.mode === 'exam') {
        if (isAnswered(q, ans)) cls += ' is-done';
      } else if (locked) {
        cls += isCorrect(q, ans) ? ' is-ok' : ' is-bad';
      }
      html += '<span class="' + cls + '" title="第 ' + (i + 1) + ' 题' +
        (q && q._requeue ? ' · 错题回炉' : '') + '"></span>';
    }
    return html;
  }

  function segBarHtml() {
    return '<div class="q-segbar" role="progressbar" aria-label="答题进度" aria-valuemin="1" aria-valuemax="' +
      session.questions.length + '" aria-valuenow="' + (session.index + 1) + '">' + segBlocksHtml() + '</div>';
  }

  function footButtonsHtml(q, ans) {
    var last = session.index === session.questions.length - 1;
    var micro = session.mode !== 'exam';
    var locked = micro && isCurrentLocked();
    var orderFull = !!(q.t === 'order' && Array.isArray(ans) && ans.length === q.o.length);
    var ready;
    if (micro) {
      ready = q.t === 'order' ? (locked || orderFull) : (locked && ans !== null);
    } else {
      ready = ans !== null && !!(q.drill || q.t === 'choice' || q.t === 'star');
    }
    var primary;
    if (micro && q.t === 'order' && orderFull && !locked) {
      primary = '<button class="btn primary is-ready" data-act="quizConfirmOrder">确认排序 ✓</button>';
    } else if (last) {
      primary = '<button class="btn primary' + (ready ? ' is-ready' : '') + '" data-act="quizSubmit">' +
        (micro ? '完成本局 ✓' : '提交交卷 ✓') + '</button>';
    } else {
      primary = '<button class="btn primary' + (ready ? ' is-ready' : '') + '" data-act="quizNext">下一题 →</button>';
    }
    return '<button class="btn ghost" data-act="quizPrev"' + (session.index === 0 ? ' disabled' : '') + '>上一题</button>' + primary;
  }

  function renderQuiz() {
    ensureQuizStyles();
    if (!session) {
      return { html: '<div class="pad"><div class="card">没有正在进行的练习。<button class="btn primary wide" data-act="goto" data-to="/home">回到首页</button></div></div>' };
    }
    var q = session.questions[session.index];
    var ans = session.answers[session.index];
    var total = session.questions.length;

    var html =
      '<div class="quiz-top">' +
        '<div class="quiz-head">' +
          '<div class="quiz-count"><b>' + (session.index + 1) + '</b> / <span class="q-total">' + total + '</span></div>' +
          (q._requeue ? '<span class="q-requeue-badge">错题回炉</span>' : '') +
          '<div class="quiz-title">' + YQ.esc(session.title) + '</div>' +
          '<button type="button" class="quiz-guide" data-act="openPageGuide">引导</button>' +
          '<button class="quiz-exit" data-act="quizExit">退出</button>' +
        '</div>' +
        segBarHtml() +
      '</div>' +
      '<div class="quiz-body" id="quiz-body">' +
        questionHtml(q, ans, session.index, total) +
        (!q.drill ? '<div class="q-speak-row">' + YQ.speechButton('speak-line', '朗读完整题干', q.s, { isJa: true, showLabel: true }) + audioPillsHtml() + '</div>' : '') +
      '</div>' +
      '<div class="quiz-foot hg-quiz-foot">' + footButtonsHtml(q, ans) + '</div>';

    return {
      html: html,
      immersive: true,
      after: function () {
        var body = document.getElementById('quiz-body');
        if (q.autoSpeak && q.speak) {
          setTimeout(function () {
            if (body && body.isConnected && !body.querySelector('.speaking')) {
              YQ.speak(q.speak, { isKana: q.isKana, reading: q.reading, isJa: !!q.speak, el: body.querySelector('.q-speak, .speak-line') });
            }
          }, 260);
        }
        if (session && session.kind === 'grammar' && session.mode !== 'exam') {
          if (global.YQ_GUIDE && typeof global.YQ_GUIDE.maybeAutoShowDrill === 'function') {
            setTimeout(function () { global.YQ_GUIDE.maybeAutoShowDrill('quiz-micro'); }, 450);
          }
        }
      }
    };
  }

  // ---------------- interactions ----------------
  function refreshProgress() {
    var count = document.querySelector('.quiz-top .quiz-count');
    if (count) {
      count.innerHTML = '<b>' + (session.index + 1) + '</b> / <span class="q-total">' +
        session.questions.length + '</span>';
    }
    var seg = document.querySelector('.quiz-top .q-segbar');
    if (seg) {
      seg.innerHTML = segBlocksHtml();
      seg.setAttribute('aria-valuemax', String(session.questions.length));
      seg.setAttribute('aria-valuenow', String(session.index + 1));
    }
  }

  function refreshFoot() {
    var foot = document.querySelector('.quiz-foot.hg-quiz-foot');
    if (!foot) return;
    foot.innerHTML = footButtonsHtml(session.questions[session.index], session.answers[session.index]);
  }

  function paintMicroFeedback(q, ans) {
    var body = document.getElementById('quiz-body');
    if (!body) return;
    var existing = body.querySelector('.q-micro-fb');
    var html = microFeedbackHtml(q, ans);
    if (!html) {
      if (existing && existing.parentNode) existing.parentNode.removeChild(existing);
      return;
    }
    var tmp = document.createElement('div');
    tmp.innerHTML = html;
    var node = tmp.firstChild;
    if (!node) return;
    if (existing) {
      if (existing.parentNode) existing.parentNode.replaceChild(node, existing);
      return;
    }
    var anchor = q && q.t === 'order' ? body.querySelector('.order-pool') : body.querySelector('.options');
    if (anchor && anchor.parentNode) {
      anchor.parentNode.insertBefore(node, anchor.nextSibling);
    } else {
      var card = body.querySelector('.qcard');
      if (card) card.appendChild(node);
      else body.appendChild(node);
    }
  }

  function repaint() {
    if (!session) return;
    // 只更新选项与反馈状态，避免整页重绘导致的滚动跳动
    var q = session.questions[session.index];
    var ans = session.answers[session.index];
    var body = document.getElementById('quiz-body');
    if (!body) return;
    var locked = isMicroMode() && isCurrentLocked();
    if (q.t === 'order') {
      var card = body.querySelector('.qcard');
      if (card) {
        var old = card.querySelector('.order-build');
        var oldPool = card.querySelector('.order-pool');
        var tmp = document.createElement('div');
        tmp.innerHTML = renderOrder(q, ans);
        if (old) card.replaceChild(tmp.querySelector('.order-build'), old);
        if (oldPool) card.replaceChild(tmp.querySelector('.order-pool'), oldPool);
      }
    } else {
      var opts = body.querySelectorAll('.opt');
      for (var i = 0; i < opts.length; i++) {
        var on = ans === i;
        var correct = !!(locked && optionIsCorrect(q, i));
        var wrong = !!(locked && on && !correct);
        opts[i].classList.toggle('checked', !locked && on);
        opts[i].classList.toggle('is-correct', correct);
        opts[i].classList.toggle('is-wrong', wrong);
        opts[i].setAttribute('aria-pressed', on ? 'true' : 'false');
        var mark = opts[i].querySelector('.opt-mark');
        if (mark) mark.textContent = locked ? (correct ? '✓' : (wrong ? '✕' : String(i + 1))) : (on ? '✓' : String(i + 1));
      }
    }
    paintMicroFeedback(q, ans);
    refreshProgress();
    refreshFoot();
  }

  function requeueWrong(q, index) {
    if (!session || session.mode === 'exam' || !q || q._requeue) return;
    if (!session.requeued) session.requeued = {};
    var key = questionKey(q, index);
    if (session.requeued[key]) return;
    session.requeued[key] = true;
    var clone = cloneQuestion(q);
    session.questions.push(clone);
    session.answers.push(null);
    session.locked.push(false);
    session.requeueCount = (session.requeueCount || 0) + 1;
    try { YQ.toast('错题已加入本局末尾回炉，做对才算通关', 2200); } catch (e) { /* ignore */ }
  }

  function speakCurrentSentence() {
    if (!session || session.mode === 'exam') return;
    var sid = session.id;
    var idx = session.index;
    var fullSentence = microSentence(session.questions[idx]);
    if (!fullSentence) return;
    setTimeout(function () {
      if (!session || session.id !== sid || session.index !== idx) return;
      try {
        var p = YQ.speak(fullSentence, { isJa: true });
        if (p && typeof p.catch === 'function') p.catch(function () {});
      } catch (e) { /* TTS must never block answering */ }
    }, 140);
  }

  function commitCurrentAnswer() {
    if (!session || session.mode === 'exam' || !session.locked) return false;
    var index = session.index;
    var q = session.questions[index];
    var ans = session.answers[index];
    if (!q || ans === null || ans === undefined || session.locked[index]) return false;
    if (q.t === 'order' && (!Array.isArray(ans) || ans.length !== q.o.length)) return false;
    session.locked[index] = true;
    var ok = isCorrect(q, ans);
    if (ok) {
      session.combo = (session.combo || 0) + 1;
      if (global.YQ_SFX && global.YQ_SFX.correct) {
        try { global.YQ_SFX.correct(session.combo); } catch (e) { /* audio never blocks */ }
      }
    } else {
      session.combo = 0;
      if (global.YQ_SFX && global.YQ_SFX.wrong) {
        try { global.YQ_SFX.wrong(); } catch (e) { /* audio never blocks */ }
      }
      requeueWrong(q, index);
    }
    YQ.haptic(12);
    repaint();
    speakCurrentSentence();
    return true;
  }

  YQ.action('quizSelect', function (el) {
    if (!session) return;
    var i = parseInt(el.getAttribute('data-i'), 10);
    var q = session.questions[session.index];
    if (!q || q.t === 'order') return;
    if (session.mode !== 'exam' && isCurrentLocked()) return;
    session.answers[session.index] = i;
    if (session.mode === 'exam') {
      YQ.haptic(8);
      repaint();
    } else {
      commitCurrentAnswer();
    }
  });

  YQ.action('quizReplay', function (el) {
    if (!session) return;
    var q = session.questions[session.index];
    if (q && q.speak) YQ.speak(q.speak, { el: el, isKana: q.isKana, reading: q.reading, isJa: !!q.speak });
  });

  YQ.action('orderPick', function (el) {
    if (!session) return;
    if (session.mode !== 'exam' && isCurrentLocked()) return;
    var i = parseInt(el.getAttribute('data-i'), 10);
    var q = session.questions[session.index];
    var ans = session.answers[session.index];
    if (!Array.isArray(ans)) ans = [];
    if (ans.length >= q.o.length) return;
    ans = ans.concat([i]);
    session.answers[session.index] = ans;
    YQ.haptic(8);
    repaint();
    if (ans.length === q.o.length) {
      if (session.mode === 'exam') checkAfterFullOrder();
      else YQ.toast('排好了，点「确认排序」', 1200);
    }
  });

  function checkAfterFullOrder() {
    // 全部词都排好了：不自动提交，只提示
    YQ.toast('排好了，点「' + (session.index === session.questions.length - 1 ? '提交' : '下一题') + '」', 1200);
  }

  YQ.action('orderUnpick', function (el) {
    if (!session) return;
    if (session.mode !== 'exam' && isCurrentLocked()) return;
    var i = parseInt(el.getAttribute('data-i'), 10);
    var ans = session.answers[session.index] || [];
    session.answers[session.index] = ans.filter(function (x) { return x !== i; });
    YQ.haptic(8);
    repaint();
  });

  YQ.action('quizConfirmOrder', function () {
    if (!session || session.mode === 'exam') return;
    var q = session.questions[session.index];
    var ans = session.answers[session.index];
    if (!q || q.t !== 'order') return;
    if (isCurrentLocked()) return;
    if (!Array.isArray(ans) || ans.length !== q.o.length) {
      YQ.toast('还没排完，把所有词语都用上');
      return;
    }
    commitCurrentAnswer();
  });

  YQ.action('quizPrev', function () {
    if (!session || session.index === 0) return;
    session.index -= 1;
    YQ.render();
  });

  YQ.action('quizNext', function () {
    if (!session) return;
    var q = session.questions[session.index];
    var ans = session.answers[session.index];
    if (session.mode !== 'exam') {
      if (q.t === 'order') {
        if (!Array.isArray(ans) || ans.length !== q.o.length) {
          YQ.toast('还没排完，把所有词语都用上');
          return;
        }
        if (!isCurrentLocked()) {
          YQ.toast('点「确认排序」锁定答案');
          return;
        }
      } else if (ans === null || ans === undefined) {
        YQ.toast('先选一个答案吧');
        return;
      }
      if (!isCurrentLocked()) {
        YQ.toast('先完成当前题');
        return;
      }
      if (session.index >= session.questions.length - 1) return;
      session.index += 1;
      YQ.render();
      return;
    }
    if (ans === null) {
      YQ.toast('先选一个答案吧');
      return;
    }
    if (ans instanceof Array && ans.length !== q.o.length) {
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
      var completed = !!(session && session._cpCompleted);
      if (YQ && typeof YQ.stopSpeak === 'function') {
        try { YQ.stopSpeak(); } catch (e) { /* ignore */ }
      }
      if (!completed && global.YQ && typeof global.YQ.cancelCampaignNode === 'function') {
        try { global.YQ.cancelCampaignNode(); } catch (e2) { /* ignore */ }
      }
      session = null;
      YQ.back('/home');
    });
  });

  YQ.action('quizSubmit', function () {
    if (!session) return;
    if (session.mode !== 'exam') {
      var q = session.questions[session.index];
      var ans = session.answers[session.index];
      if (q && q.t === 'order' && (!Array.isArray(ans) || ans.length !== q.o.length)) {
        YQ.toast('还没排完，把所有词语都用上');
        return;
      }
      if (!isCurrentLocked()) {
        YQ.toast('先完成当前题');
        return;
      }
    }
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

  YQ.action('microSpeak', function (el) {
    var text = el.getAttribute('data-text') || '';
    if (!text) return;
    try {
      var p = YQ.speak(text, { isJa: true, el: el, user: true });
      if (p && typeof p.catch === 'function') p.catch(function () {});
    } catch (e) { /* ignore */ }
  });

  function finish() {
    var originals = [];
    var retries = [];
    session.questions.forEach(function (q, i) {
      var item = { q: q, ans: session.answers[i], index: i };
      if (q && q._requeue) retries.push(item);
      else originals.push(item);
    });

    var total = originals.length;
    var correct = 0;
    var clearedCount = 0;
    var details = [];
    var state = YQ.state;

    // 只对原始题计分 / 记错题本，回炉克隆题不再重复统计。
    originals.forEach(function (item) {
      var q = item.q;
      var ans = item.ans;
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

    var requeueTotal = retries.length;
    var requeueCorrect = 0;
    retries.forEach(function (item) {
      if (isCorrect(item.q, item.ans)) requeueCorrect++;
    });
    var requeueCleared = requeueTotal > 0 && requeueCorrect === requeueTotal;

    session.result = {
      id: session.id,
      at: Date.now(),
      title: session.title,
      subtitle: session.subtitle,
      kind: session.kind,
      level: session.level,
      mode: session.mode,
      total: total,
      correct: correct,
      requeueTotal: requeueTotal,
      requeueCorrect: requeueCorrect,
      requeueCleared: requeueCleared,
      details: details
    };

    if (!session._cpCompleted) {
      session._cpCompleted = true;
      if (global.YQ && typeof global.YQ.completeCampaignNode === 'function') {
        global.YQ.completeCampaignNode('quiz');
      }
    }

    if (session.kind === 'grammar') {
      var entry = {
        id: session.id,
        at: session.result.at,
        title: session.title,
        subtitle: session.subtitle,
        level: session.level,
        total: total,
        correct: correct,
        qids: originals.map(function (item) { return item.q.i; }),
        answers: originals.map(function (item) { return item.ans; })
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
    var originUnitId = session.originSpec && session.originSpec.unitId;
    if (originUnitId) {
      try { global.localStorage.setItem('yq_unit_quiz_' + session.originSpec.unitId, '1'); } catch (e) { /* storage may be full */ }
    }
    if (global.YQ_SFX && global.YQ_SFX.victory) {
      try { global.YQ_SFX.victory(); } catch (e2) { /* audio never blocks */ }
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

  function grammarQuestionPool(level) {
    var pool = (D && D.QUESTIONS && D.QUESTIONS.length ? D.QUESTIONS : (D && D.questions)) ||
      (global.YQ_DATA && global.YQ_DATA.questions) || [];
    pool = pool.filter(function (q) {
      return q && (q.t === 'choice' || q.t === 'order' || q.t === 'star');
    });
    if (level && level !== 'ALL') {
      var same = pool.filter(function (q) { return q.l === level; });
      if (same.length) return same;
    }
    return pool;
  }

  function shuffleList(list) {
    var arr = list.slice();
    try {
      if (YQ.shuffle) return YQ.shuffle(arr);
    } catch (e) { /* ignore */ }
    for (var i = arr.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var tmp = arr[i];
      arr[i] = arr[j];
      arr[j] = tmp;
    }
    return arr;
  }

  function pickFreshQuestions(level, count, exclude) {
    var pool = grammarQuestionPool(level);
    var fresh = [];
    var seen = [];
    for (var i = 0; i < pool.length; i++) {
      var q = pool[i];
      if (exclude && exclude[String(q.i)]) seen.push(q);
      else fresh.push(q);
    }
    var picked = shuffleList(fresh).slice(0, count);
    if (picked.length < count) {
      picked = picked.concat(shuffleList(seen).slice(0, count - picked.length));
    }
    return picked;
  }

  function grammarSheetHtml(g) {
    var example = g.e
      ? '<div class="q-gs-ex"><span>' + YQ.formatInlineQuotes(g.e, { isJa: true }) + '</span>' +
        YQ.speechButton('mini-speak', '朗读例句', g.e, { isJa: true }) + '</div>'
      : '';
    return '<div class="q-gs">' +
      '<div class="sheet-title">语法卡</div>' +
      '<div class="q-gs-kicker">GRAMMAR CARD · ' + YQ.esc(g.l || '') + '</div>' +
      '<div class="q-gs-pattern">' + YQ.esc(g.p || g.r || '') + '</div>' +
      (g.r && g.r !== g.p ? '<div class="q-gs-reading">' + YQ.esc(g.r) + '</div>' : '') +
      (g.m ? '<div class="q-gs-meaning">' + YQ.esc(g.m) + '</div>' : '') +
      (g.u ? '<div class="q-gs-label">用法</div><div class="q-gs-text">' + YQ.esc(g.u) + '</div>' : '') +
      example +
      (g.n ? '<div class="q-gs-label">注意</div><div class="q-gs-text">' + YQ.esc(g.n) + '</div>' : '') +
      '<button type="button" class="btn ghost q-gs-close" data-act="microCloseSheet">收起</button>' +
      '</div>';
  }

  function renderResult() {
    ensureQuizStyles();
    var res = session && session.result;
    if (!res) {
      return { html: '<div class="pad"><div class="card">没有可以显示的结果。<button class="btn primary wide" data-act="goto" data-to="/home">回到首页</button></div></div>' };
    }
    var rate = res.total ? Math.round((res.correct / res.total) * 100) : 0;
    var wrongN = Math.max(0, res.total - res.correct);
    var handoffCorrect = typeof res.correct === 'number' ? res.correct : (res.details || []).filter(function (d) { return d.ok; }).length;
    var handoffTotal = typeof res.total === 'number' && res.total ? res.total : (res.details || []).length;
    var handoffWrong = Math.max(0, handoffTotal - handoffCorrect);
    var backTxt = YQ.prevLabel ? YQ.prevLabel('首页') : '首页';
    var canAgain = !!(session && session.kind === 'grammar' && session.mode !== 'history');
    var modeTag = session && session.kind === 'grammar' && session.mode && session.mode !== 'history'
      ? (session.mode === 'exam' ? '模拟考' : '3 分钟微刷')
      : '';
    var requeueBadge = '';
    if (res.requeueTotal) {
      if (res.requeueCleared) {
        requeueBadge = '<div class="q-requeue-cleared">本局错题已全部回炉巩固 ✓!' +
          '<span>原错题仍已留在错题本，隔天再刷一次更稳。</span></div>';
      } else {
        requeueBadge = '<div class="q-requeue-note">错题回炉 ' + (res.requeueCorrect || 0) + ' / ' +
          res.requeueTotal + ' 已巩固 · 未巩固的错题已留在错题本</div>';
      }
    }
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
            '<div class="rs-sub">正确率 ' + rate + '%' + (modeTag ? ' · ' + modeTag : '') +
              (wrongN ? ' · ' + wrongN + ' 道错题已加入错题本' : '') + '</div>' +
          '</div>' +
          '<div class="rs-score"><b>' + res.correct + '</b><span>/ ' + res.total + '</span></div>' +
        '</div>' +
        requeueBadge +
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
      (canAgain ? '<div class="result-again-space" aria-hidden="true"></div>' : '') +
      '<div class="result-foot' + (canAgain ? ' with-again5' : '') + '">' +
        (canAgain ? '<button type="button" class="btn primary result-again5" data-act="resultAgain5">▶ 再来 5 题（约 2 分钟）</button>' : '') +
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
    if (YQ && typeof YQ.stopSpeak === 'function') {
      try { YQ.stopSpeak(); } catch (e) { /* ignore */ }
    }
    session = null;
    YQ.go('/home', true);
  });

  YQ.action('microGrammar', function (el) {
    var gid = el.getAttribute('data-g') || '';
    var g = null;
    if (gid) {
      if (D && typeof D.grammarById === 'function') {
        try { g = D.grammarById(gid); } catch (e) { /* ignore */ }
      }
      if (!g) g = grammarFor({ g: gid });
    }
    if (!g && session) {
      var cur = session.questions[session.index];
      if (cur && cur.g) {
        g = {
          i: cur.g,
          p: cur.g,
          m: microTakeaway(cur),
          u: '',
          e: '',
          n: microExplain(cur)
        };
      }
    }
    if (!g) {
      YQ.toast('语法卡暂时不可用');
      return;
    }
    if (typeof YQ.sheet === 'function') {
      YQ.sheet(grammarSheetHtml(g), { tall: true });
    } else {
      YQ.toast((g.p || '') + (g.m ? '｜' + g.m : ''));
    }
  });

  YQ.action('microCloseSheet', function () {
    if (typeof YQ.closeSheet === 'function') YQ.closeSheet();
  });

  YQ.action('resultAgain5', function () {
    if (!session || session.kind !== 'grammar') return;
    var spec = session.originSpec || {};
    var level = spec.level || session.level ||
      (YQ.state && YQ.state.settings ? YQ.state.settings.level : '');
    var exclude = {};
    var source = (session.result && session.result.details) || [];
    source.forEach(function (item) {
      if (item && item.q && item.q.i !== null && item.q.i !== undefined) exclude[String(item.q.i)] = true;
    });
    var qs = pickFreshQuestions(level, 5, exclude);
    if (!qs.length) {
      YQ.toast('题库里暂时没有更多题目');
      return;
    }
    YQ.haptic(10);
    startGrammar({
      title: '3 分钟微刷',
      subtitle: (level || '全部') + ' · ' + qs.length + ' 题 · 约 2 分钟',
      questions: qs,
      level: level,
      mode: 'micro',
      replace: true
    });
  });

  YQ.action('resultRetry', function () {
    if (!session || !session.result) return;
    if (!session.questions || !session.questions.length) {
      YQ.toast('这次记录没有可重做的题目');
      return;
    }
    var qs = session.questions.filter(function (q) { return q && !q._requeue; });
    if (!qs.length) {
      YQ.toast('这次记录没有可重做的题目');
      return;
    }
    var kind = session.kind;
    var title = session.title, subtitle = session.subtitle, level = session.level;
    var mode = session.mode === 'exam' ? 'exam' : 'micro';
    if (kind === 'grammar') startGrammar({ title: title, subtitle: subtitle, questions: qs, level: level, mode: mode, replace: true });
    else startDrill({ title: title, subtitle: subtitle, questions: qs, level: level, mode: session.mode, replace: true });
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
