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

  // The app shell ships a generic sheet primitive (YQ.sheet). Expose the
  // explicit openSheet name used by the calm /home goal + progress sheets.
  if (typeof YQ.openSheet !== 'function' && typeof YQ.sheet === 'function') {
    YQ.openSheet = function (html, opts) { return YQ.sheet(html, opts); };
  }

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
  // 3-minute micro-learning layer (styles + shared helpers)
  // Everything below is injected from this file so the rest of the app keeps
  // its strict 0px Hypergryph geometry and existing design tokens.
  // =====================================================================
  var practiceFoldOpen = false;
  var kanaScreenTab = 'drill';
  var wordsScreenTab = 'drill';
  var wordsGuideTried = false;
  var practiceMicroLevel = '';
  var lessonMicro = { id: null, index: 0, answers: {}, view: 'micro', deck: null, guideTried: false };
  var s0Drill = { index: 0, done: false, timer: null };

  var MICRO_CSS = [
    '.hg-micro-hero,.hg-hero-drill{position:relative;margin:0 0 14px;padding:20px 18px;background:var(--card);color:var(--ink);border:1px solid var(--line);border-left:3px solid var(--hg-volt-d, #9EA800);box-shadow:0 2px 10px rgba(0,0,0,0.03);}',
    '.hg-micro-kicker{position:relative;z-index:1;display:block;font-family:var(--font-display);font-size:11.5px;font-weight:600;letter-spacing:.06em;color:var(--ink2);}',
    '.hg-micro-title{position:relative;z-index:1;margin:6px 0 5px;font-size:20px;line-height:1.35;font-weight:700;letter-spacing:.01em;color:var(--ink);}',
    '.hg-micro-sub{position:relative;z-index:1;margin:0 0 12px;font-size:13.5px;line-height:1.6;color:var(--ink2);}',
    '.hg-micro-levelrow{position:relative;z-index:1;display:flex;align-items:center;flex-wrap:wrap;gap:8px;margin:0 0 12px;}',
    '.hg-lvl-pill{flex:none;padding:3px 8px;border:1px solid var(--line);background:var(--bg, #F5F6F3);color:var(--ink2);font-family:var(--font-display);font-size:10.5px;font-weight:700;letter-spacing:.06em;white-space:nowrap;}',
    '.hg-lvl-chips{display:flex;flex-wrap:wrap;gap:4px;}',
    '.hg-lvl-chips .chip{background:var(--bg, #F5F6F3);color:var(--ink2);border-color:var(--line);opacity:1;padding:3px 7px;font-size:10.5px;min-height:26px;}',
    '.hg-lvl-chips .chip.on{background:var(--card);border-color:var(--line-strong);color:var(--ink);font-weight:700;opacity:1;}',
    '.btn.hg-micro-cta{position:relative;z-index:1;display:flex;align-items:center;justify-content:center;width:100%;min-height:50px;padding:0 12px;border:1px solid rgba(0,0,0,0.12);background:var(--hg-volt);color:#141416;font-size:15.5px;font-weight:700;line-height:1.25;letter-spacing:.01em;white-space:nowrap;box-shadow:none;}',
    '.btn.hg-micro-cta:active{background:var(--hg-volt);border-color:rgba(0,0,0,0.22);color:#141416;opacity:.88;}',
    '.hg-micro-meta{position:relative;z-index:1;display:flex;flex-wrap:wrap;gap:8px;margin-top:9px;font-family:var(--font-mono);font-size:9.5px;letter-spacing:.04em;color:var(--ink3);}',
    '.hg-micro-meta span::before{content:"// ";color:var(--ink3);}',
    '.hg-drill-progress{font-family:var(--font-mono);font-size:10px;letter-spacing:.04em;color:var(--ink3);}',
    '.hg-drill-next{position:relative;z-index:1;margin:0 0 12px;padding:8px 10px;border:1px solid var(--line);background:var(--bg, #F5F6F3);font-size:11.5px;line-height:1.5;color:var(--ink);}',
    '.hg-drill-next b{color:var(--ink);font-family:var(--font-jp);font-size:13px;font-weight:700;}',
    '.hg-tabs{margin:2px 0 14px;background:var(--bg2, #ECEEE9);padding:3px;border:1px solid var(--line);gap:4px;}',
    '.hg-tabs .seg-btn{min-height:44px;font-size:13px;font-weight:600;padding:9px 6px;background:transparent;color:var(--ink2);border:1px solid transparent;}',
    '.hg-tabs .seg-btn.on{background:var(--card);color:var(--ink);font-weight:700;border:1px solid var(--line);box-shadow:0 1px 3px rgba(0,0,0,0.05);}',
    '.hg-drill-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:7px;margin:10px 0 4px;}',
    '.hg-drill-grid.cols-2{grid-template-columns:repeat(2,minmax(0,1fr));}',
    '.hg-drill-card{min-height:84px;text-align:left;padding:10px 9px;border:1px solid var(--line);background:var(--card);color:var(--ink);}',
    '.hg-drill-card:active{border-color:var(--hg-volt);background:var(--signal-tint);}',
    '.hg-drill-card em{display:block;font-style:normal;font-family:var(--font-display);font-size:9px;font-weight:700;letter-spacing:.1em;color:var(--gold);}',
    '.hg-drill-card b{display:block;margin-top:3px;font-size:12.5px;line-height:1.35;color:var(--ink);}',
    '.hg-drill-card span{display:block;margin-top:4px;font-size:10px;line-height:1.45;color:var(--ink3);}',
    '.hg-words-preview{position:relative;z-index:1;display:flex;flex-wrap:wrap;gap:5px;margin:0 0 11px;}',
    '.hg-word-chip{display:inline-flex;align-items:baseline;gap:4px;padding:4px 8px;border:1px solid var(--line);background:var(--bg, #F5F6F3);color:var(--ink);font-size:11.5px;}',
    '.hg-word-chip b{font-family:var(--font-jp);font-size:12.5px;font-weight:700;color:var(--ink);}',
    '.hg-word-chip em{font-style:normal;font-family:var(--font-jp);font-size:9.5px;color:var(--ink3);}',
    '.hg-kana-link{display:flex;align-items:center;justify-content:space-between;gap:10px;width:100%;margin:9px 0 0;padding:10px 11px;border:1px solid var(--line);background:var(--card);color:var(--ink2);font-size:11px;text-align:left;}',
    '.hg-kana-link b{display:block;font-size:12.5px;color:var(--ink);}',
    '.hg-kana-link span{color:var(--ink3);}',
    '.hg-fold-panel{border:1px solid var(--line);background:var(--card);margin:0 0 14px;box-shadow:var(--shadow);}',
    '.hg-fold-panel>summary{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:13px;font-size:13px;font-weight:700;letter-spacing:.02em;color:var(--ink);list-style:none;cursor:pointer;}',
    '.hg-fold-panel>summary::-webkit-details-marker{display:none;}',
    '.hg-fold-panel[open]>summary{border-bottom:1px solid var(--line);background:var(--surface-soft);}',
    '.hg-fold-body{padding:12px 12px 2px;}',
    '.hg-fold-body .card{border:0;box-shadow:none;padding:0 0 10px;margin:0 0 10px;border-bottom:1px solid var(--line);}',
    '.hg-fold-body .card:last-child{border-bottom:0;margin-bottom:0;}',
    '.hg-exam-row{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:10px 0 12px;border-top:1px dashed var(--line);}',
    '.hg-exam-row b{display:block;font-size:13px;color:var(--ink);}',
    '.hg-exam-row span{display:block;margin-top:2px;font-size:10.5px;line-height:1.5;color:var(--ink3);}',
    '.hg-goal-strip{margin:0 0 10px;padding:10px 11px;background:var(--surface-soft);border:1px solid var(--line);border-left:3px solid var(--hg-volt);}',
    '.hg-goal-head{display:flex;align-items:flex-start;justify-content:space-between;gap:8px;flex-wrap:wrap;}',
    '.hg-goal-head b{display:block;font-size:13px;line-height:1.35;letter-spacing:.02em;color:var(--ink);}',
    '.hg-goal-head div>span{display:block;margin-top:2px;font-size:10.5px;line-height:1.5;color:var(--ink3);}',
    '.hg-freeze-badge{flex:none;display:inline-flex;align-items:center;gap:4px;padding:4px 7px;border:1px solid var(--line-strong);background:var(--card);font-size:10.5px;font-weight:700;color:var(--ink2);white-space:nowrap;}',
    '.hg-freeze-badge.on{border-color:var(--signal-border);background:var(--signal-tint);color:var(--ink);}',
    '.hg-goal-pills{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:5px;margin-top:8px;}',
    '.hg-goal-pill{min-height:36px;padding:5px 3px;border:1px solid var(--line);background:var(--card);color:var(--ink2);font-size:11px;font-weight:700;letter-spacing:.02em;}',
    '.hg-goal-pill.on{background:var(--hg-volt);border-color:var(--hg-volt);color:#141416;}',
    '.hg-goal-pill:active{border-color:var(--hg-volt);}',
    '.hg-goal-meta{display:flex;justify-content:space-between;gap:8px;margin-top:7px;font-family:var(--font-mono);font-size:9.5px;color:var(--ink3);}',
    '.qc-est{display:inline-flex;align-items:center;margin-right:6px;padding:1px 5px;border:1px solid var(--line);background:var(--card);font-family:var(--font-mono);font-size:9.5px;font-weight:600;color:var(--ink3);letter-spacing:.02em;white-space:nowrap;}',
    '.ls-topbar{display:flex;align-items:center;justify-content:space-between;gap:10px;margin:0 0 12px;}',
    '.ls-topbar .back-btn{flex:1 1 auto;min-width:0;margin:0;}',
    '.ls-mode-btn{flex:none;min-height:38px;}',
    '.ls-progress{margin:0 0 11px;}',
    '.ls-segbar{display:flex;gap:3px;width:100%;height:8px;}',
    '.ls-segbar i{display:block;flex:1;background:var(--track);}',
    '.ls-segbar i.done{background:var(--ink2);}',
    '.ls-segbar i.on{background:var(--hg-volt);}',
    '.ls-progress-meta{display:flex;justify-content:space-between;gap:10px;margin-top:5px;font-family:var(--font-mono);font-size:10px;color:var(--ink3);letter-spacing:.03em;}',
    '.pad.lesson-micro{padding-top:0;padding-bottom:calc(104px + env(safe-area-inset-bottom));}',
    '.lesson-micro .ls-topbar{padding-top:calc(10px + env(safe-area-inset-top));}',
    '.lesson-micro-card{display:flex;flex-direction:column;min-height:330px;padding:16px 15px;margin:0 0 12px;background:var(--card);border:1px solid var(--line);border-top:3px solid var(--hg-volt);box-shadow:var(--shadow);}',
    '.lmc-kicker{display:block;font-family:var(--font-display);font-size:10px;font-weight:700;letter-spacing:.18em;color:var(--ink3);}',
    '.lmc-title{margin:6px 0;font-size:22px;line-height:1.35;font-weight:800;letter-spacing:.01em;color:var(--ink);}',
    '.lmc-sub{margin:0 0 10px;font-size:13px;line-height:1.65;color:var(--ink2);}',
    '.lmc-pills{display:flex;flex-wrap:wrap;gap:5px;margin:0 0 10px;}',
    '.lmc-pills span{padding:2px 7px;border:1px solid var(--line);background:var(--surface-soft);font-family:var(--font-mono);font-size:9.5px;color:var(--ink3);}',
    '.lmc-goal{padding:10px 11px;margin:2px 0 10px;background:var(--signal-tint);border-left:3px solid var(--hg-volt);}',
    '.lmc-goal b{display:block;font-size:10.5px;letter-spacing:.08em;color:var(--ink3);}',
    '.lmc-goal span{display:block;margin-top:3px;font-size:13px;line-height:1.6;color:var(--ink);}',
    '.lmc-body{margin:0 0 10px;font-size:14px;line-height:1.75;color:var(--ink-body);}',
    '.lmc-ex{padding:11px 12px;margin:8px 0 10px;background:var(--surface-soft);border:1px solid var(--line);border-left:3px solid var(--ink);}',
    '.lmc-ex-label{margin-bottom:4px;font-family:var(--font-display);font-size:9.5px;font-weight:700;letter-spacing:.12em;color:var(--ink3);}',
    '.lmc-jp{font-family:var(--font-jp);font-size:18px;line-height:1.8;color:var(--ink);word-break:break-word;}',
    '.lmc-rd{margin-top:2px;font-family:var(--font-jp);font-size:11.5px;line-height:1.5;color:var(--ink3);}',
    '.lmc-cn{margin-top:3px;font-size:12.5px;line-height:1.55;color:var(--ink2);}',
    '.lmc-speak,.lesson-micro-card .lmc-speak{width:100%;min-height:42px;margin-top:auto;background:var(--bg, #F5F6F3);color:var(--ink);border:1px solid var(--line);font-size:13.5px;font-weight:600;box-shadow:none;}',
    '.lmc-speak:active,.lesson-micro-card .lmc-speak:active{background:var(--surface-soft);color:var(--ink);border-color:var(--line-strong);}',
    '.lmc-actions{display:flex;flex-direction:column;gap:8px;margin-top:12px;}',
    '.lmc-actions .btn{width:100%;min-height:48px;}',
    '.lmc-words{display:flex;flex-wrap:wrap;gap:5px;margin:8px 0 2px;}',
    '.lmc-word{padding:4px 8px;border:1px solid var(--line);background:var(--card);font-size:11.5px;color:var(--ink2);}',
    '.lmc-word em{font-style:normal;margin-left:3px;font-size:10px;color:var(--ink3);}',
    '.lmc-hint{margin-top:8px;font-family:var(--font-mono);font-size:9.5px;line-height:1.5;color:var(--ink3);}',
    '.ls-check{padding:10px 0 0;margin:0 0 12px;border-top:1px dashed var(--line);}',
    '.ls-check:first-of-type{padding-top:0;border-top:0;}',
    '.ls-check-head{display:flex;align-items:flex-start;gap:7px;margin-bottom:7px;}',
    '.ls-check-no{flex:none;display:inline-flex;align-items:center;justify-content:center;width:22px;height:22px;background:var(--ink);color:var(--card);font-family:var(--font-display);font-size:11px;font-weight:700;}',
    '.ls-check-head b{font-size:14px;line-height:1.55;font-weight:700;color:var(--ink);}',
    '.ls-listen{align-self:flex-start;margin:0 0 8px;padding:5px 9px;border:1px solid var(--line);background:var(--surface-soft);font-size:11.5px;font-weight:700;color:var(--ink2);}',
    '.ls-opt-list{display:grid;grid-template-columns:1fr;gap:6px;}',
    '.ls-opt{display:flex;align-items:flex-start;gap:8px;width:100%;padding:10px;border:1px solid var(--line);background:var(--card);color:var(--ink);font-size:13px;line-height:1.5;text-align:left;}',
    '.ls-opt .ls-opt-mark{flex:none;display:inline-flex;align-items:center;justify-content:center;width:20px;height:20px;border:1px solid var(--line-strong);font-family:var(--font-display);font-size:10px;font-weight:700;color:var(--ink3);}',
    '.ls-opt.ok{border-color:var(--ok);background:var(--green-bg);color:var(--green);}',
    '.ls-opt.ok .ls-opt-mark{border-color:var(--ok);background:var(--ok);color:#fff;}',
    '.ls-opt.bad{border-color:var(--bad);background:var(--red-bg);color:var(--red);}',
    '.ls-opt.bad .ls-opt-mark{border-color:var(--bad);background:var(--bad);color:#fff;}',
    '.ls-opt.locked{cursor:default;}',
    '.ls-check-fb{margin-top:8px;padding:9px 10px;border-left:3px solid var(--line-strong);background:var(--surface-soft);}',
    '.ls-check-fb.on-ok{border-left-color:var(--ok);background:var(--green-bg);}',
    '.ls-check-fb.on-bad{border-left-color:var(--bad);background:var(--red-bg);}',
    '.ls-check-fb b{display:block;font-size:12px;color:var(--ink);}',
    '.ls-check-fb p{margin:4px 0 0;font-size:12px;line-height:1.6;color:var(--ink2);}',
    '.ls-finish{min-height:360px;border-top-color:var(--ok);}',
    '.ls-finish h2{margin:0 0 8px;font-size:24px;line-height:1.35;color:var(--green);}',
    '.ls-finish p{margin:0 0 12px;font-size:13px;line-height:1.65;color:var(--ink2);}',
    '.ls-finish .lmc-actions{margin-top:auto;}',
    '.ls-footer{position:fixed;left:0;right:0;bottom:0;z-index:45;display:flex;gap:10px;padding:12px 16px calc(18px + env(safe-area-inset-bottom));background:var(--card);border-top:1px solid var(--line);box-shadow:0 -4px 16px rgba(0,0,0,0.04);}',
    '.ls-footer .btn{flex:1;min-height:50px;font-size:15px;font-weight:700;}',
    '.ls-footer .btn.primary{background:var(--hg-volt);border:1px solid rgba(0,0,0,0.12);color:#141416;box-shadow:none;}',
    '.ls-footer .btn.primary:active{background:var(--hg-volt);border-color:rgba(0,0,0,0.22);color:#141416;opacity:.88;}',
    '@media(max-width:360px){.hg-micro-title{font-size:19px;}.hg-goal-pills{grid-template-columns:1fr;}.hg-goal-pill{min-height:34px;}.hg-drill-grid{grid-template-columns:1fr;}.hg-drill-grid.cols-2{grid-template-columns:repeat(2,minmax(0,1fr));}.hg-freeze-badge{font-size:9.5px;}.ls-footer .btn{font-size:13.5px;}.lmc-title{font-size:20px;}.btn.hg-micro-cta{font-size:14.5px;}}'
  ].join('');

  // Spatial-focus /home + immersive S0 sentence drill. Injected through the
  // same #yq-screens-micro-style node so the rest of the app stays untouched.
  var HOME_FOCUS_CSS = [
    '/* /home — one-screen spatial focus */',
    '.home.hm-home{display:flex;flex-direction:column;min-height:calc(100vh - 130px);min-height:calc(100dvh - 52px - 78px - env(safe-area-inset-bottom,0px));padding:14px 18px 8px;}',
    '.hm-status-bar{display:flex;flex:0 0 auto;align-items:center;justify-content:space-between;gap:8px;width:100%;max-width:420px;margin:0 auto;}',
    '.hm-status-pill{display:inline-flex;align-items:center;justify-content:center;gap:5px;flex:0 0 auto;height:34px;padding:0 10px;border:1px solid var(--line-strong);background:var(--card);color:var(--ink2);font-family:var(--font-sans);font-size:calc(11.5px * var(--fz));font-weight:700;line-height:1;letter-spacing:.01em;white-space:nowrap;}',
    '.hm-status-pill:active{border-color:var(--hg-volt);color:var(--ink);}',
    '.hm-stage-code{color:var(--ink);font-family:var(--font-display);letter-spacing:.08em;}',
    '.hm-stage-dot{color:var(--ink3);}',
    '.hm-stage-name{color:var(--ink2);}',
    '.hm-caret{margin-left:1px;color:var(--ink3);font-size:10px;}',
    '.hm-fire{font-size:12px;line-height:1;}',
    '.hm-goal-pill{font-family:var(--font-mono);font-size:calc(10.5px * var(--fz));letter-spacing:0;}',
    '.hm-path-track{display:flex;flex:0 0 auto;align-items:flex-start;justify-content:center;width:100%;max-width:380px;margin:28px auto 24px;padding:0 2px;}',
    '.hm-path-item{display:flex;flex:0 0 54px;flex-direction:column;align-items:center;gap:8px;min-width:0;}',
    '.hm-path-node{display:inline-flex;align-items:center;justify-content:center;flex:none;width:38px;height:38px;padding:0;border:1px solid var(--line-strong);background:var(--card);color:var(--ink3);font-family:var(--font-display);font-size:calc(12px * var(--fz));font-weight:800;line-height:1;letter-spacing:.04em;}',
    'button.hm-path-node{cursor:pointer;}',
    'button.hm-path-node:active{transform:translateY(1px);}',
    '.hm-path-node.done{border-color:var(--green);background:var(--green);color:#FFFFFF;}',
    ':root[data-theme="dark"] .hm-path-node.done{color:#101012;}',
    '.hm-path-node.current{border:2px solid var(--hg-volt);background:var(--hg-volt);color:#141416;animation:hmNodePulse 2.6s ease-in-out infinite;}',
    '.hm-path-node.future{background:transparent;color:var(--ink3);opacity:.72;}',
    '.hm-path-node.locked{background:transparent;border-style:dashed;color:var(--ink3);opacity:.42;}',
    '.hm-path-item.done .hm-path-label{color:var(--green);}',
    '.hm-path-item.current .hm-path-label{color:var(--ink);font-weight:700;}',
    '.hm-path-item.locked .hm-path-label{opacity:.62;}',
    '.hm-path-label{display:block;max-width:100%;font-size:calc(10px * var(--fz));font-weight:600;line-height:1.25;letter-spacing:.01em;color:var(--ink3);white-space:nowrap;}',
    '.hm-path-line{flex:1 1 auto;min-width:10px;height:1px;margin-top:19px;background:var(--line);}',
    '.hm-path-line.done{background:var(--green-border);}',
    '.hm-focus-stage{display:flex;flex:1 1 auto;flex-direction:column;justify-content:center;align-items:stretch;min-height:0;padding:12px 0 20px;text-align:center;}',
    '.hm-focus-inner{display:flex;flex-direction:column;align-items:center;width:100%;max-width:390px;margin:0 auto;}',
    '.hm-eyebrow{display:inline-flex;align-items:center;justify-content:center;gap:7px;font-family:var(--font-mono);font-size:calc(10px * var(--fz));font-weight:700;line-height:1.4;letter-spacing:.16em;color:var(--ink3);text-transform:uppercase;}',
    '.hm-eyebrow::before{content:"";display:block;flex:none;width:6px;height:6px;background:var(--hg-volt);}',
    '.hm-focus-title{max-width:360px;margin:10px 0 8px;font-size:calc(24px * var(--fz));font-weight:700;line-height:1.3;letter-spacing:.01em;color:var(--ink);overflow-wrap:anywhere;}',
    '.hm-focus-sub{max-width:320px;margin:0;font-size:calc(14px * var(--fz));line-height:1.65;font-weight:400;color:var(--ink2);overflow-wrap:anywhere;}',
    '.hm-action-zone{flex:0 0 auto;width:100%;max-width:420px;margin:0 auto;padding-top:4px;}',
    '.btn.hm-main-cta{width:100%;min-height:56px;padding:0 18px;border:1px solid var(--hg-volt);background:var(--hg-volt);color:#141416;font-size:calc(16.5px * var(--fz));font-weight:800;line-height:1.2;letter-spacing:.04em;box-shadow:0 2px 10px rgba(0,0,0,0.05);}',
    '.btn.hm-main-cta:active{background:var(--hg-volt);border-color:var(--hg-volt);color:#141416;opacity:.88;box-shadow:none;}',
    '.hm-progress-link{display:block;min-height:28px;margin:10px auto 0;padding:4px 6px;border:0;background:transparent;color:var(--ink3);font-family:var(--font-mono);font-size:calc(10.5px * var(--fz));line-height:1.4;letter-spacing:.04em;text-align:center;}',
    '.hm-progress-link:active{color:var(--ink);}',
    '@keyframes hmNodePulse{0%,100%{box-shadow:0 0 0 3px var(--hg-volt-bg, rgba(212, 225, 0, 0.14));}50%{box-shadow:0 0 0 7px var(--hg-volt-bg, rgba(212, 225, 0, 0.14)),0 0 14px var(--hg-volt-bg, rgba(212, 225, 0, 0.14));}}',
    '/* calm bottom sheets */',
    '.hm-sheet{padding:2px 1px 4px;text-align:left;}',
    '.hm-sheet-kicker{display:block;font-family:var(--font-mono);font-size:calc(9.5px * var(--fz));font-weight:700;line-height:1.4;letter-spacing:.16em;color:var(--ink3);}',
    '.hm-sheet-title{margin:6px 0 4px;font-size:calc(20px * var(--fz));font-weight:700;line-height:1.35;letter-spacing:.01em;color:var(--ink);}',
    '.hm-sheet-sub{margin:0 0 14px;font-size:calc(13px * var(--fz));line-height:1.6;color:var(--ink2);}',
    '.hm-sheet-steps{display:flex;flex-direction:column;gap:7px;margin:4px 0 12px;}',
    '.hm-sheet-step{display:flex;align-items:center;gap:10px;width:100%;padding:11px 12px;border:1px solid var(--line);background:var(--card);color:var(--ink);text-align:left;}',
    '.hm-sheet-step:active{border-color:var(--hg-volt);}',
    '.hm-sheet-step.current{border-color:var(--signal-border);background:var(--signal-tint);}',
    '.hm-sheet-step.done{border-color:var(--green-border);background:var(--green-bg);}',
    '.hm-sheet-step.locked{opacity:.55;}',
    '.hm-sheet-no{display:inline-flex;flex:none;align-items:center;justify-content:center;width:28px;height:28px;border:1px solid var(--line-strong);background:var(--card);color:var(--ink3);font-family:var(--font-display);font-size:11px;font-weight:700;line-height:1;}',
    '.hm-sheet-step.done .hm-sheet-no{border-color:var(--green);background:var(--green);color:#FFFFFF;}',
    ':root[data-theme="dark"] .hm-sheet-step.done .hm-sheet-no{color:#101012;}',
    '.hm-sheet-step.current .hm-sheet-no{border-color:var(--hg-volt);background:var(--hg-volt);color:#141416;}',
    '.hm-sheet-main{flex:1 1 auto;min-width:0;}',
    '.hm-sheet-main b{display:block;font-size:calc(13.5px * var(--fz));font-weight:700;line-height:1.35;color:var(--ink);}',
    '.hm-sheet-main em{display:-webkit-box;overflow:hidden;margin-top:2px;font-style:normal;font-size:calc(10.5px * var(--fz));line-height:1.45;color:var(--ink3);-webkit-box-orient:vertical;-webkit-line-clamp:2;}',
    '.hm-sheet-stamp{flex:none;font-family:var(--font-mono);font-size:9.5px;line-height:1.3;color:var(--ink3);text-align:right;}',
    '.hm-sheet-step.done .hm-sheet-stamp{color:var(--green);}',
    '.hm-sheet-step.current .hm-sheet-stamp{color:var(--ink);font-weight:700;}',
    '.hm-sheet-close{margin-top:4px;}',
    '.hm-goal-options{display:flex;flex-direction:column;gap:8px;margin:0 0 12px;}',
    '.hm-goal-opt{display:flex;align-items:center;gap:12px;width:100%;padding:12px 13px;border:1px solid var(--line);background:var(--card);color:var(--ink);text-align:left;}',
    '.hm-goal-opt:active{border-color:var(--hg-volt);}',
    '.hm-goal-opt.on{border-color:var(--signal-border);background:var(--signal-tint);}',
    '.hm-goal-label{flex:none;min-width:86px;}',
    '.hm-goal-label b{display:block;font-size:calc(14px * var(--fz));font-weight:700;line-height:1.35;color:var(--ink);}',
    '.hm-goal-label em{display:block;margin-top:2px;font-style:normal;font-family:var(--font-mono);font-size:9.5px;line-height:1.3;color:var(--ink3);}',
    '.hm-goal-opt.on .hm-goal-label em{color:var(--ink2);}',
    '.hm-goal-desc{flex:1 1 auto;min-width:0;font-size:calc(11.5px * var(--fz));line-height:1.45;color:var(--ink3);}',
    '.hm-goal-check{display:inline-flex;flex:none;align-items:center;justify-content:center;width:20px;height:20px;color:var(--ink);font-size:13px;font-weight:700;}',
    '.hm-freeze-row{display:flex;flex-direction:column;gap:3px;margin:0 0 12px;padding:10px 12px;border:1px solid var(--line);border-left:3px solid var(--hg-volt);background:var(--surface-soft);color:var(--ink2);font-size:calc(12px * var(--fz));line-height:1.5;}',
    '.hm-freeze-row b{font-size:calc(12.5px * var(--fz));font-weight:700;color:var(--ink);}',
    '.hm-freeze-row.on{border-left-color:var(--green);background:var(--green-bg);}',
    '/* immersive S0 sentence drill */',
    '.s0d-screen{display:flex;flex-direction:column;min-height:100vh;min-height:100dvh;padding:calc(12px + env(safe-area-inset-top,0px)) 20px calc(16px + env(safe-area-inset-bottom,0px));background:var(--bg);}',
    '.s0d-top{display:flex;flex:0 0 auto;align-items:center;justify-content:space-between;gap:12px;min-height:40px;}',
    '.s0d-exit{display:inline-flex;align-items:center;justify-content:center;flex:none;width:38px;height:38px;padding:0;border:1px solid var(--line-strong);background:var(--card);color:var(--ink2);font-size:15px;line-height:1;}',
    '.s0d-exit:active{border-color:var(--hg-volt);color:var(--ink);}',
    '.s0d-top-label{flex:1 1 auto;min-width:0;font-family:var(--font-display);font-size:10.5px;font-weight:700;line-height:1.3;letter-spacing:.14em;color:var(--ink3);}',
    '.s0d-count{flex:none;font-family:var(--font-mono);font-size:11px;line-height:1.3;color:var(--ink3);}',
    '.s0d-progress{flex:0 0 auto;margin:18px 0 0;}',
    '.s0d-segbar{display:flex;gap:4px;width:100%;height:6px;}',
    '.s0d-segbar i{display:block;flex:1;background:var(--track);}',
    '.s0d-segbar i.done{background:var(--green);}',
    '.s0d-segbar i.on{background:var(--hg-volt);}',
    '.s0d-progress-meta{display:flex;justify-content:space-between;gap:10px;margin-top:7px;font-family:var(--font-mono);font-size:10px;line-height:1.4;letter-spacing:.04em;color:var(--ink3);}',
    '.s0d-card{display:flex;flex:1 1 auto;flex-direction:column;align-items:center;justify-content:center;min-height:300px;margin:18px 0 16px;padding:28px 22px;border:1px solid var(--line);border-top:3px solid var(--hg-volt);background:var(--card);text-align:center;}',
    '.s0d-kicker{display:block;font-family:var(--font-display);font-size:calc(10px * var(--fz));font-weight:700;line-height:1.4;letter-spacing:.16em;color:var(--ink3);}',
    '.s0d-card .s0d-kara.kara-box{width:100%;margin:20px 0 10px;padding:0;border:0;background:transparent;color:var(--ink);font-family:var(--font-jp);font-size:clamp(30px, 9vw, 46px);font-weight:600;line-height:1.55;letter-spacing:.05em;text-align:center;}',
    '.s0d-card .s0d-kara .mo{display:inline-block;padding:0 1px;}',
    '.s0d-reading{margin:0 0 6px;font-family:var(--font-jp);font-size:calc(12px * var(--fz));line-height:1.5;letter-spacing:.04em;color:var(--ink3);}',
    '.s0d-zh{margin:8px 0 24px;font-size:calc(14px * var(--fz));line-height:1.65;color:var(--ink2);}',
    '.s0d-audio{display:grid;grid-template-columns:1fr 1fr;gap:8px;width:100%;max-width:360px;}',
    '.s0d-audio .btn{width:100%;min-height:48px;font-size:calc(13px * var(--fz));}',
    '.s0d-cta-zone{flex:0 0 auto;width:100%;max-width:420px;margin:0 auto;}',
    '.btn.s0d-next{width:100%;min-height:56px;border:1px solid var(--hg-volt);background:var(--hg-volt);color:#141416;font-size:calc(16px * var(--fz));font-weight:800;line-height:1.2;letter-spacing:.03em;}',
    '.btn.s0d-next:active{background:var(--hg-volt);border-color:var(--hg-volt);color:#141416;opacity:.88;}',
    '.s0d-skip{display:block;min-height:28px;margin:10px auto 0;padding:4px 6px;border:0;background:transparent;color:var(--ink3);font-family:var(--font-mono);font-size:calc(10.5px * var(--fz));line-height:1.4;}',
    '.s0d-skip:active{color:var(--ink);}',
    '.s0d-complete{justify-content:center;align-items:center;text-align:center;}',
    '.s0d-complete-inner{display:flex;flex:1 1 auto;flex-direction:column;align-items:center;justify-content:center;width:100%;max-width:380px;margin:0 auto;}',
    '.s0d-complete-mark{display:inline-flex;align-items:center;justify-content:center;width:58px;height:58px;margin-bottom:20px;border:1px solid var(--green-border);background:var(--green-bg);color:var(--green);font-size:28px;font-weight:700;line-height:1;}',
    '.s0d-complete h1{margin:10px 0 8px;font-size:calc(26px * var(--fz));font-weight:700;line-height:1.3;color:var(--ink);}',
    '.s0d-complete p{max-width:300px;margin:0;font-size:calc(14px * var(--fz));line-height:1.65;color:var(--ink2);}',
    '.s0d-complete-meta{display:flex;flex-wrap:wrap;align-items:center;justify-content:center;gap:8px;margin-top:18px;font-family:var(--font-mono);font-size:10px;line-height:1.4;letter-spacing:.03em;color:var(--ink3);}',
    '.s0d-complete-meta span{padding:3px 7px;border:1px solid var(--line);background:var(--surface-soft);}',
    '.s0d-auto-note{margin-top:10px;font-family:var(--font-mono);font-size:10px;line-height:1.4;letter-spacing:.03em;color:var(--ink3);text-align:center;}',
    '@media(max-height:640px){.hm-path-track{margin:18px auto 14px;}.hm-focus-stage{padding:4px 0 10px;}.hm-focus-title{font-size:calc(21px * var(--fz));}.hm-focus-sub{line-height:1.55;}.s0d-card{min-height:240px;padding:20px 18px;}.s0d-card .s0d-kara.kara-box{font-size:clamp(26px, 8vw, 38px);margin:14px 0 8px;}.s0d-zh{margin-bottom:18px;}}',
    '@media(max-width:360px){.home.hm-home{padding-left:15px;padding-right:15px;}.hm-status-pill{padding:0 8px;font-size:calc(10.5px * var(--fz));}.hm-goal-pill{font-size:calc(9.5px * var(--fz));}.hm-path-item{flex-basis:50px;}.hm-focus-title{font-size:calc(22px * var(--fz));}.hm-goal-label{min-width:78px;}.s0d-screen{padding-left:15px;padding-right:15px;}.s0d-audio{grid-template-columns:1fr;}}',
    '@media(prefers-reduced-motion:reduce){.hm-path-node.current{animation:none;box-shadow:0 0 0 4px var(--hg-volt-bg, rgba(212, 225, 0, 0.14));}}'
  ].join('');

  function ensureScreensMicroStyles() {
    if (!global.document || !global.document.head) return;
    if (global.document.getElementById('yq-screens-micro-style')) return;
    var style = global.document.createElement('style');
    style.id = 'yq-screens-micro-style';
    style.type = 'text/css';
    style.appendChild(global.document.createTextNode(MICRO_CSS + '\n' + HOME_FOCUS_CSS));
    global.document.head.appendChild(style);
  }

  var DAILY_GOAL_KEY = 'yq_daily_goal_min';
  var STREAK_FREEZE_KEY = 'yq_streak_freeze_week';

  function microPad2(n) { return (n < 10 ? '0' : '') + n; }

  function microDateKey(d) {
    return d.getFullYear() + '-' + microPad2(d.getMonth() + 1) + '-' + microPad2(d.getDate());
  }

  function microWeekInfo() {
    var now = new Date();
    var today = microDateKey(now);
    var monday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    var day = monday.getDay();
    monday.setDate(monday.getDate() + (day === 0 ? -6 : 1 - day));
    var missed = 0;
    for (var i = 0; i < 7; i++) {
      var d = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + i);
      var key = microDateKey(d);
      if (key === today) break;
      if (!(state.stats && state.stats.days && state.stats.days[key] > 0)) missed++;
    }
    return { week: microDateKey(monday), missed: missed, today: today };
  }

  function readDailyGoalMin() {
    var value = 0;
    try { value = parseInt(localStorage.getItem(DAILY_GOAL_KEY), 10); } catch (e) { value = 0; }
    return (value === 6 || value === 12) ? value : 3;
  }

  function writeDailyGoalMin(value) {
    try { localStorage.setItem(DAILY_GOAL_KEY, String(value)); } catch (e) { /* storage full */ }
  }

  function readStreakFreeze() {
    try {
      var raw = localStorage.getItem(STREAK_FREEZE_KEY);
      if (!raw) return null;
      var obj = JSON.parse(raw);
      return obj && typeof obj === 'object' ? obj : null;
    } catch (e) {
      return null;
    }
  }

  function writeStreakFreeze(obj) {
    try { localStorage.setItem(STREAK_FREEZE_KEY, JSON.stringify(obj)); } catch (e) { /* storage full */ }
  }

  // A single missed day in the current Mon–Sun week is automatically frozen.
  // The previous streak is snapshotted before core can reset it to 1.
  function syncStreakFreeze() {
    var info = microWeekInfo();
    var stored = readStreakFreeze();
    var changed = false;
    if (!stored || stored.week !== info.week) {
      stored = { week: info.week, protected: false, prevStreak: 0, missed: info.missed };
      changed = true;
    }
    if (!stored.protected && info.missed <= 1) {
      var current = YQ.streak();
      if (current > (Number(stored.prevStreak) || 0)) {
        stored.prevStreak = current;
        changed = true;
      }
    }
    if (!stored.protected && info.missed === 1 &&
        (YQ.streak() > 0 || (Number(stored.prevStreak) || 0) > 0)) {
      stored.protected = true;
      stored.prevStreak = Math.max(YQ.streak(), Number(stored.prevStreak) || 0);
      stored.missed = info.missed;
      changed = true;
    }
    if (stored.protected) {
      var prev = Number(stored.prevStreak) || 0;
      if (YQ.streak() > prev) { stored.prevStreak = YQ.streak(); changed = true; }
      if (stored.missed !== info.missed) { stored.missed = info.missed; changed = true; }
    }
    if (changed) writeStreakFreeze(stored);
    return stored;
  }

  function displayStreak() {
    var freeze = syncStreakFreeze();
    var value = YQ.streak();
    if (freeze && freeze.protected) {
      var prev = Number(freeze.prevStreak) || 0;
      if (prev > value) value = prev;
    }
    return value;
  }

  var STEP_EST_MIN = {
    'lesson': 3,
    'words': 2,
    'quiz': 3,
    'review': 2,
    's0-kana': 3,
    's0-words': 2,
    's0-sentences': 2
  };

  function stepEstMinutes(step) {
    if (!step) return 3;
    var key = String(step.id || '');
    if (STEP_EST_MIN[key] != null) return STEP_EST_MIN[key];
    var kind = String(step.kind || '');
    if (STEP_EST_MIN[kind] != null) return STEP_EST_MIN[kind];
    if (key.indexOf('kana') >= 0) return 3;
    if (key.indexOf('word') >= 0) return 2;
    if (key.indexOf('quiz') >= 0 || key.indexOf('grammar') >= 0) return 3;
    if (key.indexOf('review') >= 0) return 2;
    return 3;
  }

  function dailyGoalStrip(plan) {
    var goalMin = readDailyGoalMin();
    var freeze = syncStreakFreeze();
    var streak = freeze && freeze.protected
      ? Math.max(YQ.streak(), Number(freeze.prevStreak) || 0)
      : YQ.streak();
    var steps = (plan && plan.steps) || [];
    var remaining = 0;
    for (var i = 0; i < steps.length; i++) if (!steps[i].done) remaining += stepEstMinutes(steps[i]);
    var protectedNow = !!(freeze && freeze.protected && freeze.missed === 1);
    var badge = '🛡️ 断签保护已开启' + (protectedNow ? ' · 🛡️ 已自动保护连胜' : '');
    var note = protectedNow
      ? '本周漏签 1 天，已用保护卡兜住，连胜继续累积。'
      : (freeze && freeze.protected
        ? '本周保护已使用，继续完成今日任务稳住连胜。'
        : '本周未使用保护卡 · 漏签 1 天自动兜底。');
    var pills = [
      { min: 3, label: '轻松 3分钟' },
      { min: 6, label: '标准 6分钟' },
      { min: 12, label: '冲刺 12分钟' }
    ].map(function (item) {
      var on = item.min === goalMin;
      return '<button type="button" class="hg-goal-pill' + (on ? ' on' : '') + '" data-act="setDailyGoalMin" data-v="' +
        item.min + '" aria-pressed="' + (on ? 'true' : 'false') + '">' + item.label + '</button>';
    }).join('');
    return '<div class="hg-goal-strip" data-guide="daily-goal-strip">' +
      '<div class="hg-goal-head">' +
        '<div><b>今日轻量目标</b><span>连续 ' + streak + ' 天 · ' + note + '</span></div>' +
        '<span class="hg-freeze-badge' + (protectedNow ? ' on' : '') + '">' + badge + '</span>' +
      '</div>' +
      '<div class="hg-goal-pills" role="group" aria-label="每日学习时长目标">' + pills + '</div>' +
      '<div class="hg-goal-meta"><span>今日剩余 ' + (remaining > 0 ? ('约 ' + remaining + ' 分钟') : '已清空') +
        '</span><span>目标 ' + goalMin + ' 分钟</span></div>' +
    '</div>';
  }

  // Pick fresh grammar questions, prioritising this week's wrong answers and
  // questions the user has never met in a recorded session.
  function microGrammarQuestions(level, count) {
    count = count || 5;
    var pool = D.questionsOfLevel(level);
    if (!pool.length) pool = D.questionsOfLevel('ALL');
    var wrongIds = {}, seenIds = {};
    (state.wrong || []).forEach(function (w) {
      if (w && w.id != null) wrongIds[String(w.id)] = 1;
    });
    (state.history || []).forEach(function (h) {
      (h.qids || []).forEach(function (id) {
        if (id != null) seenIds[String(id)] = 1;
      });
    });
    var weak = [], fresh = [], rest = [];
    pool.forEach(function (q) {
      if (!q || q.i == null) return;
      var key = String(q.i);
      if (wrongIds[key]) weak.push(q);
      else if (!seenIds[key]) fresh.push(q);
      else rest.push(q);
    });
    var out = YQ.sample(weak, count);
    if (out.length < count) out = out.concat(YQ.sample(fresh, count - out.length));
    if (out.length < count) out = out.concat(YQ.sample(rest, count - out.length));
    return out.slice(0, count);
  }

  function kanaLearnedStats(allKana) {
    var set = learnedKanaSet();
    var hira = 0, kata = 0;
    (allKana || []).forEach(function (p) {
      if (hasKana(set, p.hira)) hira++;
      if (hasKana(set, p.kata)) kata++;
    });
    return { hira: hira, kata: kata, done: hira + kata, total: (allKana || []).length * 2 };
  }

  function kanaNextGroup(allKana, limit) {
    var set = learnedKanaSet();
    var fresh = [], partial = [];
    (allKana || []).forEach(function (p) {
      var h = hasKana(set, p.hira);
      var k = hasKana(set, p.kata);
      if (!h && !k) fresh.push(p);
      else if (!h || !k) partial.push(p);
    });
    var list = fresh.concat(partial);
    if (!list.length) list = (allKana || []).slice();
    return list.slice(0, limit || 5);
  }

  function practiceMicroLevelValue() {
    if (/^N[1-5]$/.test(practiceMicroLevel)) return practiceMicroLevel;
    var info = currentStageInfo();
    var level = info && info.stage;
    if (!/^N[1-5]$/.test(level)) level = state.settings.level;
    if (!/^N[1-5]$/.test(level)) level = 'N5';
    return level;
  }

  function microWordLevelValue() {
    var info = activeStageInfo();
    var level = info && info.stage;
    if (level === 'S0') level = 'N5';
    if (!/^N[1-5]$/.test(level)) {
      level = state.settings.wordLevel || 'ALL';
      if (level !== 'ALL' && !/^N[1-5]$/.test(level)) level = 'ALL';
    }
    return level;
  }

  function isWordKnown(v) {
    if (!v || !v.w) return false;
    var key = v.w + '|' + (v.r || '');
    return !!(state.words.known && (state.words.known[key] || state.words.known[v.w]));
  }

  function microWordPool(level) {
    var pool = D.vocabOfLevel(level === 'ALL' ? 'ALL' : level);
    var unknown = [], known = [];
    pool.forEach(function (v) {
      if (!v || !v.w) return;
      if (isWordKnown(v)) known.push(v);
      else unknown.push(v);
    });
    return unknown.concat(known);
  }

  function pickMicroWords(level, count) {
    count = count || 5;
    var pool = microWordPool(level);
    if (!pool.length) pool = D.vocabOfLevel('ALL');
    var unknown = [], known = [];
    pool.forEach(function (v) {
      if (isWordKnown(v)) known.push(v);
      else unknown.push(v);
    });
    var out = YQ.sample(unknown, count);
    if (out.length < count) out = out.concat(YQ.sample(known, count - out.length));
    return out.slice(0, count);
  }

  // =====================================================================
  // 今日系统学习计划计算器（课程 1 节 + 今日 10 词 + 语法 5 题 + 遗忘复习）
  // =====================================================================
  var DAILY_LOG_KEY = 'yq_daily_done_v1';
  function loadDailyLog() {
    try {
      var obj = JSON.parse(localStorage.getItem(DAILY_LOG_KEY) || '{}') || {};
      if (obj.day !== YQ.todayKey()) return { day: YQ.todayKey(), words: false, quiz: false, sentences: false };
      return obj;
    } catch (e) {
      return { day: YQ.todayKey(), words: false, quiz: false, sentences: false };
    }
  }
  function markDailyFlag(field) {
    var log = loadDailyLog();
    log[field] = true;
    log.day = YQ.todayKey();
    try { localStorage.setItem(DAILY_LOG_KEY, JSON.stringify(log)); } catch (e) {}
  }
  function toggleDailyFlag(field) {
    var log = loadDailyLog();
    log[field] = !log[field];
    log.day = YQ.todayKey();
    try { localStorage.setItem(DAILY_LOG_KEY, JSON.stringify(log)); } catch (e) {}
    return !!log[field];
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
  // Stage-Adaptive Today's Plan (S0: 3 calm steps / N5-N1: 4 steps)
  // =====================================================================
  var S0_ROWS = [
    { label: 'あ行', hira: 'あいうえお', kata: 'アイウエオ' },
    { label: 'か行', hira: 'かきくけこ', kata: 'カキクケコ' },
    { label: 'さ行', hira: 'さしすせそ', kata: 'サシスセソ' },
    { label: 'た行', hira: 'たちつてと', kata: 'タチツテト' },
    { label: 'な行', hira: 'なにぬねの', kata: 'ナニヌネノ' },
    { label: 'は行', hira: 'はひふへほ', kata: 'ハヒフヘホ' },
    { label: 'ま行', hira: 'まみむめも', kata: 'マミムメモ' },
    { label: 'や行', hira: 'やゆよ', kata: 'ヤユヨ' },
    { label: 'ら行', hira: 'らりるれろ', kata: 'ラリルレロ' },
    { label: 'わ行', hira: 'わをん', kata: 'ワヲン' }
  ];

  var S0_SENTENCES = [
    { ja: 'おはよう。', hira: 'おはよう。', zh: '早上好' },
    { ja: 'ありがとう。', hira: 'ありがとう。', zh: '谢谢' },
    { ja: 'わたしは がくせい です。', hira: 'わたしは がくせい です。', zh: '我是学生。' }
  ];

  var STAGE_PLAN_CSS = [
    '.stage-plan-card{margin-top:12px;padding:12px 12px 13px;}',
    '.stage-plan-head{display:flex;align-items:flex-start;justify-content:space-between;gap:10px;margin-bottom:9px;}',
    '.stage-plan-kicker{display:block;font-family:var(--font-display);font-size:11.5px;font-weight:700;letter-spacing:.14em;color:var(--ink3);}',
    '.stage-plan-head h2{margin:3px 0 0;font-size:18px;font-weight:700;letter-spacing:.03em;color:var(--ink);}',
    '.stage-plan-meta{flex:none;font-family:var(--font-mono);font-size:12px;line-height:1.5;color:var(--ink3);text-align:right;}',
    '.daily-stage-banner{display:flex;flex-wrap:nowrap;align-items:center;justify-content:space-between;gap:10px;padding:9px 10px;background:var(--surface-soft);border:1px solid var(--line);border-left:3px solid var(--signal);margin-bottom:10px;}',
    '.daily-stage-banner b{display:block;font-size:13.5px;font-weight:700;letter-spacing:.02em;color:var(--ink);}',
    '.daily-stage-banner div > span{display:block;margin-top:2px;font-size:12.5px;line-height:1.55;color:var(--ink3);}',
    '.daily-stage-banner .daily-stage-count{flex:none;font-family:var(--font-display);font-size:16px;font-weight:700;letter-spacing:.02em;color:var(--ink);}',
    '.stage-steps{display:flex;flex-direction:column;gap:7px;}',
    '.stage-step{display:grid;grid-template-columns:26px minmax(0,1fr);gap:8px;padding:10px 9px;border:1px solid var(--line);background:var(--card);}',
    '.stage-step.next{border-color:var(--signal-border);border-left:3px solid var(--signal);background:var(--signal-tint);}',
    '.stage-step.done{border-left:3px solid var(--green);background:var(--green-bg);}',
    '.stage-step.locked{opacity:.66;background:var(--surface-soft);}',
    '.stage-step-no{font-family:var(--font-display);font-size:11px;font-weight:700;letter-spacing:.06em;color:var(--ink3);line-height:1.6;}',
    '.stage-step.next .stage-step-no{color:var(--gold);}',
    '.stage-step-main{min-width:0;}',
    '.stage-step-top{display:flex;align-items:flex-start;justify-content:space-between;gap:8px;}',
    '.stage-step-top b{font-size:13px;font-weight:700;line-height:1.35;letter-spacing:.02em;color:var(--ink);}',
    '.stage-step-top .badge{flex:none;margin-top:1px;}',
    '.stage-step-main p{margin:3px 0 0;font-size:10.5px;line-height:1.55;color:var(--ink3);}',
    '.stage-step-main .btn{margin-top:7px;}',
    '.stage-lock-hint{margin-top:6px;padding:6px 8px;background:var(--surface-soft);border:1px dashed var(--line-strong);font-size:10.5px;line-height:1.5;color:var(--ink3);}',
    '.stage-word-chips{display:flex;flex-wrap:wrap;gap:5px;margin-top:6px;}',
    '.stage-word-chip{padding:4px 7px;}',
    '.stage-word-chip b{font-size:13px;}',
    '.stage-word-chip span{font-size:10px;}',
    '.stage-sent-list{display:flex;flex-direction:column;gap:7px;margin-top:7px;}',
    '.stage-sent{padding:8px 9px;border:1px solid var(--line);background:var(--card);}',
    '.stage-sent-head{display:flex;align-items:baseline;gap:7px;margin-bottom:5px;}',
    '.stage-sent-no{font-family:var(--font-display);font-size:9px;font-weight:700;letter-spacing:.08em;color:var(--gold);}',
    '.stage-sent-zh{font-size:10.5px;color:var(--ink3);}',
    '.stage-sent .kara-box{margin:0;padding:6px 8px;font-size:14px;line-height:1.7;}',
    '.stage-sent-actions{display:flex;flex-wrap:wrap;align-items:center;gap:6px;margin-top:6px;}',
    '.stage-sent-actions .mini-speak{flex:none;}',
    '.stage-slow{padding:5px 7px!important;font-size:9.5px!important;white-space:nowrap;}',
    '.stage-done-toggle{margin-top:8px;width:100%;}',
    '.stage-done-toggle.on{background:var(--green-bg);border-color:var(--green-border);color:var(--green);}',
    '.quest-launch-box{position:sticky;bottom:calc(var(--nav-h) + 12px + env(safe-area-inset-bottom,0px));z-index:6;background:var(--card);}',
    '.quest-launch{display:flex;align-items:center;justify-content:center;width:100%;text-align:center;letter-spacing:.02em;}',
    '.quest-cleared{margin:0 0 7px;text-align:center;font-size:13px;line-height:1.5;color:var(--ink2);}',
    '.qc-sent-list{display:flex;flex-direction:column;gap:8px;margin-top:8px;}',
    '.qc-sent{padding:9px;border:1px solid var(--line);background:var(--card);}',
    '.qc-sent.done{border-color:var(--green-border);background:var(--green-bg);}',
    '.qc-sent-head{display:flex;align-items:baseline;gap:7px;margin-bottom:5px;}',
    '.qc-sent-no{display:inline-flex;align-items:center;justify-content:center;width:22px;height:22px;background:var(--ink);color:var(--card);font-family:var(--font-display);font-size:12px;font-weight:700;}',
    '.qc-sent-zh{font-size:calc(13px * var(--fz));color:var(--ink3);}',
    '.qc-sent .kara-box{margin:0;padding:8px 9px;font-size:calc(18px * var(--fz));line-height:1.8;}',
    '.qc-sent-actions{display:flex;flex-wrap:wrap;align-items:center;gap:6px;margin-top:7px;}',
    '.qc-sent-actions .btn{flex:1 1 auto;min-height:40px;white-space:nowrap;}',
    '.qc-act-btn{width:100%;}',
    '.qc-sent-check{font-weight:700;}',
    '.qc-sent-check.on{background:var(--green-bg)!important;border-color:var(--green-border)!important;color:var(--green)!important;}',
    '.qc-word-speak{font-size:12px!important;opacity:.7;}',
    '.fz-seg{margin-top:8px;}',
    '@media(max-width:360px){.stage-step{grid-template-columns:22px minmax(0,1fr);padding:9px 8px;}.stage-plan-meta{display:none;}.qc-top{flex-direction:column;}.qc-stamp{align-self:flex-start;}}'
  ].join('');

  function ensureStagePlanStyles() {
    if (!global.document || !global.document.head) return;
    if (global.document.getElementById('yq-stage-plan-style')) return;
    var style = global.document.createElement('style');
    style.id = 'yq-stage-plan-style';
    style.appendChild(global.document.createTextNode(STAGE_PLAN_CSS));
    global.document.head.appendChild(style);
  }

  function hasKana(set, ch) {
    if (!set) return false;
    if (typeof set.has === 'function') return !!set.has(ch);
    return !!set[ch];
  }

  function learnedKanaSet() {
    var P = YQ.Progress;
    if (P && typeof P.getLearnedKanaSet === 'function') {
      try { return P.getLearnedKanaSet(); } catch (e) {}
    }
    var K = YQ.KanaDrills;
    if (K && typeof K.getLearnedChars === 'function') {
      try {
        var arr = K.getLearnedChars() || [];
        var map = {};
        arr.forEach(function (ch) { map[ch] = true; });
        return { has: function (ch) { return !!map[ch]; }, size: arr.length };
      } catch (e2) {}
    }
    return { has: function () { return false; }, size: 0 };
  }

  function s0RowState() {
    var set = learnedKanaSet();
    var doneRows = [];
    var seenChars = {};
    var learnedCount = 0;
    for (var i = 0; i < S0_ROWS.length; i++) {
      var row = S0_ROWS[i];
      var all = String(row.hira) + String(row.kata);
      var done = all.length > 0;
      for (var c = 0; c < all.length; c++) {
        var ch = all.charAt(c);
        if (seenChars[ch]) continue;
        seenChars[ch] = 1;
        if (hasKana(set, ch)) learnedCount++;
        else done = false;
      }
      doneRows.push(done);
    }
    var first = 0;
    while (first < doneRows.length && doneRows[first]) first++;
    if (first >= S0_ROWS.length) first = S0_ROWS.length - 1;
    return { set: set, doneRows: doneRows, firstIndex: first, learnedCount: learnedCount };
  }

  function activeStageInfo() {
    var snap = null;
    var P = YQ.Progress;
    if (P && typeof P.getSnapshot === 'function') {
      try { snap = P.getSnapshot(); } catch (e) {}
    }
    var stage = (snap && snap.activeStage) || state.settings.level || 'N5';
    var known = false;
    for (var i = 0; i < STAGES.length; i++) if (STAGES[i].id === stage) known = true;
    if (!known) stage = 'N5';
    return { stage: stage, label: (snap && snap.stageLabel) || stageLabel(stage), snap: snap };
  }

  function stagePlanMeta() {
    return '连续 ' + displayStreak() + ' 天 · 今日 ' + YQ.todayCount() + ' 题';
  }

  function finishStagePlan(stage, label, steps, note) {
    var doneCount = 0;
    var current = null;
    for (var i = 0; i < steps.length; i++) if (steps[i].done) doneCount++;
    for (var j = 0; j < steps.length; j++) {
      if (!steps[j].done && !steps[j].locked) { current = steps[j]; break; }
    }
    for (var k = 0; k < steps.length; k++) steps[k].current = steps[k] === current;
    return {
      stage: stage,
      stageLabel: label,
      summary: (note ? note + ' · ' : '') + doneCount + ' / ' + steps.length + ' 步完成',
      steps: steps,
      doneSteps: doneCount,
      totalSteps: steps.length
    };
  }

  function buildStagePlanFallback() {
    var info = activeStageInfo();

    if (info.stage === 'S0') {
      var rows = s0RowState();
      var log = loadDailyLog();
      var learned = rows.learnedCount;
      var bridgeDone = learned >= 5;
      var wordsDone = !!log.words;
      var sentencesDone = !!log.sentences;
      var words = [];
      if (bridgeDone) {
        if (YQ.Progress && typeof YQ.Progress.getUnlockedWords === 'function') {
          try { words = YQ.Progress.getUnlockedWords(5) || []; } catch (e) {}
        }
        if (!words.length) {
          // Progress unavailable: fall back to the normal daily word preview.
          if (!(YQ.Progress && typeof YQ.Progress.getUnlockedWords === 'function')) {
            var dp = buildDailyPlan();
            words = (dp.words || []).slice(0, 5);
          }
        }
      }
      var row = S0_ROWS[rows.firstIndex] || S0_ROWS[0];
      var rowSeq = [];
      for (var c = 0; c < row.hira.length; c++) {
        rowSeq.push(row.hira.charAt(c) + ' ⇄ ' + (row.kata.charAt(c) || ''));
      }
      var steps = [
        {
          id: 's0-kana', kind: 'sync', no: '01',
          title: bridgeDone ? '平片同步练 · 继续补齐片假名' : ('平片同步练 · 先认 ' + row.label + ' 假名'),
          subtitle: bridgeDone
            ? '已学 ' + learned + ' 个假名 · 下一行继续补齐片假名。'
            : rowSeq.join(' → '),
          done: bridgeDone, locked: false,
          cta: bridgeDone ? '再练一轮' : '开始 12 题同步练'
        },
        {
          id: 's0-words', kind: 'tiles', no: '02',
          title: '用刚学会的假名拼 5 个词',
          subtitle: !bridgeDone
            ? '先完成 01，解锁你的第一批真实单词。'
            : (words.length ? '点词听音，再进字块拼词。' : '词库正在准备，先去词库看看。'),
          done: wordsDone, locked: !bridgeDone && !wordsDone,
          cta: wordsDone ? '再拼一轮' : (bridgeDone ? '开始拼词' : '完成 01 解锁'),
          words: bridgeDone ? words : []
        },
        {
          id: 's0-sentences', kind: 'sentences', no: '03',
          title: '跟读 3 句超短日常语',
          subtitle: '先听一遍，再用 0.72× 慢速跟读；完成就打勾。',
          done: sentencesDone, locked: false,
          cta: sentencesDone ? '再跟读一遍' : '听第一句',
          sentences: S0_SENTENCES
        }
      ];
      return finishStagePlan('S0', info.label, steps, '已学 ' + learned + ' 个假名');
    }

    // N5-N1: four calm steps, all driven by the existing daily plan.
    var d = buildDailyPlan();
    var lessonTitle = d.lesson ? (d.lesson.lv + ' · ' + d.lesson.t) : '本阶段课程已全部完成';
    var reviewDone = !!d.reviewDone || d.due === 0;
    var steps2 = [
      {
        id: 'lesson', kind: 'lesson', no: '01',
        title: '今日课程', subtitle: lessonTitle,
        done: !!d.lessonDone, locked: false,
        cta: d.lessonDone ? '再看一遍' : '去上课'
      },
      {
        id: 'words', kind: 'words', no: '02',
        title: '今日 10 词',
        subtitle: d.words.length ? ('从 ' + d.level + ' 新词开始，点击可发音。') : '当前级别暂无新词。',
        done: !!d.wordsDone || !d.words.length, locked: false,
        cta: (d.wordsDone || !d.words.length) ? '再背一遍' : '10 词速记',
        words: d.words
      },
      {
        id: 'quiz', kind: 'quiz', no: '03',
        title: '语法 5 题', subtitle: '只做当前阶段的 5 道轻量题，不堆量。',
        done: !!d.quizDone, locked: false,
        cta: d.quizDone ? '再练 5 题' : '开始 5 题'
      },
      {
        id: 'review', kind: 'review', no: '04',
        title: '遗忘复习',
        subtitle: d.due > 0 ? ('有 ' + d.due + ' 张卡片到期，趁热清掉。') : '今天没有到期卡片，复习已清空。',
        done: reviewDone, locked: false,
        cta: d.due > 0 ? '进入复习' : '查看复习'
      }
    ];
    return finishStagePlan(info.stage, info.label, steps2, info.stage + ' 今日轻量计划');
  }

  function normalizeStagePlan(raw) {
    var src = raw && raw.steps ? raw.steps : [];
    var steps = src.map(function (s, i) {
      s = s || {};
      var status = String(s.status || '').toLowerCase();
      var done = !!(s.done || s.completed || status === 'done' || status === 'completed' || status === '已完成');
      var locked = !!(s.locked || s.lock || status === 'locked' || status === '待解锁');
      var id = s.id || s.stepId || s.key || ('step-' + i);
      return {
        id: String(id),
        kind: s.kind || s.action || '',
        no: s.no || ('0' + (i + 1)).slice(-2),
        title: s.title || s.name || s.label || '',
        subtitle: s.subtitle || s.sub || s.reason || s.desc || s.text || '',
        done: done, locked: locked,
        current: !!(s.current || s.next || status === 'next' || status === '下一步'),
        cta: s.cta || s.button || s.ctaLabel || (done ? '再练一次' : '开始'),
        cur: typeof s.cur === 'number' ? s.cur : (done ? 1 : 0),
        max: typeof s.max === 'number' && s.max > 0 ? s.max : 1,
        unit: s.unit || '',
        reward: s.reward || '',
        sentDoneMap: s.sentDoneMap || {},
        words: s.words || [],
        sentences: s.sentences || [],
        source: s
      };
    });
    var doneSteps = 0;
    for (var i = 0; i < steps.length; i++) if (steps[i].done) doneSteps++;
    var current = null;
    for (var j = 0; j < steps.length; j++) {
      if (!steps[j].done && !steps[j].locked) { current = steps[j]; break; }
    }
    for (var k = 0; k < steps.length; k++) steps[k].current = steps[k] === current;
    var label = raw.stageLabel || stageLabel(raw.stage || raw.activeStage || '');
    return {
      stage: raw.stage || raw.activeStage || '',
      stageLabel: label,
      summary: typeof raw.summary === 'string' ? raw.summary : (doneSteps + ' / ' + steps.length + ' 步完成'),
      steps: steps,
      doneSteps: doneSteps,
      totalSteps: steps.length
    };
  }

  // Prefer the dedicated Progress API; fall back to buildDailyPlan() cleanly.
  function stagePlan() {
    var P = YQ.Progress;
    if (P && typeof P.getStagePlan === 'function') {
      try {
        var raw = P.getStagePlan();
        if (raw && raw.steps && raw.steps.length) return normalizeStagePlan(raw);
      } catch (e) {}
    }
    return buildStagePlanFallback();
  }

  // =====================================================================
  // /home spatial hierarchy helpers
  // =====================================================================
  var HOME_STAGE_NAMES = {
    S0: '零基础',
    N5: '入门',
    N4: '进阶',
    N3: '中级',
    N2: '高级',
    N1: '精通'
  };

  function homeStageInfo(plan) {
    var stage = plan && plan.stage ? String(plan.stage) : '';
    if (!/^(S0|N[1-5])$/.test(stage)) {
      var info = activeStageInfo();
      stage = info && info.stage ? String(info.stage) : 'S0';
    }
    return { code: stage, name: HOME_STAGE_NAMES[stage] || stageLabel(stage) };
  }

  function homeSteps(plan) {
    return plan && plan.steps ? plan.steps : [];
  }

  function homeCurrentStep(plan) {
    var steps = homeSteps(plan);
    for (var i = 0; i < steps.length; i++) {
      var step = steps[i];
      if (step && !step.done && !step.locked) return step;
    }
    return null;
  }

  function homeDoneCount(plan) {
    var steps = homeSteps(plan);
    var counted = 0;
    for (var i = 0; i < steps.length; i++) if (steps[i] && steps[i].done) counted++;
    var declared = plan && typeof plan.doneSteps === 'number' ? plan.doneSteps : 0;
    return Math.max(counted, declared);
  }

  function homeTotalSteps(plan) {
    var steps = homeSteps(plan);
    var declared = plan && typeof plan.totalSteps === 'number' ? plan.totalSteps : 0;
    return Math.max(steps.length, declared);
  }

  function homeStepNo(step, index) {
    var no = step && step.no != null ? String(step.no) : '';
    if (!no) no = (index + 1 < 10 ? '0' : '') + (index + 1);
    return no;
  }

  function homeStepLabel(step, index, stage) {
    var labels = stage === 'S0'
      ? ['五十音', '拼真词', '短句跟读']
      : ['主线课', '核心词', '语法题', '遗忘复习'];
    return labels[index] || homeStepNo(step, index);
  }

  function homeStepTitle(step, plan) {
    if (!step) return '开始今天的学习';
    var id = String(step.id || '');
    var stage = homeStageInfo(plan).code;
    if (id === 's0-kana') return '认记 5 组平/片假名';
    if (id === 's0-words') return '用已学假名拼 5 个真词';
    if (id === 's0-sentences') return '开口慢速跟读 3 句短句';
    if (id === 'lesson' || /-lesson$/.test(id)) return '学完今日主线课';
    if (id === 'words' || /-words$/.test(id)) return '攻克 ' + stage + ' 核心词汇';
    if (id === 'quiz' || /-grammar$/.test(id)) return '3 分钟语法微刷';
    if (id === 'review' || /-review$/.test(id)) return '清掉到期复习卡';
    return String(step.title || '开始今天的学习');
  }

  function homeStepSubtitle(step, plan) {
    if (!step) return '';
    var id = String(step.id || '');
    var min = stepEstMinutes(step);
    var max = typeof step.max === 'number' && step.max > 0 ? step.max : 1;
    if (id === 's0-kana') {
      var row = String(step.subtitle || '').match(/当前\s*([^：:]+)[：:]\s*(.+)$/);
      if (row) return '当前 ' + row[1].trim() + ' · 5 组平/片假名，先认后写。';
      return '按行推进，先认后写，约 ' + min + ' 分钟。';
    }
    if (id === 's0-words') {
      var wordCount = step.words && step.words.length ? step.words.length : 5;
      return '已解锁 ' + wordCount + ' 个可拼真词，先听音再拼写。';
    }
    if (id === 's0-sentences') {
      return '先听标准音，再用 0.72× 慢速跟读，3 句就通关。';
    }
    if (id === 'lesson' || /-lesson$/.test(id)) {
      var lessonName = String(step.title || '').match(/《([^》]+)》/);
      if (lessonName) return '《' + lessonName[1] + '》＋ 本课例句，学完自动解锁词句。';
      return '学完这一课，本课词汇和语法会自动解锁。';
    }
    if (id === 'words' || /-words$/.test(id)) {
      var wordMax = max;
      if (step.words && step.words.length > wordMax) wordMax = step.words.length;
      if (wordMax < 5) wordMax = 5;
      return '先认后拼，' + wordMax + ' 个' + (step.unit || '词') + '一组，约 ' + min + ' 分钟。';
    }
    if (id === 'quiz' || /-grammar$/.test(id)) {
      var questionMax = max > 1 ? max : 5;
      return '只做当前阶段的轻量题，' + questionMax + ' 题一组，不堆量。';
    }
    if (id === 'review' || /-review$/.test(id)) {
      var reviewSub = String(step.subtitle || '');
      if (reviewSub) return reviewSub;
      return '按 FSRS 到期顺序，把今天的词和语法钉牢。';
    }
    var raw = String(step.subtitle || '');
    if (raw.length > 52) raw = raw.slice(0, 50) + '…';
    return raw || ('一步一个脚印，约 ' + min + ' 分钟。');
  }

  function homeStatusBar(plan) {
    var stage = homeStageInfo(plan);
    var goalMin = readDailyGoalMin();
    return '<header class="hm-status-bar">' +
      '<button type="button" class="hm-status-pill hm-stage-pill" data-act="openStagePicker" aria-label="切换学习阶段">' +
        '<span class="hm-stage-code">' + esc(stage.code) + '</span>' +
        '<span class="hm-stage-dot" aria-hidden="true">·</span>' +
        '<span class="hm-stage-name">' + esc(stage.name) + '</span>' +
        '<span class="hm-caret" aria-hidden="true">▾</span>' +
      '</button>' +
      '<button type="button" class="hm-status-pill hm-goal-pill" data-act="openGoalSheet" aria-label="每日目标和连续天数">' +
        '<span class="hm-fire" aria-hidden="true">🔥</span>' +
        '<span>连续 ' + displayStreak() + ' 天 · 目标 ' + goalMin + 'm</span>' +
      '</button>' +
    '</header>';
  }

  function homePathTrack(plan) {
    var steps = homeSteps(plan);
    var stage = homeStageInfo(plan).code;
    var html = '';
    var previousDone = false;
    var pickedCurrent = false;
    for (var i = 0; i < steps.length; i++) {
      var step = steps[i] || {};
      var done = !!step.done;
      var current = false;
      if (!done && !step.locked && !pickedCurrent) {
        current = true;
        pickedCurrent = true;
      }
      var status = done ? 'done' : (step.locked ? 'locked' : (current ? 'current' : 'future'));
      if (i > 0) {
        html += '<span class="hm-path-line' + ((previousDone && (done || current)) ? ' done' : '') +
          '" aria-hidden="true"></span>';
      }
      var no = homeStepNo(step, i);
      var label = homeStepLabel(step, i, stage);
      var node;
      if (done) {
        node = '<button type="button" class="hm-path-node done" data-act="openStepReview" data-step-id="' +
          esc(step.id || '') + '" aria-label="第 ' + esc(no) + ' 步 ' + esc(label) + '，已完成，点击查看">✓</button>';
      } else {
        node = '<span class="hm-path-node ' + status + '"' +
          (current ? ' aria-current="step"' : '') + '>' + esc(no) + '</span>';
      }
      html += '<div class="hm-path-item ' + status + '">' + node +
        '<span class="hm-path-label">' + esc(label) + '</span></div>';
      previousDone = done;
    }
    return '<nav class="hm-path-track" aria-label="今日学习路径">' + html + '</nav>';
  }

  function homeFocusStage(plan) {
    var current = homeCurrentStep(plan);
    var total = homeTotalSteps(plan);
    var done = homeDoneCount(plan);
    if (current) {
      var min = stepEstMinutes(current);
      return '<section class="hm-focus-stage" data-guide="daily-plan">' +
        '<div class="hm-focus-inner">' +
          '<span class="hm-eyebrow">NEXT MISSION · 约 ' + min + ' 分钟</span>' +
          '<h1 class="hm-focus-title">' + esc(homeStepTitle(current, plan)) + '</h1>' +
          '<p class="hm-focus-sub">' + esc(homeStepSubtitle(current, plan)) + '</p>' +
        '</div>' +
      '</section>';
    }
    if (total > 0 && done >= total) {
      return '<section class="hm-focus-stage" data-guide="daily-plan">' +
        '<div class="hm-focus-inner">' +
          '<span class="hm-eyebrow">ALL CLEAR · 今日 ' + done + '/' + total + '</span>' +
          '<h1 class="hm-focus-title">🎉 今日通关完成！</h1>' +
          '<p class="hm-focus-sub">步子不大，但今天没有断。明天继续。</p>' +
        '</div>' +
      '</section>';
    }
    var lockedStep = null;
    var steps = homeSteps(plan);
    for (var i = 0; i < steps.length; i++) {
      if (steps[i] && steps[i].locked) { lockedStep = steps[i]; break; }
    }
    if (lockedStep) {
      return '<section class="hm-focus-stage" data-guide="daily-plan">' +
        '<div class="hm-focus-inner">' +
          '<span class="hm-eyebrow">NEXT MISSION · 等待解锁</span>' +
          '<h1 class="hm-focus-title">先完成前一步</h1>' +
          '<p class="hm-focus-sub">完成上一步后，这一项会自动解锁。</p>' +
        '</div>' +
      '</section>';
    }
    return '<section class="hm-focus-stage" data-guide="daily-plan">' +
      '<div class="hm-focus-inner">' +
        '<span class="hm-eyebrow">TODAY · READY</span>' +
        '<h1 class="hm-focus-title">今天没有待办</h1>' +
        '<p class="hm-focus-sub">可以自由加练，或先休息一下。</p>' +
      '</div>' +
    '</section>';
  }

  function homePrimaryAction(plan) {
    var steps = homeSteps(plan);
    var current = homeCurrentStep(plan);
    if (current) {
      var min = stepEstMinutes(current);
      var cur = typeof current.cur === 'number' ? current.cur : 0;
      var label = cur > 0 ? ('▶ 继续学习 · 约 ' + min + ' 分钟') : '▶ 开始学习';
      return '<button type="button" class="btn hm-main-cta" data-act="runStageStep" data-step-id="' +
        esc(current.id || '') + '" data-guide="daily-next">' + label + '</button>';
    }
    var done = homeDoneCount(plan);
    var total = homeTotalSteps(plan);
    if (steps.length && done >= total) {
      return '<button type="button" class="btn hm-main-cta" data-act="homeExtraDrill">▶ 再来一局微刷</button>';
    }
    if (steps.length) {
      return '<button type="button" class="btn hm-main-cta" disabled>等待解锁</button>';
    }
    return '<button type="button" class="btn hm-main-cta" data-act="goto" data-to="/learn">▶ 开始学习</button>';
  }

  function homeProgressLink(plan) {
    var done = homeDoneCount(plan);
    var total = homeTotalSteps(plan);
    var text = total > 0
      ? '查看今日完整进度 (' + done + '/' + total + ') ▸'
      : '查看今日完整进度 ▸';
    return '<button type="button" class="hm-progress-link" data-act="openHomeProgress">' + text + '</button>';
  }

  // =====================================================================
  // Calm /home sheets (goal · progress · completed-step review)
  // =====================================================================
  function goalSheetNote(freeze, protectedNow) {
    if (freeze && freeze.protected) {
      return protectedNow
        ? '本周漏签 1 天已自动兜住，连胜继续累积。'
        : '本周保护已使用，继续完成今日任务稳住连胜。';
    }
    return '本周漏签 1 天会自动兜底，连胜不会断。';
  }

  function openGoalSheet() {
    var goalMin = readDailyGoalMin();
    var freeze = syncStreakFreeze();
    var protectedNow = !!(freeze && freeze.protected && freeze.missed === 1);
    var options = [
      { min: 3, name: '轻松', desc: '每天一小口，先稳住连续节奏。' },
      { min: 6, name: '标准', desc: '课程、单词、语法各推进一小步。' },
      { min: 12, name: '冲刺', desc: '多清一轮复习，把记忆钉得更牢。' }
    ].map(function (item) {
      var on = item.min === goalMin;
      return '<button type="button" class="hm-goal-opt' + (on ? ' on' : '') +
        '" data-act="setDailyGoalMin" data-v="' + item.min + '" aria-pressed="' + (on ? 'true' : 'false') + '">' +
        '<span class="hm-goal-label"><b>' + item.name + ' ' + item.min + '分钟</b>' +
          '<em>' + (on ? '当前目标' : '点此切换') + '</em></span>' +
        '<span class="hm-goal-desc">' + item.desc + '</span>' +
        '<span class="hm-goal-check" aria-hidden="true">' + (on ? '✓' : '') + '</span>' +
      '</button>';
    }).join('');
    YQ.openSheet(
      '<div class="hm-sheet">' +
        '<div class="hm-sheet-kicker">DAILY GOAL // 每日目标</div>' +
        '<div class="hm-sheet-title">今天学多久？</div>' +
        '<p class="hm-sheet-sub">轻一点也没关系，连续 ' + displayStreak() + ' 天更重要。</p>' +
        '<div class="hm-goal-options">' + options + '</div>' +
        '<div class="hm-freeze-row' + (protectedNow ? ' on' : '') + '">' +
          '<b>🛡️ 断签保护已开启</b>' +
          '<span>' + goalSheetNote(freeze, protectedNow) + '</span>' +
        '</div>' +
        '<button type="button" class="btn ghost wide hm-sheet-close" data-act="closeSheet">收起</button>' +
      '</div>',
      { tall: false }
    );
  }

  function homeProgressSheet() {
    var plan = stagePlan();
    var steps = homeSteps(plan);
    var done = homeDoneCount(plan);
    var total = homeTotalSteps(plan);
    var stage = homeStageInfo(plan);
    var pickedCurrent = false;
    var rows = steps.map(function (step, i) {
      if (!step) return '';
      var isDone = !!step.done;
      var isCurrent = false;
      if (!isDone && !step.locked && !pickedCurrent) {
        isCurrent = true;
        pickedCurrent = true;
      }
      var status = isDone ? 'done' : (step.locked ? 'locked' : (isCurrent ? 'current' : 'todo'));
      var stamp = isDone ? '已完成' : (step.locked ? '待解锁' : (isCurrent ? '当前' : '待完成'));
      var act = isDone ? 'openStepReview' : 'runStageStep';
      return '<button type="button" class="hm-sheet-step ' + status + '" data-act="' + act +
        '" data-step-id="' + esc(step.id || '') + '">' +
        '<span class="hm-sheet-no">' + (isDone ? '✓' : esc(homeStepNo(step, i))) + '</span>' +
        '<span class="hm-sheet-main"><b>' + esc(homeStepTitle(step, plan)) + '</b>' +
          '<em>' + esc(homeStepSubtitle(step, plan)) + '</em></span>' +
        '<span class="hm-sheet-stamp">' + stamp + '</span>' +
      '</button>';
    }).join('');
    YQ.openSheet(
      '<div class="hm-sheet">' +
        '<div class="hm-sheet-kicker">TODAY // 今日进度</div>' +
        '<div class="hm-sheet-title">' + (total > 0 ? (done + ' / ' + total + ' 步完成') : '今天没有待办') + '</div>' +
        '<p class="hm-sheet-sub">' + esc(stage.code + ' · ' + stage.name) + ' · ' +
          (total > 0 && done >= total ? '今天已经通关。' : '一次只做下一步，不用一次看完。') + '</p>' +
        '<div class="hm-sheet-steps">' + rows + '</div>' +
        '<button type="button" class="btn ghost wide hm-sheet-close" data-act="closeSheet">收起</button>' +
      '</div>',
      { tall: true }
    );
  }

  function openStepReviewSheet(stepId) {
    var plan = stagePlan();
    var steps = homeSteps(plan);
    var step = null;
    var index = 0;
    for (var i = 0; i < steps.length; i++) {
      if (String(steps[i].id) === String(stepId)) { step = steps[i]; index = i; break; }
    }
    if (!step || !step.done) return;
    YQ.openSheet(
      '<div class="hm-sheet">' +
        '<div class="hm-sheet-kicker">STEP ' + esc(homeStepNo(step, index)) + ' // 已完成</div>' +
        '<div class="hm-sheet-title">' + esc(homeStepTitle(step, plan)) + '</div>' +
        '<p class="hm-sheet-sub">' + esc(homeStepSubtitle(step, plan)) + '</p>' +
        '<div class="hm-sheet-steps"><div class="hm-sheet-step done">' +
          '<span class="hm-sheet-no">✓</span>' +
          '<span class="hm-sheet-main"><b>今日已记录</b><em>约 ' + stepEstMinutes(step) + ' 分钟 · 想复习可以再练一遍</em></span>' +
        '</div></div>' +
        '<button type="button" class="btn primary wide" data-act="runStageStep" data-step-id="' +
          esc(step.id || '') + '">再练一遍 →</button>' +
        '<button type="button" class="btn ghost wide mt8" data-act="closeSheet">返回</button>' +
      '</div>',
      { tall: false }
    );
  }

  // =====================================================================
  // Immersive S0 sentence drill (/s0-sentences)
  // =====================================================================
  function sentenceReading(s) {
    if (typeof s === 'string') return '';
    return (s && (s.hira || s.rd || s.reading || s.r)) || '';
  }

  function s0DrillSentences() {
    var plan = stagePlan();
    var steps = homeSteps(plan);
    var source = [];
    for (var i = 0; i < steps.length; i++) {
      if (String(steps[i].id) === 's0-sentences' && steps[i].sentences && steps[i].sentences.length) {
        source = steps[i].sentences;
        break;
      }
    }
    var out = [];
    var seen = {};
    function add(s) {
      var ja = sentenceJa(s);
      if (!ja || seen[ja] || out.length >= 3) return;
      seen[ja] = 1;
      out.push(s);
    }
    for (var j = 0; j < source.length; j++) add(source[j]);
    for (var k = 0; k < S0_SENTENCES.length; k++) add(S0_SENTENCES[k]);
    return out.slice(0, 3);
  }

  function startS0SentenceDrill() {
    s0Drill.index = 0;
    s0Drill.done = false;
    if (s0Drill.timer) {
      clearTimeout(s0Drill.timer);
      s0Drill.timer = null;
    }
    YQ.go('/s0-sentences');
  }

  function scheduleS0DrillReturn() {
    if (s0Drill.timer) return;
    s0Drill.timer = setTimeout(function () {
      s0Drill.timer = null;
      var cur = YQ.current ? YQ.current() : null;
      if (cur && cur.name === '/s0-sentences') YQ.go('/home', true);
    }, 2800);
  }

  function markAllS0SentencesDone() {
    markDailyFlag('sentences');
    var P = YQ.Progress;
    if (P && typeof P.toggleS0Sentence === 'function') {
      var plan = stagePlan();
      var steps = homeSteps(plan);
      var step = null;
      for (var i = 0; i < steps.length; i++) {
        if (String(steps[i].id) === 's0-sentences') { step = steps[i]; break; }
      }
      var map = (step && step.sentDoneMap) || {};
      for (var j = 0; j < 3; j++) {
        if (!map[String(j)]) {
          try { P.toggleS0Sentence(j); } catch (e) { /* keep local flag */ }
        }
      }
      if (typeof P.pulseGain === 'function') {
        try { P.pulseGain('lesson', { note: '跟读 3/3' }); } catch (e2) {}
      }
    }
  }

  function s0SentenceDrillScreen() {
    ensureScreensMicroStyles();
    var list = s0DrillSentences();
    var total = list.length;
    if (!total) {
      return {
        immersive: true,
        html: '<div class="s0d-screen"><div class="s0d-card">' +
          '<span class="s0d-kicker">SENTENCES // 跟读</span>' +
          '<h1 class="hm-focus-title">短句还在准备</h1>' +
          '<p class="s0d-zh">先回首页继续今天的其他任务。</p>' +
          '<button type="button" class="btn s0d-next" data-act="s0DrillExit">回到首页 →</button>' +
        '</div></div>'
      };
    }

    if (s0Drill.done) {
      return {
        immersive: true,
        html: '<div class="s0d-screen s0d-complete">' +
          '<div class="s0d-complete-inner">' +
            '<span class="s0d-kicker">SESSION CLEAR // 跟读通关</span>' +
            '<span class="s0d-complete-mark" aria-hidden="true">✓</span>' +
            '<h1>3 句已收下</h1>' +
            '<p>今天的开口任务完成，回首页继续保持节奏。</p>' +
            '<div class="s0d-complete-meta"><span>3 句</span><span>约 2 分钟</span><span>已记录 ✓</span></div>' +
          '</div>' +
          '<div class="s0d-cta-zone">' +
            '<button type="button" class="btn s0d-next" data-act="s0DrillHome">回到首页 →</button>' +
            '<div class="s0d-auto-note">约 3 秒后自动返回首页</div>' +
          '</div>' +
        '</div>',
        after: scheduleS0DrillReturn
      };
    }

    var index = Math.max(0, Math.min(total - 1, s0Drill.index));
    var s = list[index];
    var ja = sentenceJa(s);
    var zh = sentenceZh(s);
    var reading = sentenceReading(s);
    var segments = '';
    for (var seg = 0; seg < total; seg++) {
      segments += '<i class="' + (seg < index ? 'done' : (seg === index ? 'on' : '')) + '"></i>';
    }
    var last = index >= total - 1;
    return {
      immersive: true,
      html: '<div class="s0d-screen">' +
        '<header class="s0d-top">' +
          '<button type="button" class="s0d-exit" data-act="s0DrillExit" aria-label="退出跟读">✕</button>' +
          '<span class="s0d-top-label">S0 // 开口跟读</span>' +
          '<span class="s0d-count">' + (index + 1) + ' / ' + total + '</span>' +
        '</header>' +
        '<div class="s0d-progress">' +
          '<div class="s0d-segbar" role="progressbar" aria-label="第 ' + (index + 1) + ' / ' + total +
            ' 句" aria-valuemin="1" aria-valuemax="' + total + '" aria-valuenow="' + (index + 1) + '">' +
            segments + '</div>' +
          '<div class="s0d-progress-meta"><span>1 句一屏 · 慢慢来</span><span>约 ' +
            stepEstMinutes({ id: 's0-sentences', kind: 'sentences' }) + ' 分钟</span></div>' +
        '</div>' +
        '<section class="s0d-card" aria-label="跟读句子">' +
          '<span class="s0d-kicker">SENTENCE ' + homeStepNo({ no: '' }, index) + '</span>' +
          '<div class="s0d-kara kara-box" id="s0d-kara" data-kara="1" lang="ja">' + karaokeHtmlFor(ja) + '</div>' +
          (reading && reading !== ja ? '<div class="s0d-reading">' + esc(reading) + '</div>' : '') +
          (zh ? '<p class="s0d-zh">' + esc(zh) + '</p>' : '<p class="s0d-zh">先听一遍，再开口跟读。</p>') +
          '<div class="s0d-audio">' +
            '<button type="button" class="btn ghost" data-act="s0Speak" data-rate="0.92" data-ja="1" data-text="' +
              esc(ja) + '" data-reading="' + esc(reading) + '">🔊 标准音</button>' +
            '<button type="button" class="btn ghost" data-act="s0Speak" data-rate="0.72" data-ja="1" data-text="' +
              esc(ja) + '" data-reading="' + esc(reading) + '">🐢 0.72× 慢速</button>' +
          '</div>' +
        '</section>' +
        '<div class="s0d-cta-zone">' +
          '<button type="button" class="btn s0d-next" data-act="s0DrillNext">' +
            (last ? '跟读完成，收下今天 ✓' : '跟读完成，下一句 →') +
          '</button>' +
          '<button type="button" class="s0d-skip" data-act="s0DrillExit">先回首页</button>' +
        '</div>' +
      '</div>'
    };
  }

  function wordChip(v) {
    var w = typeof v === 'string' ? v : ((v && (v.w || v.word)) || '');
    var r = typeof v === 'string' ? '' : ((v && (v.r || v.reading)) || '');
    if (!w) return '';
    return '<button type="button" class="dh-word stage-word-chip" data-act="speak" data-ja="1" data-text="' +
      esc(w) + '" data-reading="' + esc(r) + '"><b>' + esc(w) + '</b><span>' + esc(r) +
      '</span><span class="qc-word-speak" aria-hidden="true">🔊</span></button>';
  }

  function wordChips(words) {
    return '<div class="stage-word-chips" data-guide="preview-words">' + (words || []).slice(0, 5).map(wordChip).join('') + '</div>';
  }

  function sentenceJa(s) {
    return typeof s === 'string' ? s : ((s && (s.ja || s.jp || s.text)) || '');
  }

  function sentenceZh(s) {
    return typeof s === 'string' ? '' : ((s && (s.zh || s.cn || s.meaning)) || '');
  }

  function sentenceBlock(step) {
    var list = (step && step.sentences && step.sentences.length) ? step.sentences : S0_SENTENCES;
    var doneMap = (step && step.sentDoneMap) || {};
    var hasMap = Object.keys(doneMap).length > 0;
    var html = list.slice(0, 3).map(function (s, i) {
      var ja = sentenceJa(s);
      var zh = sentenceZh(s);
      var reading = sentenceReading(s);
      if (!ja) return '';
      var isDone = hasMap ? !!doneMap[String(i)] : !!(step && step.done);
      return '<article class="qc-sent' + (isDone ? ' done' : '') + '">' +
        '<div class="qc-sent-head"><span class="qc-sent-no">' + (i + 1) + '</span>' +
          (zh ? '<span class="qc-sent-zh">' + esc(zh) + '</span>' : '') +
        '</div>' +
        '<div class="kara-box" data-kara="1" lang="ja">' + karaokeHtmlFor(ja) + '</div>' +
        '<div class="qc-sent-actions">' +
          '<button type="button" class="btn ghost sm qc-sent-speak" data-act="s0Speak" data-rate="0.92" data-ja="1" data-text="' +
            esc(ja) + '" data-reading="' + esc(reading) + '">🔊 标准音</button>' +
          '<button type="button" class="btn ghost sm qc-sent-slow" data-act="s0Speak" data-rate="0.72" data-ja="1" data-text="' +
            esc(ja) + '" data-reading="' + esc(reading) + '">🐢 0.72× 慢速</button>' +
          '<button type="button" class="btn ' + (isDone ? 'ghost on' : 'primary') +
            ' sm qc-sent-check" data-act="s0SentCheck" data-idx="' + i + '" aria-pressed="' +
            (isDone ? 'true' : 'false') + '">' + (isDone ? '✓ 已跟读' : '打卡跟读') + '</button>' +
        '</div>' +
      '</article>';
    }).join('');
    return '<div class="qc-sent-list">' + html + '</div>';
  }

  function stageStepBody(step) {
    if (!step) return '';
    if (step.id === 's0-words') {
      if (step.locked) return '<div class="stage-lock-hint">🔒 先完成 01，解锁用已学假名拼出的真实单词。</div>';
      if (step.words && step.words.length) return wordChips(step.words);
      return '<div class="stage-lock-hint">词库正在准备，可先点下方按钮进入词库。</div>';
    }
    if (step.id === 's0-sentences') {
      return '<div class="stage-lock-hint">🎧 一句一屏沉浸跟读 · 约 2 分钟，先听再开口。</div>';
    }
    if (step.sentences && step.sentences.length) return sentenceBlock(step);
    if (step.words && step.words.length) return wordChips(step.words);
    return '';
  }

  function renderStageStep(step) {
    var status = step.done ? 'done' : (step.locked ? 'locked' : (step.current ? 'active' : 'todo'));
    var stamp = step.done ? '✓ 已达成'
      : (step.locked ? '🔒 待解锁' : (step.current ? '当前任务' : '待完成'));
    var cur = typeof step.cur === 'number' ? step.cur : (step.done ? 1 : 0);
    var max = typeof step.max === 'number' && step.max > 0 ? step.max : 1;
    var pct = Math.min(100, Math.round((cur / max) * 100));
    var guideAttr = (step.id === 'words' || step.id === 's0-words') ? ' data-guide="daily-t2"' : '';
    var actionText = step.id === 's0-sentences'
      ? (step.done ? '再跟读一遍' : '进入一句一屏跟读')
      : (step.cta || '开始');
    return '<div class="quest-card ' + status + '" data-step="' + esc(step.id || '') +
        '" data-step-card="' + esc(step.id || '') + '"' + guideAttr + '>' +
      '<div class="qc-num">' + (step.done ? '✓' : esc(step.no || '01')) + '</div>' +
      '<div class="qc-body">' +
        '<div class="qc-top"><b class="qc-title">' + esc(step.title || '') + '</b>' +
          '<span class="qc-stamp ' + status + '">' + stamp + '</span></div>' +
        '<p class="qc-sub"><span class="qc-est">约 ' + stepEstMinutes(step) + ' 分钟</span>' +
          (step.subtitle ? esc(step.subtitle) : '') + '</p>' +
        '<div class="qc-prog-row">' +
          '<div class="qc-bar" role="progressbar" aria-valuemin="0" aria-valuemax="' + max +
            '" aria-valuenow="' + cur + '"><i style="width:' + pct + '%"></i></div>' +
          '<span class="qc-count">' + cur + ' / ' + max + (step.unit ? ' ' + esc(step.unit) : '') + '</span>' +
          (step.reward && !step.done ? '<span class="qc-reward">✦ ' + esc(step.reward) + '</span>' : '') +
        '</div>' +
        stageStepBody(step) +
        '<button type="button" class="btn ' + (step.done ? 'ghost' : (step.current ? 'primary' : 'ghost')) +
          ' qc-act-btn" data-act="runStageStep" data-step-id="' + esc(step.id || '') + '"' +
          (step.current ? ' data-guide="daily-next"' : '') + (step.locked ? ' disabled' : '') + '>' +
          esc(actionText) + ' →</button>' +
      '</div>' +
    '</div>';
  }

  function renderStagePlanCard(plan, meta) {
    ensureStagePlanStyles();
    ensureScreensMicroStyles();
    var steps = (plan && plan.steps) || [];
    var total = (plan && plan.totalSteps) || steps.length;
    var done = plan && typeof plan.doneSteps === 'number' ? plan.doneSteps : 0;
    var current = null;
    for (var i = 0; i < steps.length; i++) {
      if (!steps[i].done && !steps[i].locked) { current = steps[i]; break; }
    }
    var allDone = total > 0 && done >= total;
    var launch = '';
    if (current) {
      var ccur = typeof current.cur === 'number' ? current.cur : 0;
      var cmax = typeof current.max === 'number' && current.max > 0 ? current.max : 1;
      launch = '<div class="quest-launch-box">' +
        '<button type="button" class="btn primary quest-launch" data-act="runStageStep" data-step-id="' +
          esc(current.id || '') + '" data-guide="daily-next">▶ 继续当前任务（' + esc(current.no || '01') +
          ' · ' + esc(current.cta || '开始') + ' ' + ccur + '/' + cmax + '）→</button>' +
      '</div>';
    } else if (allDone) {
      launch = '<div class="quest-launch-box">' +
        '<div class="quest-cleared">今日任务已全部清空，底子又厚了一层。</div>' +
        '<button type="button" class="btn primary quest-launch done-launch" data-act="goto" data-to="/learn">🎉 今日 ' +
          total + ' 项任务全部达成！去五十音/词库自由加练 →</button>' +
      '</div>';
    }
    return '<section class="card stage-plan-card" data-guide="daily-plan">' +
      '<header class="stage-plan-head">' +
        '<div><span class="stage-plan-kicker">DAILY QUESTS</span><h2>今日学习任务</h2></div>' +
        (meta ? '<span class="stage-plan-meta">' + esc(meta) + '</span>' : '') +
      '</header>' +
      dailyGoalStrip(plan) +
      '<div class="daily-stage-banner">' +
        '<div><b>' + esc((plan && plan.stageLabel) || '') + '</b>' +
          '<span>' + esc((plan && plan.summary) || '') + '</span></div>' +
        '<span class="daily-stage-count">' + done + '/' + total + '</span>' +
      '</div>' +
      '<div class="stage-steps">' + steps.map(renderStageStep).join('') + '</div>' +
      launch +
    '</section>';
  }

  // =====================================================================
  // 今日首页：一屏零滚动的空间焦点（状态行 → 路径 → 唯一焦点 → 唯一主键）
  // =====================================================================
  function home() {
    ensureScreensMicroStyles();
    var plan = stagePlan();
    return '<div class="pad home hm-home">' +
      homeStatusBar(plan) +
      homePathTrack(plan) +
      homeFocusStage(plan) +
      '<div class="hm-action-zone">' +
        homePrimaryAction(plan) +
        homeProgressLink(plan) +
      '</div>' +
    '</div>';
  }

  // =====================================================================
  // 每日页（与 /home 完全一致的阶段自适应计划）
  // =====================================================================
  function dailyScreen() {
    var plan = stagePlan();
    return '<div class="pad daily">' +
      pageHead('今日计划', '按当前阶段循序推进 · 不堆任务') +
      renderStagePlanCard(plan, stagePlanMeta()) +
    '</div>';
  }

  // =====================================================================
  // 入门：五十音
  // =====================================================================
  function learn() { return learnKana(); }

  // Legacy cross-section tab strip: intentionally disabled. These four tabs
  // duplicated the bottom navigation and made /learn jump straight into the
  // dictionary. Kept as a no-op so older callers/guide code cannot break.
  function learnTabs() {
    return '';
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
    ensureScreensMicroStyles();
    var tab = kanaScreenTab === 'table' ? 'table' : 'drill';
    var allKana = allKanaPairs();

    var tabs = '<div class="seg hg-tabs">' +
      '<button type="button" class="seg-btn' + (tab === 'drill' ? ' on' : '') + '" data-act="kanaTab" data-v="drill">继续闯关</button>' +
      '<button type="button" class="seg-btn' + (tab === 'table' ? ' on' : '') + '" data-act="kanaTab" data-v="table">五十音总表</button>' +
    '</div>';

    if (tab === 'drill') {
      var stats = kanaLearnedStats(allKana);
      var next = kanaNextGroup(allKana, 5);
      var nextLabel = next.map(function (p) { return p.hira + ' / ' + p.kata; }).join(' · ');
      var drillHero = '<section class="hg-hero-drill">' +
        '<div data-guide="kana-hero">' +
          '<span class="hg-micro-kicker">DRILL FIRST // 先刷后查</span>' +
          '<h2 class="hg-micro-title">继续下一组假名 · 5 字</h2>' +
          '<p class="hg-micro-sub">每天先刷 5 个假名，再回总表查字源。平假名与片假名分开点亮，自动追平短板。</p>' +
          '<div class="hg-micro-levelrow">' +
            '<span class="hg-lvl-pill">已掌握 ' + stats.done + ' / ' + stats.total + '</span>' +
            '<span class="hg-drill-progress">平 ' + stats.hira + ' · 片 ' + stats.kata + '</span>' +
          '</div>' +
          '<div class="hg-drill-next">下一组 <b>' + esc(nextLabel || '全部已掌握 · 随机巩固') + '</b></div>' +
        '</div>' +
        '<button type="button" class="btn primary hg-micro-cta" data-act="kanaMicro5">▶ 开始本组假名 · 5 字</button>' +
        '<div class="hg-micro-meta"><span>5 字一组</span><span>总表随时可查</span></div>' +
      '</section>';
      var drillModes = '<div class="hg-drill-grid" data-guide="kana-modes">' +
        '<button type="button" class="hg-drill-card" data-kana-mode="sync"><em>01</em><b>平片同步练</b><span>12 题 · 自动追平片假名</span></button>' +
        '<button type="button" class="hg-drill-card" data-kana-mode="sprint"><em>02</em><b>听音辨形</b><span>60 秒 · 听音抢答</span></button>' +
        '<button type="button" class="hg-drill-card" data-kana-mode="pairs"><em>03</em><b>混淆专练</b><span>清浊 / 长短 / 促音对比</span></button>' +
      '</div>';
      var tableLink = '<button type="button" class="hg-kana-link" data-act="kanaTab" data-v="table" data-guide="kana-grid">' +
        '<span><b>五十音总表 · ' + allKana.length + ' 组平片</b><span>查字源 / 笔顺 / 口诀 →</span></span>' +
        '<span aria-hidden="true">→</span>' +
      '</button>';
      return '<div class="pad">' + tabs + drillHero + drillModes + tableLink +
        '<div class="foot-note">先刷后查 · 每天 5 个字，3 分钟就够</div>' +
        '</div>';
    }

    var type = currentKanaType();
    var group = state.settings.kanaGroup || 'seion';
    var dataType = type === 'kata' ? 'kata' : 'hira';
    var groups = D.kanaGroups(dataType);
    var cur = groups.filter(function (g) { return g.id === group; })[0] || groups[0];
    var data = global.YQ_KANA[dataType];
    var mastered = state.kana.mastered;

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
      tabs +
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
    ensureScreensMicroStyles();
    var tab = wordsScreenTab === 'dict' ? 'dict' : 'drill';
    var tabs = '<div class="seg hg-tabs" data-guide="words-tab-switch">' +
      '<button type="button" class="seg-btn' + (tab === 'drill' ? ' on' : '') + '" data-act="wordsTab" data-v="drill">今日微背词</button>' +
      '<button type="button" class="seg-btn' + (tab === 'dict' ? ' on' : '') + '" data-act="wordsTab" data-v="dict">词库查词</button>' +
    '</div>';
    var afterGuide = function () {
      if (wordsGuideTried) return;
      if (!global.YQ_GUIDE || typeof global.YQ_GUIDE.maybeAutoShowDrill !== 'function') return;
      wordsGuideTried = true;
      try { global.YQ_GUIDE.maybeAutoShowDrill('words-first'); } catch (e) { /* guide is optional */ }
    };

    if (tab === 'drill') {
      var microLevel = microWordLevelValue();
      var microPool = microWordPool(microLevel);
      var previewWords = [];
      for (var pi = 0; pi < microPool.length && previewWords.length < 5; pi++) {
        if (!isWordKnown(microPool[pi])) previewWords.push(microPool[pi]);
      }
      if (!previewWords.length) previewWords = microPool.slice(0, 5);
      var knownCount = 0;
      for (var ki = 0; ki < microPool.length; ki++) if (isWordKnown(microPool[ki])) knownCount++;
      var levelText = microLevel === 'ALL' ? 'N5–N1' : microLevel;
      var previewHtml = previewWords.map(function (v) {
        return '<button type="button" class="hg-word-chip" data-act="speak" data-ja="1" data-text="' +
          esc(v.w) + '" data-reading="' + esc(v.r || '') + '"><b>' + esc(v.w) + '</b><em>' + esc(v.r || '') + '</em></button>';
      }).join('');
      var microHero = '<section class="hg-hero-drill" data-guide="words-micro-hero">' +
        '<span class="hg-micro-kicker">WORDS FIRST // 先刷后查</span>' +
        '<h2 class="hg-micro-title">今日微背词 · 5 词</h2>' +
        '<p class="hg-micro-sub">打开就背，不先面对 ' + fmt(statNum('vocab', 8564)) +
          ' 词大表。5 个当前级别词 · 约 2 分钟，背完再按需查词。</p>' +
        '<div class="hg-micro-levelrow">' +
          '<span class="hg-lvl-pill">' + esc(levelText) + '</span>' +
          '<span class="hg-drill-progress">已认识 ' + fmt(knownCount) + ' / ' + fmt(microPool.length) + '</span>' +
        '</div>' +
        (previewHtml ? '<div class="hg-words-preview">' + previewHtml + '</div>' : '') +
        '<button type="button" class="btn primary hg-micro-cta" data-act="wordsMicro5">▶ 开始今日微背词 · 5 词</button>' +
        '<div class="hg-micro-meta"><span>优先未学 · 不足补已学</span><span>点词即读</span></div>' +
      '</section>';
      var microModes = '<div class="hg-drill-grid cols-2" data-guide="word-modes">' +
        '<button type="button" class="hg-drill-card" data-word-mode="tiles"><em>01</em><b>字块拼词</b><span>拆假名拼真词</span></button>' +
        '<button type="button" class="hg-drill-card" data-word-mode="quick"><em>02</em><b>快刷词卡</b><span>三档自评过词</span></button>' +
      '</div>';
      return {
        html: '<div class="pad">' + tabs + microHero + microModes +
          '<div class="foot-note">先刷后查 · 5 词约 2 分钟，词库随时可查</div>' +
          '</div>',
        after: afterGuide
      };
    }

    var wordScope = state.settings.wordScope || 'dict';
    var level = state.settings.wordLevel || 'ALL';
    var kanaRow = state.settings.wordKanaRow || 'all';
    var q = (state.settings.wordQuery || '').trim();
    var qLower = q.toLowerCase();
    var qHira = toHiraganaStr(qLower);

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

    return {
      html: '<div class="pad">' +
      tabs +
      scopeSeg +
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
      '</div>',
      after: afterGuide
    };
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

  function findLessonById(id) {
    var lessons = global.YQ_LESSONS || [];
    for (var i = 0; i < lessons.length; i++) {
      if (String(lessons[i].i) === String(id)) return lessons[i];
    }
    return null;
  }

  function nextLessonOf(l) {
    var lessons = global.YQ_LESSONS || [];
    for (var i = 0; i < lessons.length; i++) {
      if (String(lessons[i].i) === String(l && l.i)) return lessons[i + 1] || null;
    }
    return null;
  }

  function lessonSectionList(l) {
    if (l && Array.isArray(l.sec) && l.sec.length) return l.sec;
    return (l && Array.isArray(l.secs) ? l.secs : []).map(function (s) {
      return {
        h: s.h,
        p: s.p,
        ex: (s.items || []).map(function (it) { return [it.jp, it.rd || '', it.cn || '']; })
      };
    });
  }

  function lessonExamples(l) {
    var out = [];
    lessonSectionList(l).forEach(function (sec) {
      (sec.ex || []).forEach(function (line) {
        if (!line) return;
        var ja = Array.isArray(line) ? (line[0] || '') : (line.jp || '');
        var rd = Array.isArray(line) ? (line[1] || '') : (line.rd || '');
        var cn = Array.isArray(line) ? (line[2] || '') : (line.cn || '');
        if (ja) out.push({ ja: ja, rd: rd, cn: cn });
      });
    });
    return out;
  }

  function lessonWordList(l) {
    return (l && Array.isArray(l.words) ? l.words : []).map(function (raw) {
      if (Array.isArray(raw)) return { w: raw[0] || '', r: raw[1] || '', m: raw[2] || '' };
      return { w: (raw && raw.w) || '', r: (raw && raw.r) || '', m: (raw && raw.m) || '' };
    }).filter(function (v) { return !!v.w; });
  }

  function microClampText(text, max) {
    var s = String(text || '').replace(/\s+/g, ' ').replace(/^\s+|\s+$/g, '');
    if (!max) max = 112;
    if (s.length <= max) return s;
    return s.slice(0, max).replace(/[、。,.，；;：:]+$/, '') + '…';
  }

  function firstJapaneseText(text) {
    var match = String(text || '').match(/[ぁ-んァ-ヶー]+/);
    return match ? match[0] : '';
  }

  function buildLessonChecks(l, examples) {
    var checks = [];
    var first = examples[0] || null;
    if (first && first.cn) {
      var opts = [first.cn];
      for (var i = 1; i < examples.length && opts.length < 4; i++) {
        if (examples[i].cn && opts.indexOf(examples[i].cn) < 0) opts.push(examples[i].cn);
      }
      var words = lessonWordList(l);
      for (var w = 0; w < words.length && opts.length < 4; w++) {
        if (words[w].m && opts.indexOf(words[w].m) < 0) opts.push(words[w].m);
      }
      if (opts.length >= 2) {
        var shuffled = YQ.shuffle(opts);
        checks.push({
          id: 'listen',
          kind: 'listen',
          prompt: '听例句，选出正确的中文意思',
          options: shuffled,
          answer: shuffled.indexOf(first.cn),
          explain: '「' + first.ja + '」＝ ' + first.cn,
          ja: first.ja,
          rd: first.rd,
          speakText: first.ja
        });
      }
    }
    var quiz = (l && Array.isArray(l.quiz)) ? l.quiz : [];
    if (quiz.length) {
      var q = quiz[0];
      var answer = (q && Array.isArray(q.o) && q.o.length)
        ? (Array.isArray(q.a) ? q.a[0] : q.a)
        : -1;
      if (q && q.q && Array.isArray(q.o) && q.o.length >= 2 &&
          typeof answer === 'number' && answer >= 0 && answer < q.o.length) {
        checks.push({
          id: 'quiz',
          kind: 'quiz',
          prompt: q.q,
          options: q.o.slice(),
          answer: answer,
          explain: q.e || ('正确答案：' + q.o[answer]),
          ja: '',
          rd: '',
          speakText: firstJapaneseText(q.q) || (first ? first.ja : '')
        });
      }
    }
    return checks.slice(0, 2);
  }

  function buildLessonMicroDeck(l) {
    var secs = lessonSectionList(l);
    var examples = lessonExamples(l);
    var first = examples[0] || null;
    var deck = [{
      type: 'intro',
      title: l.t || '',
      sub: l.s || l.sub || '',
      goal: l.goal || '',
      ex: first,
      words: lessonWordList(l).slice(0, 4)
    }];
    secs.forEach(function (sec, idx) {
      var sectionExamples = (sec.ex || []).map(function (line) {
        if (!line) return null;
        var ja = Array.isArray(line) ? (line[0] || '') : (line.jp || '');
        var rd = Array.isArray(line) ? (line[1] || '') : (line.rd || '');
        var cn = Array.isArray(line) ? (line[2] || '') : (line.cn || '');
        return ja ? { ja: ja, rd: rd, cn: cn } : null;
      }).filter(Boolean);
      deck.push({
        type: 'point',
        index: idx,
        title: sec.h || ('核心要点 ' + (idx + 1)),
        body: microClampText(sec.p || '', 112),
        ex: sectionExamples[0] || null
      });
    });
    var checks = buildLessonChecks(l, examples);
    if (checks.length) deck.push({ type: 'check', checks: checks });
    deck.push({ type: 'final' });
    return deck;
  }

  function ensureLessonMicro(l) {
    if (lessonMicro.id !== l.i) {
      lessonMicro = { id: l.i, index: 0, answers: {}, view: 'micro', deck: null, guideTried: false };
    }
    if (!lessonMicro.deck) lessonMicro.deck = buildLessonMicroDeck(l);
    if (lessonMicro.index >= lessonMicro.deck.length) lessonMicro.index = lessonMicro.deck.length - 1;
    if (lessonMicro.index < 0) lessonMicro.index = 0;
    return lessonMicro;
  }

  function lessonTopBar(isMicro) {
    var backLabel = '← 返回' + (YQ.prevLabel ? YQ.prevLabel('系统课') : '系统课');
    return '<div class="ls-topbar">' +
      '<button type="button" class="back-btn" data-act="lessonBack">' + esc(backLabel) + '</button>' +
      '<button type="button" class="btn ghost xs ls-mode-btn" data-act="toggleLessonView" data-guide="lesson-mode-toggle">' +
        (isMicro ? '📖 全文讲义' : '⚡ 微卡片闯关') + '</button>' +
    '</div>';
  }

  function lessonSegBar(index, total) {
    var cells = '';
    for (var i = 0; i < total; i++) {
      cells += '<i class="' + (i < index ? 'done' : (i === index ? 'on' : '')) + '"></i>';
    }
    return '<div class="ls-progress">' +
      '<div class="ls-segbar" role="progressbar" aria-label="第 ' + (index + 1) + ' / ' + total +
        ' 张" aria-valuemin="1" aria-valuemax="' + total + '" aria-valuenow="' + (index + 1) + '">' +
        cells + '</div>' +
      '<div class="ls-progress-meta"><span>第 ' + (index + 1) + ' / ' + total +
        ' 张</span><span>微卡片闯关 · 约 3 分钟</span></div>' +
    '</div>';
  }

  function lessonCheckHtml(chk, idx) {
    var answered = lessonMicro.answers[chk.id];
    var done = !!answered;
    var ok = done && !!answered.ok;
    var options = chk.options.map(function (text, i) {
      var cls = 'ls-opt';
      var mark = String.fromCharCode(65 + i);
      if (done) {
        if (i === chk.answer) { cls += ' ok'; mark = '✓'; }
        else if (i === answered.pick) { cls += ' bad'; mark = '✕'; }
        cls += ' locked';
      }
      return '<button type="button" class="' + cls + '" data-act="lessonCheckPick" data-cid="' +
        esc(chk.id) + '" data-i="' + i + '" aria-pressed="' +
        (done && answered.pick === i ? 'true' : 'false') + '">' +
        '<span class="ls-opt-mark">' + mark + '</span><span>' + esc(text) + '</span></button>';
    }).join('');
    var listen = chk.kind === 'listen'
      ? '<button type="button" class="ls-listen" data-act="speak" data-ja="1" data-text="' +
        esc(chk.ja) + '" data-reading="' + esc(chk.rd || '') + '">🔊 听例句</button>'
      : '';
    var title = done ? (ok ? '✓ 答对了 · 已自动朗读' : '✕ 差一点 · 正确答案已标绿') : '';
    return '<div class="ls-check" data-check-wrap="' + esc(chk.id) + '">' +
      '<div class="ls-check-head"><span class="ls-check-no">' + (idx + 1) + '</span><b>' +
        esc(chk.prompt) + '</b></div>' +
      listen +
      '<div class="ls-opt-list">' + options + '</div>' +
      '<div class="ls-check-fb' + (done ? (ok ? ' on-ok' : ' on-bad') : '') + '" data-fb="' +
        esc(chk.id) + '"' + (done ? '' : ' hidden') + '><b data-fb-title>' + title + '</b><p>' +
        esc(chk.explain) + '</p></div>' +
    '</div>';
  }

  function lessonCardHtml(card, index, total, l) {
    if (card.type === 'intro') {
      var introEx = card.ex
        ? '<div class="lmc-ex"><div class="lmc-ex-label">KEY SENTENCE // 核心例句</div>' +
          '<div class="lmc-jp">' + esc(card.ex.ja) + '</div>' +
          (card.ex.rd && card.ex.rd !== card.ex.ja ? '<div class="lmc-rd">' + esc(card.ex.rd) + '</div>' : '') +
          (card.ex.cn ? '<div class="lmc-cn">' + esc(card.ex.cn) + '</div>' : '') +
          '</div>'
        : '';
      var introWords = card.words && card.words.length
        ? '<div class="lmc-words">' + card.words.map(function (v) {
            return '<button type="button" class="lmc-word" data-act="speak" data-ja="1" data-text="' +
              esc(v.w) + '" data-reading="' + esc(v.r || '') + '">' + esc(v.w) +
              (v.r ? '<em>' + esc(v.r) + '</em>' : '') + '</button>';
          }).join('') + '</div>'
        : '';
      return '<section class="lesson-micro-card" data-card="intro">' +
        '<span class="lmc-kicker">SCENE // 场景导入</span>' +
        '<h2 class="lmc-title">' + esc(card.title) + '</h2>' +
        (card.sub ? '<p class="lmc-sub">' + esc(card.sub) + '</p>' : '') +
        '<div class="lmc-pills"><span>约 3 分钟</span><span>' + esc(l.lv || '') +
          '</span><span>' + esc(l.tag || '') + '</span></div>' +
        (card.goal ? '<div class="lmc-goal"><b>本课核心收获</b><span>' + esc(card.goal) + '</span></div>' : '') +
        introEx + introWords +
        (card.ex ? '<button type="button" class="btn lmc-speak" data-act="speak" data-ja="1" data-text="' +
          esc(card.ex.ja) + '" data-reading="' + esc(card.ex.rd || '') + '">🔊 听例句</button>' : '') +
      '</section>';
    }

    if (card.type === 'point') {
      var pointEx = card.ex
        ? '<div class="lmc-ex"><div class="lmc-ex-label">核心例句</div>' +
          '<div class="lmc-jp">' + esc(card.ex.ja) + '</div>' +
          (card.ex.rd && card.ex.rd !== card.ex.ja ? '<div class="lmc-rd">' + esc(card.ex.rd) + '</div>' : '') +
          (card.ex.cn ? '<div class="lmc-cn">' + esc(card.ex.cn) + '</div>' : '') +
          '</div>'
        : '';
      return '<section class="lesson-micro-card" data-card="point">' +
        '<span class="lmc-kicker">核心要点 ' + (card.index + 1) + '</span>' +
        '<h2 class="lmc-title">' + esc(card.title) + '</h2>' +
        (card.body ? '<p class="lmc-body">' + esc(card.body) + '</p>' : '') +
        pointEx +
        '<div class="lmc-hint">完整讲解可切右上「📖 全文讲义」</div>' +
        (card.ex ? '<button type="button" class="btn lmc-speak" data-act="speak" data-ja="1" data-text="' +
          esc(card.ex.ja) + '" data-reading="' + esc(card.ex.rd || '') + '">🔊 听例句</button>' : '') +
      '</section>';
    }

    if (card.type === 'check') {
      return '<section class="lesson-micro-card" data-card="check">' +
        '<span class="lmc-kicker">QUICK CHECK // 随堂秒测</span>' +
        '<h2 class="lmc-title">听一遍，马上检验</h2>' +
        '<p class="lmc-sub">点选项立即判分并自动朗读例句，不打断节奏。</p>' +
        card.checks.map(lessonCheckHtml).join('') +
      '</section>';
    }

    var fromHome = !!(YQ.prevPath && YQ.prevPath() === '/home');
    var nextLesson = nextLessonOf(l);
    var primaryCta;
    if (fromHome) {
      primaryCta = '<button type="button" class="btn primary" data-act="lessonMicroComplete">▶ 完成并继续今日下一关 →</button>';
    } else if (nextLesson) {
      primaryCta = '<button type="button" class="btn primary" data-act="lessonNext" data-id="' +
        esc(l.i) + '">▶ 进入下一课：' + esc(nextLesson.t || '') + ' →</button>';
    } else {
      primaryCta = '<button type="button" class="btn primary" data-act="lessonMicroComplete">✓ 完成本课</button>';
    }
    var finishNote = fromHome
      ? '已记录本课进度 · 回首页后今日任务会推进到下一关。'
      : (nextLesson
        ? '已记录本课进度 · 可直接进入下一课「' + esc(nextLesson.t || '') + '」。'
        : '已记录本课进度 · 当前阶段的课程已全部走完。');
    return '<section class="lesson-micro-card ls-finish" data-card="final">' +
      '<span class="lmc-kicker">LESSON CLEAR // 完课结算</span>' +
      '<h2>✓ 本课微卡片通关</h2>' +
      '<p>' + finishNote + '</p>' +
      '<div class="lmc-pills"><span>' + esc(l.t) + '</span><span>约 3 分钟</span></div>' +
      '<div class="lmc-actions">' +
        primaryCta +
        '<button type="button" class="btn ghost" data-act="lessonMicroDrill" data-id="' +
          esc(l.i) + '">去做 5 题本课配套微刷 →</button>' +
      '</div>' +
    '</section>';
  }

  function lessonFooter(index, total) {
    var last = index >= total - 1;
    return '<div class="ls-footer">' +
      '<button type="button" class="btn ghost" data-act="lessonCardGo" data-d="-1"' +
        (index <= 0 ? ' disabled' : '') + '>← 上一张</button>' +
      (last
        ? '<button type="button" class="btn primary" data-act="lessonMicroComplete">完成通关 ✓</button>'
        : '<button type="button" class="btn primary" data-act="lessonCardGo" data-d="1">下一张 →</button>') +
    '</div>';
  }

  function markLessonComplete(l) {
    if (!l || !l.i) return false;
    if (state.lessons[l.i]) return false;
    state.lessons[l.i] = 1;
    YQ.recordStudy(1, 1);
    var res = null;
    if (YQ.Progress && typeof YQ.Progress.enrollLesson === 'function') {
      try { res = YQ.Progress.enrollLesson(l.i); } catch (e) { res = null; }
    }
    YQ.save();
    if (res && res.wordsAdded) {
      YQ.toast('✓ 本课已完成 · 继承 ' + res.wordsAdded + ' 个词到复习池', 2200);
    } else {
      YQ.toast('✓ 本课已完成，进度已记录', 1800);
    }
    return true;
  }

  function lessonDetail(params) {
    ensureScreensMicroStyles();
    var l = findLessonById(params && params.id);
    if (!l) return '<div class="pad"><div class="card">没有找到这一课</div></div>';

    ensureLessonMicro(l);
    var micro = lessonMicro.view !== 'full';
    var done = !!state.lessons[l.i];
    var level = l.lv === 'S0' ? 'N5' : (l.lv || 'N5');
    var gq = l.gSearch || l.tag || '';

    // 全文讲义：保留原有完整教材 HTML，只把返回按钮与切换按钮放入顶栏。
    var secs = (Array.isArray(l.secs) ? l.secs : []).map(function (s) {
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

    var fullBody = '<header class="lesson-head"><h1>' + esc(l.t) + '</h1>' +
        '<p>' + esc(l.s) + '</p>' +
        '<div class="hh-sub"><span class="pill">' + esc(l.lv) + '</span><span class="pill">' +
          esc(l.tag) + '</span><span class="pill">约 ' + l.mins + ' 分钟</span></div>' +
        (l.goal ? '<div class="lesson-goal">🎯 ' + esc(l.goal) + '</div>' : '') +
      '</header>' +
      secs +
      (words ? '<section class="card lesson-vocab"><div class="card-title">本课核心词汇</div>' +
        '<div class="muted tiny">点单词即朗读 · 点「＋ 复习」加入遗忘曲线</div>' + words + '</section>' : '') +
      '<button class="btn ghost wide" data-act="lessonGrammar" data-q="' + esc(gq) + '">📚 相关语法练习' +
        (gq ? ' · ' + esc(gq) : '') + ' →</button>' +
      '<div class="row-actions">' +
        '<button class="btn primary" data-act="lessonQuiz" data-id="' + l.i + '">做本课练习</button>' +
        '<button class="btn ghost" data-act="lessonDone" data-id="' + l.i + '">' +
          (done ? '已完成 ✓' : '标记为已学') + '</button>' +
      '</div>' +
      (YQ.Progress && YQ.Progress.renderHandoffCard ? YQ.Progress.renderHandoffCard('lesson', { lesson: l, done: done }) : '');

    if (!micro) {
      return '<div class="pad lesson-detail">' + lessonTopBar(false) + fullBody + '</div>';
    }

    var deck = lessonMicro.deck || buildLessonMicroDeck(l);
    var index = lessonMicro.index;
    var card = deck[index] || deck[0];
    // Reaching the settlement card always records the lesson, even when the
    // route is re-rendered directly (back/forward or app resume).
    if (card && card.type === 'final') markLessonComplete(l);
    var html = '<div class="pad lesson-detail lesson-micro">' +
      lessonTopBar(true) +
      lessonSegBar(index, deck.length) +
      lessonCardHtml(card, index, deck.length, l) +
      lessonFooter(index, deck.length) +
    '</div>';
    return {
      immersive: true,
      html: html,
      after: function () {
        if (lessonMicro.guideTried) return;
        if (!global.YQ_GUIDE || typeof global.YQ_GUIDE.maybeAutoShowDrill !== 'function') return;
        lessonMicro.guideTried = true;
        try { global.YQ_GUIDE.maybeAutoShowDrill('lesson-card'); } catch (e) { /* guide is optional */ }
      }
    };
  }

  // =====================================================================
  // 语法练习（二级页签拆分：指定出题 / 随机错题 / 记录）
  // =====================================================================
  function currentStageInfo() {
    var st = null;
    if (YQ.Progress && typeof YQ.Progress.getCurrentStage === 'function') {
      try { st = YQ.Progress.getCurrentStage(); } catch (e) { st = null; }
    }
    if (!st || typeof st !== 'object') st = {};
    var stage = st.stage || 'S0';
    if (stage !== 'S0' && !/^N[1-5]$/.test(stage)) stage = 'S0';
    return { stage: stage, label: st.label || (stage === 'S0' ? 'S0 零基础' : stage) };
  }

  function renderPracticeInheritCard() {
    var info = currentStageInfo();
    var isZero = info.stage === 'S0';
    var note = isZero
      ? '当前处于 S0 零基础阶段，建议先完成五十音与入门短句；也可随时提前体验 N5 入门语法'
      : '基于你的当前阶段与已学系统课，优先抽取匹配语法题';
    var cta = isZero
      ? '<button type="button" class="btn primary sm" data-act="practiceStageStart" data-stage="N5" data-count="5">体验 N5 入门 5 题</button>'
      : '<button type="button" class="btn primary sm" data-act="practiceStageStart" data-stage="' + esc(info.stage) + '" data-count="8">▶ 开始本阶段语法练习</button>';
    return '<section class="card action-card practice-inherit" data-guide="practice-inherit">' +
      '<div class="ac-text">' +
        '<div class="ac-title">承接主线 · 本阶段推荐语法 <span class="hg-tag-en">' + esc(info.stage) + '</span></div>' +
        '<div class="muted tiny">' + esc(note) + '</div>' +
      '</div>' +
      cta +
      '</section>';
  }

  function stageInheritedGrammarQuestions(stage, count) {
    var P = YQ.Progress;
    var pool = [];
    if (P && typeof P.getLessonGrammarQuestions === 'function' && typeof P.getEnrolledLessons === 'function') {
      try {
        (P.getEnrolledLessons() || []).forEach(function (lesson) {
          if (!lesson || String(lesson.lv) !== String(stage)) return;
          pool = pool.concat(P.getLessonGrammarQuestions(lesson) || []);
        });
      } catch (e) {}
    }
    var seen = {}, out = [];
    pool.forEach(function (q) {
      if (!q || q.i === undefined || seen[q.i]) return;
      seen[q.i] = 1;
      out.push(q);
    });
    if (!out.length && D && typeof D.randomQuestions === 'function') {
      try { out = D.randomQuestions(stage, count) || []; } catch (e2) { out = []; }
    }
    return out.slice(0, count);
  }

  function practice() {
    ensureScreensMicroStyles();
    var level = state.settings.level;
    var examLevel = /^N[1-5]$/.test(level) ? level : 'N5';
    var tab = practiceTab || 'gen';
    var microLevel = practiceMicroLevelValue();
    var recent = state.history.slice(0, 6).map(function (h) {
      return '<button class="hist-row" data-act="openHistory" data-id="' + h.id + '">' +
        '<span class="hr-main"><b>' + esc(h.title) + '</b><em>' + esc(YQ.timeLabel(h.at)) + '</em></span>' +
        '<span class="hr-score">' + h.correct + '/' + h.total + '</span></button>';
    }).join('');

    var hero = '<section class="hg-micro-hero" data-guide="practice-hero">' +
      '<span class="hg-micro-kicker">MICRO DRILL // 3 MIN</span>' +
      '<h2 class="hg-micro-title">3 分钟语法微刷 · 5 题</h2>' +
      '<p class="hg-micro-sub">答完即刻朗读整句 + 1 句核心解析，错题本局自动回炉 · 约 2 分钟</p>' +
      '<div class="hg-micro-levelrow">' +
        '<span class="hg-lvl-pill">当前 ' + esc(microLevel) + '</span>' +
        '<div class="hg-lvl-chips" role="group" aria-label="切换微刷级别">' +
          levelChips(microLevel, 'practiceMicroLevel') +
        '</div>' +
      '</div>' +
      '<button type="button" class="btn primary hg-micro-cta" data-act="practiceMicro5">▶ 开始语法微刷 · 5 题</button>' +
      '<div class="hg-micro-meta"><span>优先抽未做 / 错题</span><span>错题本局回炉</span></div>' +
    '</section>';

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

    var detailPanel = '<details class="hg-fold-panel"' + (practiceFoldOpen ? ' open' : '') + '>' +
      '<summary>⚙ 自定义题量 / 专项 / 模拟考模式 ▾</summary>' +
      '<div class="hg-fold-body">' +
        renderPracticeInheritCard() +
        tabs + body +
        '<div class="hg-exam-row">' +
          '<div><b>模拟考模式</b><span>' + esc(examLevel) + ' · 20 题 · 一次性完成</span></div>' +
          '<button type="button" class="btn ghost sm" data-act="practiceExam">开始模拟考</button>' +
        '</div>' +
      '</div>' +
    '</details>';

    return '<div class="pad">' +
      pageHead('语法题库刷题', '904 个 N5–N1 语法点 · 选择 / 排序 / 星号题') +
      hero +
      detailPanel +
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
      (YQ.Progress && YQ.Progress.renderAccumulationDashboard ? YQ.Progress.renderAccumulationDashboard() : '') +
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
        '<button class="word-main" data-act="speak" data-ja="1" data-text="' + esc(v.w) + '" data-reading="' + esc(v.r) + '">' +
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
    var fz = s.fontSize || 'normal';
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
        '<div class="card-title mt12">字体大小（护眼阅读）</div>' +
        '<div class="seg fz-seg" role="group" aria-label="字体大小">' +
          [['compact', '紧凑'], ['normal', '标准舒适'], ['large', '大字护眼']].map(function (option) {
            var active = option[0] === fz;
            return '<button type="button" class="seg-btn' + (active ? ' on' : '') + '" data-act="setFontSize" data-v="' +
              option[0] + '" aria-pressed="' + active + '">' + option[1] + '</button>';
          }).join('') + '</div>' +
        '<div class="muted tiny">内置开源高辨识度「寒蝉圆黑体」阅读字体（ChillRoundGothic Medium &amp; Bold，SIL OFL 1.1），大屏手机推荐「标准舒适」或「大字护眼」。</div>' +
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
      pageHead('关于', 'YAKIQUIZ ANDROID // v3.0.3') +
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
        '<div class="src-item"><b>发音 · VOICEVOX Core 0.17.1 · 四国めたん（0.vvm 标准音）</b><span>使用 VOICEVOX Core 0.17.1 与官方声库 0.vvm（标准音）在设备上完全离线合成日语语音，OpenJTalk 提供分词与读音。音声：VOICEVOX:四国めたん，按其官方利用规约使用，特此致谢。</span></div>' +
        '<div class="src-item"><b>假名笔顺 · KanjiVG</b><span>184 个平假名与片假名标准笔顺笔画矢量数据提取自 KanjiVG（© Ulrich Apel），采用 CC BY-SA 3.0 许可。</span></div>' +
        '<div class="src-item"><b>阅读字体 · 寒蝉圆黑体 (ChillRoundGothic Medium &amp; Bold, SIL OFL 1.1)</b><span>内置开源屏幕阅读字体寒蝉圆黑体 ChillRoundGothic（Medium 与 Bold 双字重，Warren2060 制作），采用 SIL 开放字体许可 v1.1（SIL OFL 1.1）。</span></div>' +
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
          '<div class="quiz-title">' + (flash.micro ? '3 分钟微词卡' : '单词记忆') + '</div>' +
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
  function startDailyLesson() {
    var plan = buildDailyPlan();
    if (plan.lesson) YQ.go('/lesson/' + plan.lesson.i);
    else YQ.go('/learn/lessons');
  }

  function startDailyWords() {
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
  }

  function startDailyQuiz() {
    var info = activeStageInfo();
    var level = info.stage && info.stage !== 'S0' ? info.stage : (state.settings.level || 'N5');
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
  }

  function runLocalStageStep(step) {
    var id = step && step.id;
    if (id === 's0-kana') {
      var kd = YQ.KanaDrills;
      if (kd && typeof kd.openSyncDrill === 'function') {
        try { kd.openSyncDrill(); return; } catch (e) {}
      }
      YQ.go('/learn');
      return;
    }
    if (id === 's0-words') {
      if (!YQ.WordDrills) { YQ.toast('单词训练模块正在加载，请稍后再试'); return; }
      markDailyFlag('words');
      openWordMode('tiles', 'UNLOCKED');
      return;
    }
    if (id === 's0-sentences') {
      startS0SentenceDrill();
      return;
    }
    if (id === 'lesson' || (step && step.kind === 'lesson')) { startDailyLesson(); return; }
    if (id === 'words' || (step && step.kind === 'words')) { startDailyWords(); return; }
    if (id === 'quiz' || (step && step.kind === 'quiz')) { startDailyQuiz(); return; }
    if (id === 'review' || (step && step.kind === 'review')) { YQ.go('/review'); return; }

    if (step && step.kind && YQ.Progress && typeof YQ.Progress.runNextStep === 'function') {
      YQ.Progress.runNextStep(step);
      return;
    }
    YQ.go('/home');
  }

  YQ.action('runStageStep', function (el) {
    var id = el && el.getAttribute ? el.getAttribute('data-step-id') : '';
    var plan = stagePlan();
    var step = null;
    for (var i = 0; i < plan.steps.length; i++) {
      if (String(plan.steps[i].id) === String(id)) { step = plan.steps[i]; break; }
    }
    if (!step) return;
    if (step.locked) {
      YQ.toast('先完成前一步解锁', 1500);
      return;
    }
    if (YQ.isSheetOpen && YQ.isSheetOpen()) YQ.closeSheet();

    // S0 跟读任务走独立沉浸式一句一屏，不再在首页内联展开三张句子卡。
    if (step.id === 's0-sentences') {
      startS0SentenceDrill();
      return;
    }

    var P = YQ.Progress;
    if (step.source && P && typeof P.runPlanStep === 'function') {
      var handled = false;
      try { handled = P.runPlanStep(step.source); } catch (e) { handled = false; }
      if (handled) return;
    }
    runLocalStageStep(step);
  });

  YQ.action('s0SentenceDone', function () {
    var on = toggleDailyFlag('sentences');
    YQ.toast(on ? '已记录今日跟读 ✓' : '已取消跟读标记');
    YQ.render();
  });

  YQ.action('s0SentCheck', function (el) {
    var idx = parseInt(el && el.getAttribute ? el.getAttribute('data-idx') : '-1', 10);
    if (!(idx >= 0 && idx < 3)) return;
    var P = YQ.Progress;
    var res = null;
    if (P && typeof P.toggleS0Sentence === 'function') {
      try { res = P.toggleS0Sentence(idx); } catch (e) { res = null; }
    }
    if (!res || typeof res.done !== 'boolean') {
      var on = toggleDailyFlag('sentences');
      res = { done: on, count: on ? 1 : 0, allDone: on };
    }
    if (res.done) {
      if (P && typeof P.pulseGain === 'function') {
        try { P.pulseGain('lesson', { note: '跟读打卡 ' + res.count + '/3' }); } catch (e2) {}
      }
      YQ.toast(res.allDone ? '✓ 3 句跟读任务全部达成！' : ('已打卡第 ' + (idx + 1) + ' 句 (' + res.count + '/3)'));
    } else {
      YQ.toast('已取消第 ' + (idx + 1) + ' 句打卡 (' + res.count + '/3)');
    }
    YQ.render();
  });

  YQ.action('s0Speak', function (el) {
    var text = el.getAttribute('data-text') || '';
    if (!text || typeof YQ.speak !== 'function') return;
    var rate = parseFloat(el.getAttribute('data-rate'));
    if (!(rate > 0)) rate = 0.72;
    var reading = el.getAttribute('data-reading') || '';
    var karaEl = document.getElementById('s0d-kara');
    if (!karaEl && el.closest) {
      var wrap = el.closest('.qc-sent') || el.closest('.s0d-card') || el.closest('.quest-card');
      if (wrap) karaEl = wrap.querySelector('.kara-box, [data-kara]');
    }
    YQ.speak(text, {
      el: el,
      user: true,
      isJa: true,
      rate: rate,
      reading: reading,
      karaokeEl: karaEl
    });
  });

  YQ.action('dailyLesson', startDailyLesson);

  YQ.action('lessonBack', function () {
    YQ.back('/learn/lessons');
  });

  YQ.action('dailyWords', startDailyWords);

  YQ.action('dailyQuiz', startDailyQuiz);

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

  // 字号切换：写入 core 的设置与本地缓存，立即缩放 rem 基准并同步分段控件。
  YQ.action('setFontSize', function (el) {
    var v = el && el.getAttribute ? el.getAttribute('data-v') : 'normal';
    if (['compact', 'normal', 'large'].indexOf(v) < 0) v = 'normal';
    state.settings.fontSize = v;
    try { localStorage.setItem('yakiquiz.fz', v); } catch (e) {}
    document.documentElement.setAttribute('data-fz', v);
    var fzBtn = document.querySelector('.tb-fz');
    if (fzBtn) fzBtn.textContent = v === 'large' ? '大字' : (v === 'compact' ? '紧凑' : '标准');
    var segs = document.querySelectorAll('.fz-seg .seg-btn');
    for (var i = 0; i < segs.length; i++) {
      var on = segs[i].getAttribute('data-v') === v;
      segs[i].classList.toggle('on', on);
      segs[i].setAttribute('aria-pressed', String(on));
    }
    YQ.save(true);
    YQ.toast(v === 'large' ? '已切换大字护眼' : (v === 'compact' ? '已切换紧凑字号' : '已切换标准舒适字号'), 1400);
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
      return '<button class="ex-row" data-act="speak" data-ja="1" data-text="' + esc(v.w) + '" data-reading="' + esc(v.r) + '">' +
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

  YQ.action('practiceStageStart', function (el) {
    var stage = el && el.getAttribute ? (el.getAttribute('data-stage') || '') : '';
    if (!/^N[1-5]$/.test(stage)) {
      stage = currentStageInfo().stage;
      if (!/^N[1-5]$/.test(stage)) stage = 'N5';
    }
    var count = el && el.getAttribute ? parseInt(el.getAttribute('data-count'), 10) : 8;
    if (!(count > 0)) count = 8;
    var qs = stageInheritedGrammarQuestions(stage, count);
    if (!qs.length) { YQ.toast('本阶段题库准备中，稍后再试'); return; }
    if (global.YQ_QUIZ && typeof global.YQ_QUIZ.startGrammar === 'function') {
      global.YQ_QUIZ.startGrammar({
        title: '本阶段语法练习',
        subtitle: stage + ' · ' + qs.length + ' 题 · 承接主线',
        questions: qs,
        level: stage,
        mode: 'stage'
      });
    }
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

  // ---------- 3-minute micro-learning actions ----------
  YQ.action('setDailyGoalMin', function (el) {
    var value = parseInt(el && el.getAttribute ? el.getAttribute('data-v') : '3', 10);
    if (value !== 3 && value !== 6 && value !== 12) return;
    writeDailyGoalMin(value);
    YQ.haptic(6);
    YQ.toast('今日轻量目标已设为 ' + value + ' 分钟', 1500);
    YQ.render();
    if (YQ.isSheetOpen && YQ.isSheetOpen()) openGoalSheet();
  });

  // ---------- calm /home sheets + immersive S0 drill actions ----------
  YQ.action('closeSheet', function () {
    YQ.closeSheet();
  });

  YQ.action('openStagePicker', function () {
    var P = YQ.Progress;
    if (P && typeof P.openStageModal === 'function') {
      try { P.openStageModal(); return; } catch (e) { /* fall through to sheet */ }
    }
    var rows = STAGES.map(function (st) {
      return '<button type="button" class="hm-sheet-step" data-act="pickHomeStage" data-v="' + st.id + '">' +
        '<span class="hm-sheet-no">' + esc(st.id) + '</span>' +
        '<span class="hm-sheet-main"><b>' + esc(st.label) + '</b></span>' +
        '<span class="hm-sheet-stamp">切换</span>' +
      '</button>';
    }).join('');
    YQ.openSheet(
      '<div class="hm-sheet">' +
        '<div class="hm-sheet-kicker">STARTING POINT // 学习起点</div>' +
        '<div class="hm-sheet-title">切换学习阶段</div>' +
        '<p class="hm-sheet-sub">已学内容会按阶段继承，不会清空任何记录。</p>' +
        '<div class="hm-sheet-steps">' + rows + '</div>' +
        '<button type="button" class="btn ghost wide hm-sheet-close" data-act="closeSheet">收起</button>' +
      '</div>',
      { tall: true }
    );
  });

  YQ.action('pickHomeStage', function (el) {
    var stage = el && el.getAttribute ? el.getAttribute('data-v') : '';
    if (!/^(S0|N[1-5])$/.test(stage)) return;
    var P = YQ.Progress;
    var ok = false;
    if (P && typeof P.setStartStage === 'function') {
      try { ok = P.setStartStage(stage); } catch (e) { ok = false; }
    }
    if (!ok && /^N[1-5]$/.test(stage)) {
      state.settings.level = stage;
      YQ.save();
    }
    YQ.closeSheet();
    YQ.render();
    YQ.toast(stage === 'S0' ? '已按零基础从五十音排课' : '已按 ' + stage + ' 起步排课', 1600);
  });

  YQ.action('openGoalSheet', openGoalSheet);

  YQ.action('openHomeProgress', function () {
    homeProgressSheet();
  });

  YQ.action('openStepReview', function (el) {
    var id = el && el.getAttribute ? el.getAttribute('data-step-id') : '';
    openStepReviewSheet(id);
  });

  YQ.action('homeExtraDrill', function () {
    var info = activeStageInfo();
    if (info && info.stage === 'S0') {
      openKanaMode('sprint');
      return;
    }
    var level = info && info.stage && /^N[1-5]$/.test(info.stage) ? info.stage : (state.settings.level || 'N5');
    if (!/^N[1-5]$/.test(level)) level = 'N5';
    var questions = microGrammarQuestions(level, 5);
    if (!questions.length) {
      YQ.toast('这个级别的题库暂时没有题目');
      return;
    }
    if (!global.YQ_QUIZ || typeof global.YQ_QUIZ.startGrammar !== 'function') {
      YQ.toast('练习模块正在加载，请稍后再试');
      return;
    }
    global.YQ_QUIZ.startGrammar({
      title: level + ' 微刷 · 再来一局',
      subtitle: '5 题 · 约 2 分钟',
      questions: questions,
      level: level,
      mode: 'micro'
    });
  });

  YQ.action('s0DrillNext', function () {
    var list = s0DrillSentences();
    if (!list.length) { YQ.go('/home', true); return; }
    if (s0Drill.done) return;
    if (s0Drill.index < list.length - 1) {
      s0Drill.index += 1;
      YQ.haptic(8);
      YQ.render();
      return;
    }
    s0Drill.done = true;
    try { markAllS0SentencesDone(); } catch (e) { markDailyFlag('sentences'); }
    YQ.haptic(16);
    YQ.render();
    YQ.toast('✓ 今日 3 句跟读完成，任务已通关！', 1800);
  });

  YQ.action('s0DrillExit', function () {
    if (s0Drill.timer) {
      clearTimeout(s0Drill.timer);
      s0Drill.timer = null;
    }
    YQ.go('/home', true);
  });

  YQ.action('s0DrillHome', function () {
    if (s0Drill.timer) {
      clearTimeout(s0Drill.timer);
      s0Drill.timer = null;
    }
    YQ.go('/home', true);
  });

  YQ.action('practiceMicroLevel', function (el) {
    var value = el && el.getAttribute ? el.getAttribute('data-v') : '';
    if (!/^N[1-5]$/.test(value)) return;
    practiceMicroLevel = value;
    YQ.haptic(6);
    YQ.render();
  });

  YQ.action('practiceMicro5', function () {
    var level = practiceMicroLevelValue();
    var picked = microGrammarQuestions(level, 5);
    if (!picked.length) {
      YQ.toast('这个级别的题库暂时没有题目');
      return;
    }
    if (!global.YQ_QUIZ || typeof global.YQ_QUIZ.startGrammar !== 'function') {
      YQ.toast('练习模块正在加载，请稍后再试');
      return;
    }
    YQ_QUIZ.startGrammar({
      title: level + ' 语法微刷',
      level: level,
      mode: 'micro',
      questions: picked
    });
  });

  YQ.action('practiceExam', function () {
    var level = state.settings.level;
    if (!/^N[1-5]$/.test(level)) level = 'N5';
    var questions = D.randomQuestions(level, 20);
    if (!questions.length) {
      YQ.toast('这个级别的题库暂时没有题目');
      return;
    }
    if (!global.YQ_QUIZ || typeof global.YQ_QUIZ.startGrammar !== 'function') {
      YQ.toast('练习模块正在加载，请稍后再试');
      return;
    }
    YQ_QUIZ.startGrammar({
      title: level + ' 模拟考',
      subtitle: '模拟考模式 · ' + questions.length + ' 题',
      questions: questions,
      level: level,
      mode: 'exam'
    });
  });

  YQ.action('kanaTab', function (el) {
    var value = el && el.getAttribute ? el.getAttribute('data-v') : 'drill';
    kanaScreenTab = value === 'table' ? 'table' : 'drill';
    YQ.haptic(6);
    YQ.render();
  });

  YQ.action('kanaMicro5', function () {
    if (!global.YQ_QUIZ || typeof global.YQ_QUIZ.startDrill !== 'function') {
      YQ.toast('练习模块正在加载，请稍后再试');
      return;
    }
    var all = allKanaPairs();
    var picks = kanaNextGroup(all, 5);
    if (!picks.length) {
      YQ.toast('五十音数据还在准备');
      return;
    }
    var questions = picks.map(function (pair, idx) {
      var others = YQ.sample(all.filter(function (x) { return x.hira !== pair.hira; }), 3);
      if (idx % 2 === 1) {
        var listenOptions = YQ.shuffle([pair.hira].concat(others.map(function (o) { return o.hira; })));
        return {
          drill: true,
          head: '🎧',
          hint: '听发音，选出正确的平假名',
          options: listenOptions,
          answer: listenOptions.indexOf(pair.hira),
          explain: '读作 ' + pair.romaji + '，写作 ' + pair.hira + ' / ' + pair.kata,
          speak: pair.hira,
          isKana: true,
          autoSpeak: true,
          replay: true
        };
      }
      var readingOptions = YQ.shuffle([pair.romaji].concat(others.map(function (o) { return o.romaji; })));
      return {
        drill: true,
        head: pair.hira + ' / ' + pair.kata,
        hint: '这个假名的读音是？',
        options: readingOptions,
        answer: readingOptions.indexOf(pair.romaji),
        explain: pair.hira + ' / ' + pair.kata + ' 读作 ' + pair.romaji,
        speak: pair.hira,
        isKana: true,
        autoSpeak: false
      };
    });
    YQ_QUIZ.startDrill({
      title: '继续下一组假名',
      subtitle: '5 字 · 约 3 分钟 · 平片同步',
      questions: questions,
      level: 'kana'
    });
  });

  YQ.action('wordsTab', function (el) {
    var value = el && el.getAttribute ? el.getAttribute('data-v') : 'drill';
    wordsScreenTab = value === 'dict' ? 'dict' : 'drill';
    YQ.haptic(6);
    YQ.render();
  });

  YQ.action('wordsMicro5', function () {
    var level = microWordLevelValue();
    var picks = pickMicroWords(level, 5);
    if (!picks.length) {
      YQ.toast('当前级别还没有可用单词');
      return;
    }
    var engine = global.YQ_SRS;
    if (engine && typeof engine.ensureEnrolled === 'function') {
      picks.forEach(function (v) {
        var key = engine.vocabKey ? engine.vocabKey(v.w, v.r) : ('v:' + v.w + '|' + v.r);
        engine.ensureEnrolled(key, {
          type: 'v', w: v.w, r: v.r, m: v.m, lv: v.lv || v.l || level, ex: v.ex || ''
        });
      });
      if (typeof engine.flush === 'function') engine.flush();
    }
    flash = { deck: picks, i: 0, flipped: false, known: 0, micro: true };
    YQ.go('/flash');
  });

  YQ.action('toggleLessonView', function () {
    lessonMicro.view = lessonMicro.view === 'full' ? 'micro' : 'full';
    YQ.haptic(6);
    YQ.render();
  });

  YQ.action('lessonCardGo', function (el) {
    var l = findLessonById(lessonMicro.id);
    if (!l) return;
    ensureLessonMicro(l);
    var deck = lessonMicro.deck || buildLessonMicroDeck(l);
    var delta = parseInt(el && el.getAttribute ? el.getAttribute('data-d') : '1', 10);
    if (delta !== -1 && delta !== 1) delta = 1;
    var next = lessonMicro.index + delta;
    if (next < 0) next = 0;
    if (next > deck.length - 1) next = deck.length - 1;
    lessonMicro.index = next;
    if ((deck[next] && deck[next].type === 'final') || next >= deck.length - 1) markLessonComplete(l);
    YQ.haptic(8);
    YQ.render();
  });

  YQ.action('lessonCheckPick', function (el) {
    var checkId = el && el.getAttribute ? el.getAttribute('data-cid') : '';
    var pick = parseInt(el && el.getAttribute ? el.getAttribute('data-i') : '-1', 10);
    var l = findLessonById(lessonMicro.id);
    if (!l || !checkId || !(pick >= 0)) return;
    ensureLessonMicro(l);
    var checks = [];
    for (var i = 0; i < lessonMicro.deck.length; i++) {
      if (lessonMicro.deck[i].type === 'check') {
        checks = lessonMicro.deck[i].checks || [];
        break;
      }
    }
    var chk = null;
    for (var c = 0; c < checks.length; c++) {
      if (checks[c].id === checkId) { chk = checks[c]; break; }
    }
    if (!chk) return;
    if (lessonMicro.answers[checkId]) return;

    var ok = pick === chk.answer;
    lessonMicro.answers[checkId] = { pick: pick, ok: ok };

    var wrap = document.querySelector('[data-check-wrap="' + checkId + '"]');
    if (wrap) {
      var options = wrap.querySelectorAll('.ls-opt');
      for (var j = 0; j < options.length; j++) {
        var optionIndex = parseInt(options[j].getAttribute('data-i'), 10);
        options[j].classList.add('locked');
        var mark = options[j].querySelector('.ls-opt-mark');
        if (optionIndex === chk.answer) {
          options[j].classList.add('ok');
          if (mark) mark.textContent = '✓';
        } else if (optionIndex === pick) {
          options[j].classList.add('bad');
          if (mark) mark.textContent = '✕';
        }
        options[j].setAttribute('aria-pressed', optionIndex === pick ? 'true' : 'false');
      }
      var feedback = wrap.querySelector('.ls-check-fb');
      if (feedback) {
        feedback.hidden = false;
        feedback.className = 'ls-check-fb ' + (ok ? 'on-ok' : 'on-bad');
        var title = feedback.querySelector('[data-fb-title]');
        if (title) {
          title.textContent = ok ? '✓ 答对了 · 已自动朗读' : '✕ 差一点 · 正确答案已标绿';
        }
      }
    }

    YQ.haptic(ok ? 12 : 18);
    var speakText = chk.speakText || chk.ja || '';
    if (speakText && typeof YQ.speak === 'function') {
      YQ.speak(speakText, { user: true, isJa: true, reading: chk.rd || '' });
    }
    if (!ok) YQ.toast('别急，看完解析再进下一张', 1600);
  });

  YQ.action('lessonMicroComplete', function () {
    var l = findLessonById(lessonMicro.id);
    if (!l) return;
    markLessonComplete(l);
    var fromHome = !!(YQ.prevPath && YQ.prevPath() === '/home');
    if (fromHome) {
      lessonMicro = { id: null, index: 0, answers: {}, view: 'micro', deck: null, guideTried: false };
      YQ.toast('✓ 已通关，今日任务已推进', 1600);
      YQ.back('/home');
      return;
    }
    var next = nextLessonOf(l);
    if (next) {
      lessonMicro = { id: next.i, index: 0, answers: {}, view: 'micro', deck: null, guideTried: false };
      YQ.toast('✓ 已通关，进入下一课', 1600);
      YQ.go('/lesson/' + next.i);
      return;
    }
    lessonMicro = { id: null, index: 0, answers: {}, view: 'micro', deck: null, guideTried: false };
    YQ.toast('✓ 已通关，本阶段课程已全部走完', 1800);
    YQ.go('/learn/lessons');
  });

  YQ.action('lessonMicroDrill', function (el) {
    var l = findLessonById(el && el.getAttribute ? (el.getAttribute('data-id') || lessonMicro.id) : lessonMicro.id);
    if (!l) return;
    markLessonComplete(l);
    var level = l.lv === 'S0' ? 'N5' : (l.lv || 'N5');
    var questions = [];
    if (YQ.Progress && typeof YQ.Progress.getLessonGrammarQuestions === 'function') {
      try { questions = YQ.Progress.getLessonGrammarQuestions(l) || []; } catch (e) { questions = []; }
    }
    if (!questions.length) questions = microGrammarQuestions(level, 5);
    questions = YQ.sample(questions, Math.min(5, questions.length));
    if (!questions.length) {
      YQ.toast('这一课的配套题正在准备，先去语法题库看看');
      YQ.go('/practice');
      return;
    }
    if (!global.YQ_QUIZ || typeof global.YQ_QUIZ.startGrammar !== 'function') {
      YQ.toast('练习模块正在加载，请稍后再试');
      return;
    }
    YQ_QUIZ.startGrammar({
      title: l.t + ' · 配套微刷',
      subtitle: '5 题 · 约 2 分钟',
      questions: questions,
      level: level,
      mode: 'micro'
    });
  });

  YQ.action('lessonNext', function (el) {
    var l = findLessonById(el && el.getAttribute ? (el.getAttribute('data-id') || lessonMicro.id) : lessonMicro.id);
    if (!l) return;
    markLessonComplete(l);
    var next = nextLessonOf(l);
    if (next) {
      lessonMicro = { id: next.i, index: 0, answers: {}, view: 'micro', deck: null, guideTried: false };
      YQ.toast('✓ 已通关，进入下一课', 1600);
      YQ.go('/lesson/' + next.i);
    } else {
      YQ.go('/learn/lessons');
    }
  });

  if (global.document && global.document.addEventListener) {
    global.document.addEventListener('toggle', function (event) {
      var target = event && event.target;
      if (target && target.classList && target.classList.contains('hg-fold-panel')) {
        practiceFoldOpen = !!target.open;
      }
    }, true);
  }

  global.YQ_SCREENS = { bindInputs: bindInputs, home: home, flash: flashScreen };

  YQ.route('/home', home);
  YQ.route('/s0-sentences', s0SentenceDrillScreen);
  YQ.route('/daily', dailyScreen);
  YQ.route('/learn', learnKana);
  YQ.route('/learn/kana', learnKana); // alias: drill 返回 / guide 深链兼容
  YQ.route('/learn/words', learnWords);
  // 汉字页统一由 lab.js 的 kanjiScreen 提供（同时注册 /kanji 与 /learn/kanji）。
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
