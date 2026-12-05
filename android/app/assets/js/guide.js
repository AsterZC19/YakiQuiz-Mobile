/* YakiQuiz Android — Hypergryph Spotlight Visual Guide (crisp frame, brackets, beacon, arrow) */
(function (global) {
  'use strict';

  var YQ = global.YQ;
  if (!YQ) return;

  var SEEN_KEY = 'yq_guides_seen_v4';
  var seen = {};
  try { seen = JSON.parse(localStorage.getItem(SEEN_KEY) || '{}') || {}; } catch (e) { seen = {}; }
  function saveSeen() { try { localStorage.setItem(SEEN_KEY, JSON.stringify(seen)); } catch (e) {} }

  // `target` may list a primary [data-guide] hook followed by graceful
  // fallbacks. findTarget() tries each selector in order.
  var GUIDES = [
    {
      id: 'home', code: '01', name: '今日首页',
      steps: [
        {
          target: '[data-guide="home-spine"], .spine-card, .hero-card',
          title: '统一进阶脊柱 S0 → N1',
          body: '不会 → 巩固 统一成一条主线：自动继承上一步成果，右上角「切换起点」可随时切到零基础或 N5~N1。'
        },
        { target: '[data-guide="preview-words"]', title: '点词直接发声', body: '今日新词可直接点读试听 VOICEVOX 发音。' },
        { target: '.tb-menu', title: '全部功能菜单', body: '五十音、词库、汉字、系统课、自写朗读都在这里。' },
        { target: '.tb-guide', title: '随时重看引导', body: '首次自动弹一次，以后随时点这里重看。' }
      ]
    },
    {
      id: 'daily', code: '02', name: '每日学习',
      steps: [
        { target: '[data-guide="daily-next"]', title: '一键继续下一步', body: '自动跳到今天未完成的下一项任务。' },
        { target: '[data-guide="daily-t2"]', title: '今日 10 词', body: '点词预听，点下方按钮速记并自动加入复习。' }
      ]
    },
    {
      id: 'learn', code: '03', name: '五十音',
      steps: [
        {
          target: '[data-guide="kana-hero"], .kana-hero, .kana-card',
          title: '掌握度热力总览 & 推荐入口',
          body: '顶部四段热度条汇总平假名 / 片假名的掌握进度，并推荐今天最值得练的一组。'
        },
        {
          target: '[data-guide="kana-modes"], .drill-modes, .row-actions',
          title: '趣味新玩法',
          body: '60秒冲刺 / 近音听辨 / 薄弱专练：三种短时高效模式，随时开一局。'
        },
        {
          target: '[data-guide="kana-grid"], .kana-grid',
          title: '五十音热力总表',
          body: '点击看字源口诀与易混对比：每一格同时显示平假名、片假名与罗马音。'
        }
      ]
    },
    {
      id: 'words', code: '04', name: '词库词典',
      steps: [
        {
          target: '[data-guide="word-modes"], .drill-modes, .row-actions',
          title: '词库主动玩法',
          body: '字块拼词 & 卡片快刷：把单词拆成可拖拽的假名字块，或用三档评分快速过词。'
        },
        {
          target: '[data-guide="word-tabs"], .seg',
          title: '五十音十行分类 & 已学单词专区',
          body: 'あ〜わ十行快速索引，右侧专区集中回看所有学过的词。'
        },
        {
          target: '[data-guide="word-list"], .word-list',
          title: '单词发音与逐拍高亮',
          body: '点朗读后每个假名逐拍亮起，跟着高亮跟读，节奏和长音一眼看清。'
        }
      ]
    },
    {
      id: 'kanji', code: '05', name: '汉字',
      steps: [
        { target: '.kj-tabs', title: '分级查字', body: '覆盖 N5–N1 共 2,383 个常用汉字。' },
        { target: '.kj-grid', title: '看读音与组词', body: '点汉字查看音训读和可朗读例词，支持手写。' }
      ]
    },
    {
      id: 'lessons', code: '06', name: '系统课',
      steps: [
        { target: '.tabs-scroll', title: '六阶段路线', body: '按 S0 零基础 → N1 顺序推进 30 节系统课。' },
        { target: '.lesson-card', title: '点进上课', body: '内含例句点读、核心词表与随堂小测。' }
      ]
    },
    {
      id: 'review', code: '07', name: '遗忘复习',
      steps: [
        { target: '.seg', title: '三轮强化 / 闪卡', body: '默认三轮强化：每词必过听音选义、假名/罗马音、拼写三关。' },
        { target: '.srs-card', title: '答错自动重考', body: '3 关全过自动写入遗忘曲线，答错会穿插回来重练。' }
      ]
    },
    {
      id: 'practice', code: '08', name: '语法刷题',
      steps: [
        { target: '.seg', title: '切换刷题方式', body: '支持指定语法出题、随机/错题专练与记录回看。' },
        { target: '.card', title: '全句点读', body: '做题和交卷解析里的日语均可点击发声。' }
      ]
    },
    {
      id: 'lab', code: '09', name: '自写朗读',
      steps: [
        { target: '#lab-input', title: '输入或手写日语', body: '支持日语键盘与系统手写，写什么读什么。' },
        { target: '.lab-tools', title: '慢速与跟读', body: '支持 0.72× 慢速、循环 3 次与影子跟读。' },
        { target: '.seg', title: '查词与存生词', body: '切页签自动还原动词变形查词，或一键存生词本。' }
      ]
    }
  ];

  var GUIDE_MAP = {};
  GUIDES.forEach(function (g) { GUIDE_MAP[g.id] = g; });

  function guideIdForRoute(routeName) {
    if (!routeName || routeName === '/home') return 'home';
    if (routeName === '/daily') return 'daily';
    if (routeName === '/learn/kana') return 'learn';
    if (routeName === '/learn') return 'learn';
    if (routeName === '/learn/words') return 'words';
    if (routeName === '/learn/lessons') return 'lessons';
    if (routeName === '/kanji') return 'kanji';
    if (routeName === '/review') return 'review';
    if (routeName === '/practice') return 'practice';
    if (routeName === '/lab') return 'lab';
    return null;
  }

  var activeGuide = null;
  var activeStep = 0;
  var autoTimer = null;
  var posRaf = 0;
  var settleToken = 0;

  function pad2(n) { return (n < 10 ? '0' : '') + n; }

  var raf = global.requestAnimationFrame
    ? function (fn) { return global.requestAnimationFrame(fn); }
    : function (fn) { return setTimeout(function () { fn(Date.now()); }, 16); };
  var caf = global.cancelAnimationFrame
    ? function (id) { global.cancelAnimationFrame(id); }
    : function (id) { clearTimeout(id); };

  function ensureLayer() {
    var layer = document.getElementById('spot-layer');
    if (layer) return layer;
    layer = document.createElement('div');
    layer.id = 'spot-layer';
    layer.className = 'spot-layer guide-layer';
    layer.setAttribute('role', 'dialog');
    layer.setAttribute('aria-modal', 'true');
    layer.setAttribute('aria-label', '功能引导');
    layer.innerHTML =
      '<div id="guide-dim" class="spot-scrim guide-dim"></div>' +
      '<div id="spot-frame" class="spot-ring guide-spot-frame" aria-hidden="true">' +
        '<i class="guide-corner guide-corner-tl"></i>' +
        '<i class="guide-corner guide-corner-tr"></i>' +
        '<i class="guide-corner guide-corner-bl"></i>' +
        '<i class="guide-corner guide-corner-br"></i>' +
        '<span class="guide-beacon"></span>' +
        '<span class="guide-scan"></span>' +
      '</div>' +
      '<button type="button" id="spot-hole" class="spot-click-hole" aria-label="下一步"></button>' +
      '<div id="spot-card" class="spot-card guide-card" aria-live="polite"></div>';
    document.body.appendChild(layer);

    var dim = document.getElementById('guide-dim');
    if (dim) dim.addEventListener('click', function () { close(true); });
    var hole = document.getElementById('spot-hole');
    if (hole) hole.addEventListener('click', function () { nextStep(); });

    layer.addEventListener('click', function (event) {
      if (event.target === layer) close(true);
    });

    window.addEventListener('resize', scheduleReposition);
    window.addEventListener('orientationchange', scheduleReposition);
    window.addEventListener('scroll', scheduleReposition, true);
    if (global.visualViewport) {
      global.visualViewport.addEventListener('resize', scheduleReposition);
      global.visualViewport.addEventListener('scroll', scheduleReposition);
    }
    return layer;
  }

  function isVisible(el) {
    if (!el || el.nodeType !== 1) return false;
    var r = el.getBoundingClientRect();
    return r.width > 6 && r.height > 6;
  }

  function findTarget(selector) {
    if (!selector) return null;
    // Try the primary [data-guide] hook first, then each fallback.
    var parts = String(selector).split(',');
    for (var p = 0; p < parts.length; p++) {
      var part = parts[p].replace(/^\s+|\s+$/g, '');
      if (!part) continue;
      try {
        var list = document.querySelectorAll(part);
        for (var i = 0; i < list.length; i++) {
          if (isVisible(list[i])) return list[i];
        }
      } catch (e) { /* invalid selector: try the next fallback */ }
    }
    return null;
  }

  function scheduleReposition() {
    if (!activeGuide || posRaf) return;
    posRaf = raf(function () {
      posRaf = 0;
      reposition();
    });
  }

  // Follow layout / smooth-scroll movement for a short window after each step
  // so the frame never parks on the target's old coordinates.
  function settle(ms) {
    var token = ++settleToken;
    var end = Date.now() + (ms || 900);
    var last = 0;
    function tick() {
      if (token !== settleToken || !activeGuide) return;
      var now = Date.now();
      // 30fps is plenty for following a smooth scroll and avoids layout
      // thrash on low-end Android WebViews.
      if (now - last >= 32) {
        last = now;
        reposition();
      }
      if (now < end) raf(tick);
    }
    raf(tick);
  }

  function scrollTargetIntoView(el) {
    if (!el || typeof el.scrollIntoView !== 'function') return;
    var vh = window.innerHeight || 800;
    var r = el.getBoundingClientRect();
    if (r.top < 62 || r.bottom > vh - 84) {
      try {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      } catch (e) {
        try { el.scrollIntoView(); } catch (e2) {}
      }
      settle(1000);
    }
  }

  function centerCard(card, vw) {
    card.classList.add('centered', 'guide-centered');
    card.style.left = '';
    card.style.top = '';
    card.style.width = Math.min(vw - 32, 336) + 'px';
  }

  function reposition() {
    if (!activeGuide) return;
    var step = activeGuide.steps[activeStep];
    if (!step) return;
    var dim = document.getElementById('guide-dim');
    var frame = document.getElementById('spot-frame');
    var hole = document.getElementById('spot-hole');
    var card = document.getElementById('spot-card');
    var arrow = document.getElementById('spot-arrow');
    if (!frame || !hole || !card || !dim) return;

    var vw = document.documentElement.clientWidth || window.innerWidth || 412;
    var vh = window.innerHeight || document.documentElement.clientHeight || 800;
    var el = findTarget(step.target);

    if (!el) {
      dim.style.display = 'block';
      frame.style.display = 'none';
      hole.style.display = 'none';
      if (arrow) arrow.style.display = 'none';
      centerCard(card, vw);
      return;
    }

    var r = el.getBoundingClientRect();
    var pad = 6;
    var left = Math.max(6, r.left - pad);
    var right = Math.min(vw - 6, r.right + pad);
    var top = Math.max(6, r.top - pad);
    var bottom = Math.min(vh - 6, r.bottom + pad);
    var width = right - left;
    var height = bottom - top;

    // While a long smooth scroll is in flight the target can be fully
    // off-screen; show a clean dim + centred card until it arrives.
    if (width < 16 || height < 16) {
      dim.style.display = 'block';
      frame.style.display = 'none';
      hole.style.display = 'none';
      if (arrow) arrow.style.display = 'none';
      centerCard(card, vw);
      return;
    }

    dim.style.display = 'none';
    frame.style.display = 'block';
    hole.style.display = 'block';
    frame.style.top = top + 'px';
    frame.style.left = left + 'px';
    frame.style.width = width + 'px';
    frame.style.height = height + 'px';
    hole.style.top = top + 'px';
    hole.style.left = left + 'px';
    hole.style.width = width + 'px';
    hole.style.height = height + 'px';

    card.classList.remove('centered', 'guide-centered');
    var cardW = Math.min(vw - 24, 336);
    card.style.width = cardW + 'px';
    var targetCenterX = left + width / 2;
    var cardLeft = Math.max(12, Math.min(vw - cardW - 12, targetCenterX - cardW / 2));
    card.style.left = cardLeft + 'px';

    var cardH = Math.min(card.offsetHeight || 150, vh - 24);
    var spaceBelow = vh - bottom - 14;
    var spaceAbove = top - 14;
    var placeBelow = spaceBelow >= cardH + 8 || spaceBelow >= spaceAbove;
    var cardTop = placeBelow ? bottom + 10 : top - cardH - 10;
    cardTop = Math.max(10, Math.min(vh - cardH - 10, cardTop));
    card.style.top = cardTop + 'px';

    if (arrow) {
      var arrowX = Math.round(Math.max(16, Math.min(cardW - 16, targetCenterX - cardLeft)));
      arrow.style.display = 'block';
      arrow.style.left = (arrowX - 7) + 'px';
      arrow.className = 'guide-arrow ' + (placeBelow ? 'up' : 'down');
    }
  }

  function renderStep() {
    if (!activeGuide) return;
    var layer = ensureLayer();
    var card = document.getElementById('spot-card');
    if (!card) return;

    var steps = activeGuide.steps;
    var step = steps[activeStep] || steps[0];
    var isFirst = activeStep === 0;
    var isLast = activeStep >= steps.length - 1;

    var progress = '';
    for (var i = 0; i < steps.length; i++) {
      progress += '<i class="' + (i === activeStep ? 'on' : '') + '"></i>';
    }

    card.innerHTML =
      '<span id="spot-arrow" class="guide-arrow up" aria-hidden="true"></span>' +
      '<div class="guide-card-head">' +
        '<span class="guide-step-pill"><b>STEP ' + pad2(activeStep + 1) + '</b><em>/ ' + pad2(steps.length) + '</em></span>' +
        '<button type="button" class="guide-skip" data-act="guideSkip">跳过</button>' +
      '</div>' +
      '<div class="guide-progress" aria-hidden="true">' + progress + '</div>' +
      '<div class="spot-title guide-title">' + YQ.esc(step.title) + '</div>' +
      '<div class="spot-desc guide-desc">' + YQ.esc(step.body) + '</div>' +
      '<div class="guide-card-foot">' +
        '<button type="button" class="btn ghost xs guide-prev" data-act="guidePrev"' + (isFirst ? ' disabled' : '') + '>上一步</button>' +
        '<button type="button" class="btn primary xs guide-next" data-act="guideNext">' +
          (isLast ? '开始体验' : '下一步') + ' <b aria-hidden="true">→</b>' +
        '</button>' +
      '</div>';

    layer.classList.add('open');
    card.classList.remove('step-in');
    // Restart the brief fade for each step without moving the measured box.
    void card.offsetWidth;
    card.classList.add('step-in');

    var target = findTarget(step.target);
    scrollTargetIntoView(target);
    reposition();
    raf(reposition);
    settle(target ? 1000 : 220);
  }

  function nextStep() {
    if (!activeGuide) return;
    if (activeStep < activeGuide.steps.length - 1) {
      activeStep++;
      YQ.haptic(8);
      renderStep();
    } else {
      close(true);
    }
  }

  function prevStep() {
    if (activeGuide && activeStep > 0) {
      activeStep--;
      YQ.haptic(6);
      renderStep();
    }
  }

  function open(id) {
    var g = GUIDE_MAP[id];
    if (!g) { YQ.go('/guides'); return false; }
    if (autoTimer) { clearTimeout(autoTimer); autoTimer = null; }
    activeGuide = g;
    activeStep = 0;
    renderStep();
    return true;
  }

  function close(markDone) {
    if (markDone && activeGuide) {
      seen[activeGuide.id] = true;
      saveSeen();
      if (YQ.updateChrome) YQ.updateChrome();
    }
    activeGuide = null;
    settleToken++;
    if (posRaf) {
      caf(posRaf);
      posRaf = 0;
    }
    var layer = document.getElementById('spot-layer');
    if (layer) layer.classList.remove('open');
  }

  function maybeAutoShow(routeName) {
    if (autoTimer) { clearTimeout(autoTimer); autoTimer = null; }
    var id = guideIdForRoute(routeName);
    if (!id || seen[id]) return;
    autoTimer = setTimeout(function () {
      autoTimer = null;
      if (activeGuide) return;
      if (YQ.isSheetOpen && YQ.isSheetOpen()) return;
      if (YQ.isDrawerOpen && YQ.isDrawerOpen()) return;
      var cur = YQ.current ? YQ.current().name : '';
      if (guideIdForRoute(cur) !== id) return;
      open(id);
    }, 320);
  }

  function isOpen() {
    var layer = document.getElementById('spot-layer');
    return !!(layer && layer.classList.contains('open'));
  }

  function hasUnseen(routeName) {
    var id = guideIdForRoute(routeName);
    return !!(id && !seen[id]);
  }

  function resetAll() {
    seen = {};
    saveSeen();
    if (YQ.updateChrome) YQ.updateChrome();
  }

  function guidesScreen() {
    var routeByGuide = {
      home: '/home', daily: '/daily', learn: '/learn', words: '/learn/words',
      kanji: '/kanji', lessons: '/learn/lessons', review: '/review', practice: '/practice', lab: '/lab'
    };
    var rows = GUIDES.map(function (g) {
      var done = !!seen[g.id];
      return '<div class="guide-row">' +
        '<div class="gr-code">' + YQ.esc(g.code) + '</div>' +
        '<div class="gr-main"><b>' + YQ.esc(g.name) + '</b><span class="badge' + (done ? ' src-jlpt' : '') + '">' + (done ? '已看' : '未看') + '</span></div>' +
        '<button type="button" class="btn ghost xs" data-act="replayGuide" data-id="' + YQ.esc(g.id) + '" data-to="' + YQ.esc(routeByGuide[g.id]) + '">重看</button>' +
      '</div>';
    }).join('');

    return '<div class="pad">' +
      '<header class="page-head">' +
        '<div><h1>功能引导</h1></div>' +
        '<button type="button" class="btn ghost xs" data-act="resetGuides">全部重置</button>' +
      '</header>' +
      rows +
    '</div>';
  }

  YQ.route('/guides', guidesScreen);
  YQ.action('openPageGuide', function () {
    var cur = YQ.current ? YQ.current().name : '/home';
    var id = guideIdForRoute(cur);
    if (id) open(id); else YQ.go('/guides');
  });
  YQ.action('replayGuide', function (el) {
    var id = el.getAttribute('data-id');
    var to = el.getAttribute('data-to');
    if (to && YQ.current && YQ.current().name !== to) {
      YQ.go(to);
      setTimeout(function () { open(id); }, 320);
    } else {
      open(id);
    }
  });
  YQ.action('guideNext', nextStep);
  YQ.action('guidePrev', prevStep);
  YQ.action('guideSkip', function () { close(true); });
  YQ.action('resetGuides', function () {
    close(false);
    resetAll();
    YQ.toast('已重置全部引导');
    YQ.render();
  });

  document.addEventListener('keydown', function (event) {
    if (!activeGuide) return;
    if (event.key === 'Escape') { event.preventDefault(); close(true); }
    else if (event.key === 'ArrowRight') { event.preventDefault(); nextStep(); }
    else if (event.key === 'ArrowLeft') { event.preventDefault(); prevStep(); }
  });

  if (typeof YQ.reset === 'function') {
    var origReset = YQ.reset;
    YQ.reset = function () { resetAll(); return origReset.apply(this, arguments); };
  }

  global.YQ_GUIDE = {
    GUIDES: GUIDES,
    open: open,
    close: close,
    isOpen: isOpen,
    maybeAutoShow: maybeAutoShow,
    hasUnseen: hasUnseen,
    guideIdForRoute: guideIdForRoute,
    resetAll: resetAll
  };
})(window);