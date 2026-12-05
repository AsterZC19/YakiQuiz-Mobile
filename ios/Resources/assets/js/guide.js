/* YakiQuiz Android — Crisp, Zero-Fluff Element-Spotlight Guide with Directional Arrow */
(function (global) {
  'use strict';

  var YQ = global.YQ;
  if (!YQ) return;

  var SEEN_KEY = 'yq_guides_seen_v3';
  var seen = {};
  try { seen = JSON.parse(localStorage.getItem(SEEN_KEY) || '{}') || {}; } catch (e) { seen = {}; }
  function saveSeen() { try { localStorage.setItem(SEEN_KEY, JSON.stringify(seen)); } catch (e) {} }

  var GUIDES = [
    {
      id: 'home', code: '01', name: '今日首页',
      steps: [
        { target: '[data-guide="start-daily"]', title: '开始今日学习', body: '点这里按顺序完成：系统课 → 10 新词 → 5 题 → 复习。' },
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
        { target: '.kana-grid', title: '点假名发声', body: '点击听单音直读，查看例词并标记已掌握。' },
        { target: '.row-actions', title: '测验与手写', body: '左侧听音辨字，右侧打开田字格描红手写板。' }
      ]
    },
    {
      id: 'words', code: '04', name: '词库词典',
      steps: [
        { target: '.seg', title: '词典 / 已学单词', body: '左侧按五十音查全词库，右侧集中查看所有已学、已复习与收藏单词。' },
        { target: '.dict-kana-grid', title: '按假名行快速索引', body: '点 あ〜わ 任意一行快速定位该行单词，支持按 N5–N1 与关键词检索。' }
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
  var posTimer = null;

  function ensureLayer() {
    var layer = document.getElementById('spot-layer');
    if (layer) return layer;
    layer = document.createElement('div');
    layer.id = 'spot-layer';
    layer.className = 'spot-layer';
    layer.setAttribute('role', 'dialog');
    layer.setAttribute('aria-modal', 'true');
    layer.innerHTML =
      '<div id="spot-scrim" class="spot-scrim"></div>' +
      '<div id="spot-ring" class="spot-ring"></div>' +
      '<button type="button" id="spot-hole" class="spot-click-hole" aria-label="下一步"></button>' +
      '<div id="spot-card" class="spot-card"></div>';
    document.body.appendChild(layer);

    var scrim = document.getElementById('spot-scrim');
    if (scrim) scrim.addEventListener('click', function () { close(true); });
    var hole = document.getElementById('spot-hole');
    if (hole) hole.addEventListener('click', function () { nextStep(); });

    window.addEventListener('resize', reposition);
    window.addEventListener('scroll', reposition, true);
    return layer;
  }

  function findTarget(sel) {
    if (!sel) return null;
    try {
      var list = document.querySelectorAll(sel);
      for (var i = 0; i < list.length; i++) {
        var r = list[i].getBoundingClientRect();
        if (r.width > 4 && r.height > 4) return list[i];
      }
    } catch (e) {}
    return null;
  }

  function reposition() {
    if (!activeGuide) return;
    var step = activeGuide.steps[activeStep];
    if (!step) return;
    var scrim = document.getElementById('spot-scrim');
    var ring = document.getElementById('spot-ring');
    var hole = document.getElementById('spot-hole');
    var card = document.getElementById('spot-card');
    var arrow = document.getElementById('spot-arrow');
    if (!ring || !hole || !card || !scrim) return;

    var el = findTarget(step.target);
    var vw = window.innerWidth || 412;
    var vh = window.innerHeight || 800;

    if (!el) {
      scrim.style.display = 'block';
      ring.style.display = 'none';
      hole.style.display = 'none';
      if (arrow) arrow.style.display = 'none';
      card.classList.add('centered');
      card.style.left = '';
      card.style.top = '';
      return;
    }

    var r = el.getBoundingClientRect();
    var pad = 4;
    var top = Math.max(4, r.top - pad);
    var left = Math.max(4, r.left - pad);
    var width = Math.min(vw - 8, r.width + pad * 2);
    var height = Math.min(vh - 8, r.height + pad * 2);

    scrim.style.display = 'none';
    ring.style.display = 'block';
    ring.style.top = top + 'px';
    ring.style.left = left + 'px';
    ring.style.width = width + 'px';
    ring.style.height = height + 'px';

    hole.style.display = 'block';
    hole.style.top = top + 'px';
    hole.style.left = left + 'px';
    hole.style.width = width + 'px';
    hole.style.height = height + 'px';

    card.classList.remove('centered');
    var cardW = Math.min(vw - 28, 320);
    card.style.width = cardW + 'px';
    var targetCenterX = left + width / 2;
    var cardLeft = Math.max(14, Math.min(vw - cardW - 14, targetCenterX - cardW / 2));
    card.style.left = cardLeft + 'px';

    var cardH = card.offsetHeight || 140;
    var spaceBelow = vh - (top + height) - 16;
    var spaceAbove = top - 16;
    var placeBelow = spaceBelow >= cardH + 10 || spaceBelow >= spaceAbove;
    var cardTop = placeBelow
      ? Math.min(vh - cardH - 12, top + height + 12)
      : Math.max(12, top - cardH - 12);
    card.style.top = cardTop + 'px';

    if (arrow) {
      var arrowX = Math.max(14, Math.min(cardW - 22, targetCenterX - cardLeft - 6));
      arrow.style.display = 'block';
      arrow.style.left = arrowX + 'px';
      arrow.className = 'spot-arrow ' + (placeBelow ? 'up' : 'down');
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

    var el = findTarget(step.target);
    if (el && typeof el.scrollIntoView === 'function') {
      var r = el.getBoundingClientRect();
      var vh = window.innerHeight || 800;
      if (r.top < 58 || r.bottom > vh - 36) {
        try { el.scrollIntoView({ behavior: 'auto', block: 'center' }); } catch (e) {}
      }
    }

    card.innerHTML =
      '<div id="spot-arrow" class="spot-arrow up"></div>' +
      '<div class="gb-head">' +
        '<span class="spot-step-num">' + (activeStep + 1) + ' / ' + steps.length + '</span>' +
        '<button type="button" class="gb-skip" data-act="guideSkip">跳过</button>' +
      '</div>' +
      '<div class="spot-title">' + YQ.esc(step.title) + '</div>' +
      '<div class="spot-desc">' + YQ.esc(step.body) + '</div>' +
      '<div class="spot-foot">' +
        (isFirst ? '<span></span>' : '<button type="button" class="btn ghost xs" data-act="guidePrev">上一步</button>') +
        '<button type="button" class="btn primary xs" data-act="guideNext">' + (isLast ? '知道了' : '下一步 →') + '</button>' +
      '</div>';

    layer.classList.add('open');
    reposition();
    if (posTimer) clearTimeout(posTimer);
    posTimer = setTimeout(reposition, 100);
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
    if (posTimer) { clearTimeout(posTimer); posTimer = null; }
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
    }, 280);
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
  YQ.action('guidePrev', function () {
    if (activeGuide && activeStep > 0) { activeStep--; renderStep(); }
  });
  YQ.action('guideSkip', function () { close(true); });
  YQ.action('resetGuides', function () {
    resetAll();
    YQ.toast('已重置全部引导');
    YQ.render();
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
