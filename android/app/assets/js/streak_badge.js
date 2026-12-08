/* YakiQuiz — offline 6-tier evolving streak flame badge.
   Pure ES5, inline SVG + injected CSS only. No network, no external assets.
   Exposes window.YQ_STREAK_BADGE = { getTier, renderIconSvg, renderHomeStrip,
   openGallery, ensureStyles }. */
(function (global) {
  'use strict';

  if (global.YQ_STREAK_BADGE) return;

  var doc = global.document;
  var MODAL_ID = 'sb-gallery-modal';
  var SVG_SEQ = 0;
  var galleryLastFocus = null;

  /* ------------------------------------------------------------------ *
   *  Tier model
   * ------------------------------------------------------------------ */

  var TIERS = [
    {
      id: 'idle',
      code: 'LV.0',
      name: '待点燃',
      unlockAt: 0,
      nextAt: 1,
      accent: '#94A3B8',
      range: '0 天',
      inkLight: '#475569',
      inkDark: '#CBD5E1'
    },
    {
      id: 'spark',
      code: 'LV.1',
      name: '初燃微火',
      unlockAt: 1,
      nextAt: 3,
      accent: '#0EA5E9',
      range: '1–2 天',
      inkLight: '#0369A1',
      inkDark: '#7DD3FC'
    },
    {
      id: 'flame',
      code: 'LV.2',
      name: '琥珀跃焰',
      unlockAt: 3,
      nextAt: 7,
      accent: '#F97316',
      range: '3–6 天',
      inkLight: '#B45309',
      inkDark: '#FDBA74'
    },
    {
      id: 'blaze',
      code: 'LV.3',
      name: '炽红烈焰',
      unlockAt: 7,
      nextAt: 14,
      accent: '#EF4444',
      range: '7–13 天',
      inkLight: '#B91C1C',
      inkDark: '#FCA5A5'
    },
    {
      id: 'nova',
      code: 'LV.4',
      name: '极电苍炎',
      unlockAt: 14,
      nextAt: 30,
      accent: '#B5C200',
      range: '14–29 天',
      inkLight: '#5B6400',
      inkDark: '#E7F05A'
    },
    {
      id: 'inferno',
      code: 'MAX',
      name: '传说不灭',
      unlockAt: 30,
      nextAt: null,
      accent: '#A855F7',
      range: '30 天以上',
      inkLight: '#7E22CE',
      inkDark: '#D8B4FE'
    }
  ];

  function tierIndexForDays(days) {
    if (days < 1) return 0;
    if (days < 3) return 1;
    if (days < 7) return 2;
    if (days < 14) return 3;
    if (days < 30) return 4;
    return 5;
  }

  function tierSub(def, days) {
    switch (def.id) {
      case 'idle':
        return '完成 1 关点亮火种';
      case 'spark':
        return '再坚持 ' + (3 - days) + ' 天进化跃焰';
      case 'flame':
        return '再坚持 ' + (7 - days) + ' 天进化炽烈';
      case 'blaze':
        return '再坚持 ' + (14 - days) + ' 天进化极电苍炎';
      case 'nova':
        return '再坚持 ' + (30 - days) + ' 天进化传说';
      default:
        return '已达最高阶 · 持续保持连胜';
    }
  }

  function makeTier(def, days, index) {
    return {
      id: def.id,
      code: def.code,
      name: def.name,
      nextAt: def.nextAt,
      accent: def.accent,
      sub: tierSub(def, days),
      /* Extra helpers for callers that want richer copy/layout. */
      days: days,
      index: index,
      unlockAt: def.unlockAt,
      range: def.range,
      inkLight: def.inkLight,
      inkDark: def.inkDark
    };
  }

  function getTier(days) {
    var d = Math.max(0, Number(days) || 0);
    var index = tierIndexForDays(d);
    return makeTier(TIERS[index], d, index);
  }

  function findTierIndex(key) {
    var k = String(key || '');
    for (var i = 0; i < TIERS.length; i++) {
      if (TIERS[i].id === k || TIERS[i].code === k.toUpperCase()) return i;
    }
    return -1;
  }

  function resolveTier(input) {
    if (input && typeof input === 'object' && input.id) {
      if (typeof input.index === 'number' && TIERS[input.index] && TIERS[input.index].id === input.id) {
        return input;
      }
      var known = findTierIndex(input.id);
      if (known >= 0) {
        var knownDays = Math.max(0, Number(input.days) || TIERS[known].unlockAt);
        return makeTier(TIERS[known], knownDays, known);
      }
      return getTier(0);
    }
    if (typeof input === 'string') {
      var byName = findTierIndex(input);
      if (byName >= 0) return makeTier(TIERS[byName], TIERS[byName].unlockAt, byName);
      var numeric = Number(input);
      if (!isNaN(numeric)) return getTier(numeric);
      return getTier(0);
    }
    return getTier(input);
  }

  /* ------------------------------------------------------------------ *
   *  Small helpers
   * ------------------------------------------------------------------ */

  function hexRgb(hex) {
    var h = String(hex || '').replace('#', '');
    if (h.length === 3) h = h.charAt(0) + h.charAt(0) + h.charAt(1) + h.charAt(1) + h.charAt(2) + h.charAt(2);
    return [
      parseInt(h.slice(0, 2), 16) || 0,
      parseInt(h.slice(2, 4), 16) || 0,
      parseInt(h.slice(4, 6), 16) || 0
    ];
  }

  function rgba(hex, alpha) {
    var c = hexRgb(hex);
    return 'rgba(' + c[0] + ',' + c[1] + ',' + c[2] + ',' + alpha + ')';
  }

  function round2(n) {
    return Math.round(n * 100) / 100;
  }

  function starPath(cx, cy, radius) {
    var r = Number(radius) || 2;
    var s = r * 0.3;
    return 'M' + round2(cx) + ' ' + round2(cy - r) +
      'L' + round2(cx + s) + ' ' + round2(cy - s) +
      'L' + round2(cx + r) + ' ' + round2(cy) +
      'L' + round2(cx + s) + ' ' + round2(cy + s) +
      'L' + round2(cx) + ' ' + round2(cy + r) +
      'L' + round2(cx - s) + ' ' + round2(cy + s) +
      'L' + round2(cx - r) + ' ' + round2(cy) +
      'L' + round2(cx - s) + ' ' + round2(cy - s) +
      'Z';
  }

  function tierVars(tier) {
    return '--sb-accent:' + tier.accent +
      ';--sb-accent-soft:' + rgba(tier.accent, 0.12) +
      ';--sb-accent-line:' + rgba(tier.accent, 0.38) +
      ';--sb-ink:' + tier.inkLight +
      ';--sb-ink-dark:' + tier.inkDark +
      ';';
  }

  function nextEvolutionText(tier) {
    if (tier.id === 'idle') return '完成 1 关点亮火种';
    if (tier.id === 'inferno' || tier.nextAt == null) return '已达最高阶 · 持续保持连胜';
    var next = TIERS[tier.index + 1];
    if (!next) return '已达最高阶 · 持续保持连胜';
    return '再坚持 ' + (next.unlockAt - tier.days) + ' 天进化「' + next.name + '」';
  }

  function galleryNextText(tier) {
    if (tier.id === 'inferno' || tier.nextAt == null) return '已达最高阶 · 持续保持连胜';
    var next = TIERS[tier.index + 1];
    if (!next) return '已达最高阶 · 持续保持连胜';
    return '再坚持 ' + (next.unlockAt - tier.days) + ' 天解锁「' + next.code + ' ' + next.name + '」';
  }

  function sanitizeClass(value) {
    return String(value || '').replace(/[^A-Za-z0-9_\- ]/g, '').replace(/\s+/g, ' ').replace(/^\s+|\s+$/g, '');
  }

  function matchesSel(node, selector) {
    if (!node || node.nodeType !== 1) return false;
    var fn = node.matches || node.webkitMatchesSelector || node.msMatchesSelector;
    if (fn) return fn.call(node, selector);
    return false;
  }

  function closestMatch(node, selector) {
    var current = node;
    while (current && current !== doc) {
      if (matchesSel(current, selector)) return current;
      current = current.parentNode;
    }
    return null;
  }

  /* ------------------------------------------------------------------ *
   *  SVG icon builder
   * ------------------------------------------------------------------ */

  var FLAME_OUTER =
    'M24 4.5C25.5 10.5 32.5 12.5 33.5 17C34.8 21 36.5 23.5 36 27' +
    'C35.5 35 32.5 40.5 24 42C15.5 40.5 12.5 35 12 27' +
    'C11.5 23.5 13.2 21 15 16.5C17 11 22.5 10.5 24 4.5Z';

  var FLAME_CORE =
    'M24 20.5C25 24.5 29.8 26 30.4 29.2C31.2 32.5 30 35.8 24 38.4' +
    'C18 35.8 16.8 32.5 17.6 29.2C18.2 26 23 24.5 24 20.5Z';

  var FLAME_LEFT_TONGUE =
    'M16.4 21.4C14 24.2 12.8 27 13.4 30.2C14 33.4 16.1 36.2 19.6 37.6' +
    'C17.4 34.1 17.1 30.7 18.2 27.6C19 25.3 21 23.2 23.3 21.6' +
    'C20.8 21.9 18.5 21.7 16.4 21.4Z';

  var IDLE_OUTER =
    'M24 5C25.6 10.7 32.2 12.7 33.2 17.2C34.5 21.2 36.2 23.7 35.7 27.2' +
    'C35.2 35.2 32.2 40.7 24 42.2C15.8 40.7 12.8 35.2 12.3 27.2' +
    'C11.8 23.7 13.5 21.2 14.8 17.2C15.8 12.7 22.4 10.7 24 5Z';

  function linearGradient(id, stops, x1, y1, x2, y2) {
    var out = '<linearGradient id="' + id + '" x1="' + x1 + '" y1="' + y1 +
      '" x2="' + x2 + '" y2="' + y2 + '" gradientUnits="userSpaceOnUse">';
    for (var i = 0; i < stops.length; i++) {
      out += '<stop offset="' + stops[i][0] + '" stop-color="' + stops[i][1] + '"' +
        (stops[i][2] != null ? ' stop-opacity="' + stops[i][2] + '"' : '') + '/>';
    }
    return out + '</linearGradient>';
  }

  function radialGradient(id, stops, cx, cy, r) {
    var out = '<radialGradient id="' + id + '" cx="' + cx + '" cy="' + cy +
      '" r="' + r + '" gradientUnits="userSpaceOnUse">';
    for (var i = 0; i < stops.length; i++) {
      out += '<stop offset="' + stops[i][0] + '" stop-color="' + stops[i][1] + '"' +
        (stops[i][2] != null ? ' stop-opacity="' + stops[i][2] + '"' : '') + '/>';
    }
    return out + '</radialGradient>';
  }

  function buildDefs(tier, uid) {
    switch (tier.id) {
      case 'spark':
        return radialGradient(uid + '-halo', [['0%', '#38BDF8', '0.30'], ['100%', '#38BDF8', '0']], 24, 29, 20) +
          linearGradient(uid + '-flame', [['0%', '#38BDF8'], ['100%', '#0284C7']], 16, 7, 32, 41) +
          linearGradient(uid + '-core', [['0%', '#FFFFFF'], ['58%', '#E0F2FE'], ['100%', '#7DD3FC']], 24, 21, 24, 39);

      case 'flame':
        return radialGradient(uid + '-halo', [['0%', '#FACC15', '0.34'], ['100%', '#FACC15', '0']], 24, 29, 20) +
          linearGradient(uid + '-flame', [['0%', '#FACC15'], ['100%', '#F97316']], 16, 6, 32, 42) +
          linearGradient(uid + '-core', [['0%', '#FFFDF5'], ['58%', '#FDE047'], ['100%', '#FDBA74']], 24, 20, 24, 39);

      case 'blaze':
        return radialGradient(uid + '-halo', [['0%', '#EF4444', '0.28'], ['100%', '#EF4444', '0']], 24, 28, 21) +
          linearGradient(uid + '-tongue', [['0%', '#FACC15'], ['100%', '#EA580C']], 13, 21, 22, 38) +
          linearGradient(uid + '-flame', [['0%', '#FDE047'], ['45%', '#F97316'], ['100%', '#DC2626']], 14, 5, 34, 42) +
          linearGradient(uid + '-core', [['0%', '#FFFBEB'], ['52%', '#FDE047'], ['100%', '#FB923C']], 24, 20, 24, 39);

      case 'nova':
        return radialGradient(uid + '-halo', [['0%', '#10B981', '0.30'], ['100%', '#10B981', '0']], 24, 29, 21) +
          linearGradient(uid + '-ring', [['0%', '#ECF83A'], ['55%', '#B5C200'], ['100%', '#10B981']], 4, 4, 44, 44) +
          linearGradient(uid + '-flame', [['0%', '#ECF83A'], ['52%', '#D4E100'], ['100%', '#10B981']], 14, 5, 34, 42) +
          linearGradient(uid + '-core', [['0%', '#F7FFD6'], ['58%', '#ECF83A'], ['100%', '#D4E100']], 24, 20, 24, 39);

      case 'inferno':
        return radialGradient(uid + '-halo', [['0%', '#A855F7', '0.34'], ['100%', '#A855F7', '0']], 24, 26, 22) +
          radialGradient(uid + '-halo2', [['0%', '#EC4899', '0.22'], ['100%', '#EC4899', '0']], 24, 27, 14) +
          linearGradient(uid + '-ring', [['0%', '#FDE047'], ['55%', '#EC4899'], ['100%', '#8B5CF6']], 4, 4, 44, 44) +
          linearGradient(uid + '-flame', [['0%', '#FDE047'], ['55%', '#EC4899'], ['100%', '#8B5CF6']], 13, 6, 35, 42) +
          linearGradient(uid + '-core', [['0%', '#FFFBEB'], ['55%', '#FDE047'], ['100%', '#F472B6']], 24, 20, 24, 39) +
          linearGradient(uid + '-crown', [['0%', '#EC4899'], ['48%', '#FDE047'], ['100%', '#FFF7C2']], 24, 13, 24, 1);

      default:
        return '';
    }
  }

  function buildArt(tier, uid) {
    switch (tier.id) {
      case 'idle':
        return '<g class="sb-idle-art">' +
          '<path d="' + IDLE_OUTER + '" fill="none" stroke="#94A3B8" stroke-width="1.8" stroke-linejoin="round"/>' +
          '<path d="' + FLAME_CORE + '" fill="none" stroke="#94A3B8" stroke-width="1.1" stroke-linejoin="round" opacity="0.48"/>' +
          '<circle cx="24" cy="32" r="1.7" fill="#94A3B8"/>' +
          '</g>';

      case 'spark':
        return '<circle cx="24" cy="29" r="20" fill="url(#' + uid + '-halo)"/>' +
          '<g class="sb-anim-flicker-soft">' +
          '<path d="' + FLAME_OUTER + '" fill="url(#' + uid + '-flame)"/>' +
          '<path d="' + FLAME_CORE + '" fill="url(#' + uid + '-core)" opacity="0.92"/>' +
          '</g>';

      case 'flame':
        return '<circle cx="24" cy="29" r="20" fill="url(#' + uid + '-halo)"/>' +
          '<g class="sb-anim-flicker">' +
          '<path d="' + FLAME_OUTER + '" fill="url(#' + uid + '-flame)"/>' +
          '<path d="' + FLAME_CORE + '" fill="url(#' + uid + '-core)" opacity="0.94"/>' +
          '</g>';

      case 'blaze':
        return '<circle cx="24" cy="28" r="21" fill="url(#' + uid + '-halo)"/>' +
          '<g class="sb-anim-sway">' +
          '<path d="' + FLAME_LEFT_TONGUE + '" fill="url(#' + uid + '-tongue)" opacity="0.96"/>' +
          '<path d="' + FLAME_OUTER + '" fill="url(#' + uid + '-flame)"/>' +
          '<path d="' + FLAME_CORE + '" fill="url(#' + uid + '-core)" opacity="0.95"/>' +
          '</g>' +
          '<g transform="translate(37.4 13.6) rotate(45)">' +
          '<rect class="sb-spark-a" x="-1.5" y="-1.5" width="3" height="3" fill="#FDE047"/>' +
          '</g>' +
          '<g transform="translate(9.8 25.2) rotate(45)">' +
          '<rect class="sb-spark-b" x="-1.1" y="-1.1" width="2.2" height="2.2" fill="#F97316"/>' +
          '</g>';

      case 'nova':
        return '<circle cx="24" cy="29" r="21" fill="url(#' + uid + '-halo)"/>' +
          '<g class="sb-anim-pulse">' +
          '<path d="M24 3.2 44.8 24 24 44.8 3.2 24Z" fill="none" stroke="url(#' + uid + '-ring)" stroke-width="1.5"/>' +
          '<path d="M24 7.4 40.6 24 24 40.6 7.4 24Z" fill="none" stroke="#10B981" stroke-width="0.6" opacity="0.45"/>' +
          '<path d="M24 0.8v3.4M24 43.8v3.4M0.8 24h3.4M43.8 24h3.4" stroke="#D4E100" stroke-width="1.4" stroke-linecap="round" opacity="0.85"/>' +
          '</g>' +
          '<g class="sb-anim-flicker">' +
          '<path d="' + FLAME_OUTER + '" fill="url(#' + uid + '-flame)"/>' +
          '<path d="' + FLAME_CORE + '" fill="url(#' + uid + '-core)" opacity="0.94"/>' +
          '</g>' +
          '<g transform="translate(9.5 12.5) rotate(45)">' +
          '<rect class="sb-spark-a" x="-1.2" y="-1.2" width="2.4" height="2.4" fill="#ECF83A"/>' +
          '</g>' +
          '<g transform="translate(39.4 9.8) rotate(45)">' +
          '<rect class="sb-spark-b" x="-1" y="-1" width="2" height="2" fill="#D4E100"/>' +
          '</g>' +
          '<g transform="translate(41.2 35.2) rotate(45)">' +
          '<rect class="sb-spark-c" x="-0.9" y="-0.9" width="1.8" height="1.8" fill="#10B981"/>' +
          '</g>';

      case 'inferno':
        return '<circle cx="24" cy="26" r="22" fill="url(#' + uid + '-halo)"/>' +
          '<circle cx="24" cy="27" r="14" fill="url(#' + uid + '-halo2)"/>' +
          '<g class="sb-anim-pulse">' +
          '<circle cx="24" cy="25" r="20.2" fill="none" stroke="url(#' + uid + '-ring)" stroke-width="1.2" opacity="0.78"/>' +
          '<circle cx="24" cy="25" r="17" fill="none" stroke="#FDE047" stroke-width="0.6" stroke-linecap="round" stroke-dasharray="1.5 4" opacity="0.55"/>' +
          '</g>' +
          '<g class="sb-anim-sway">' +
          '<path d="' + FLAME_OUTER + '" fill="url(#' + uid + '-flame)"/>' +
          '<path d="' + FLAME_CORE + '" fill="url(#' + uid + '-core)" opacity="0.95"/>' +
          '</g>' +
          '<path d="M18.4 12.6 18.4 4.6 21.6 7.6 24 1.6 26.4 7.6 29.6 4.6 29.6 12.6Z" fill="url(#' + uid + '-crown)" stroke="#FFF2A8" stroke-width="0.45" stroke-linejoin="round" opacity="0.98"/>' +
          '<path class="sb-spark-a" d="' + starPath(8.6, 13.4, 2.6) + '" fill="#FDE047"/>' +
          '<path class="sb-spark-b" d="' + starPath(39.8, 10.6, 2.2) + '" fill="#EC4899"/>' +
          '<path class="sb-spark-c" d="' + starPath(7.2, 27.6, 1.8) + '" fill="#FDE047"/>' +
          '<path class="sb-spark-d" d="' + starPath(41.4, 31.4, 2.7) + '" fill="#A855F7"/>';

      default:
        return '';
    }
  }

  function renderIconSvg(input, opts) {
    opts = opts || {};
    var tier = resolveTier(input);
    var size = Math.max(12, Math.min(512, Math.round(Number(opts.size) || 48)));
    var motion = opts.motion !== false;
    var prefix = sanitizeClass(opts.idPrefix || 'sb-g').replace(/ /g, '-') || 'sb-g';
    var uid = prefix + '-' + tier.id + '-' + (++SVG_SEQ);

    return '<svg class="sb-flame-svg sb-svg-' + tier.id + '" xmlns="http://www.w3.org/2000/svg"' +
      ' viewBox="0 0 48 48" width="' + size + '" height="' + size + '"' +
      ' role="img" focusable="false" aria-label="' + global.YQ.esc(tier.code + ' · ' + tier.name) + '"' +
      ' data-sb-motion="' + (motion ? 'on' : 'off') + '">' +
      '<defs>' + buildDefs(tier, uid) + '</defs>' +
      buildArt(tier, uid) +
      '</svg>';
  }

  /* ------------------------------------------------------------------ *
   *  Home strip
   * ------------------------------------------------------------------ */

  function renderHomeStrip(days, opts) {
    opts = opts || {};
    var tier = getTier(days);
    var icon = renderIconSvg(tier, {
      size: 34,
      motion: opts.motion !== false,
      idPrefix: opts.idPrefix || 'sb-home'
    });
    var title = tier.id === 'idle'
      ? '开始今日连胜'
      : '连续 <b>' + tier.days + '</b> 天';
    var extraClass = sanitizeClass(opts.className);
    var cls = 'sb-home-strip sb-tier-' + tier.id + (extraClass ? ' ' + extraClass : '');
    var aria = (tier.id === 'idle' ? '开始今日连胜' : '连续 ' + tier.days + ' 天') +
      ' · ' + tier.code + ' ' + tier.name + ' · 打开连胜火种图鉴';

    return '<button type="button" class="' + cls + '"' +
      ' data-act="openStreakGallery" data-sb-days="' + tier.days + '" data-sb-tier="' + tier.id + '"' +
      ' aria-label="' + global.YQ.esc(aria) + '" style="' + tierVars(tier) + '">' +
      '<span class="sb-home-icon">' + icon + '</span>' +
      '<span class="sb-home-body">' +
      '<span class="sb-home-top">' +
      '<span class="sb-home-title">' + title + '</span>' +
      '<span class="sb-home-tag">' + global.YQ.esc(tier.code + ' · ' + tier.name) + '</span>' +
      '</span>' +
      '<span class="sb-home-sub">' + global.YQ.esc(nextEvolutionText(tier)) + '</span>' +
      '</span>' +
      '<span class="sb-home-cue">图鉴<span class="sb-home-chev">›</span></span>' +
      '</button>';
  }

  /* ------------------------------------------------------------------ *
   *  Evolution gallery
   * ------------------------------------------------------------------ */

  function galleryCardHtml(def, index, currentIndex, days) {
    var tier = makeTier(def, days, index);
    var unlocked = index <= currentIndex;
    var current = index === currentIndex;
    var stateText = current ? '当前形态' : (unlocked ? '✓ 已解锁' : '第 ' + def.unlockAt + ' 天解锁');
    var stateClass = current ? ' sb-g-state-cur' : (unlocked ? ' sb-g-state-unlocked' : ' sb-g-state-locked');
    var cardClass = 'sb-g-card' + (current ? ' is-current' : '') +
      (unlocked ? ' is-unlocked' : ' is-locked');
    var icon = renderIconSvg(tier, {
      size: 44,
      motion: unlocked,
      idPrefix: 'sb-gal'
    });

    return '<div class="' + cardClass + '" style="' + tierVars(tier) + '">' +
      '<div class="sb-g-card-top">' +
      '<span class="sb-g-code">' + global.YQ.esc(tier.code) + '</span>' +
      '<span class="sb-g-state' + stateClass + '">' + global.YQ.esc(stateText) + '</span>' +
      '</div>' +
      '<div class="sb-g-art">' + icon + '</div>' +
      '<div class="sb-g-name">' + global.YQ.esc(tier.name) + '</div>' +
      '<div class="sb-g-range">' + global.YQ.esc(tier.range) + '</div>' +
      '</div>';
  }

  function galleryHtml(tier) {
    var cards = '';
    for (var i = 0; i < TIERS.length; i++) {
      cards += galleryCardHtml(TIERS[i], i, tier.index, tier.days);
    }

    var pips = '';
    for (var j = 0; j < TIERS.length; j++) {
      var pipTier = makeTier(TIERS[j], tier.days, j);
      pips += '<i class="sb-g-pip' + (j <= tier.index ? ' is-on' : '') +
        (j === tier.index ? ' is-current' : '') +
        '" style="--sb-pip:' + pipTier.accent + '"></i>';
    }

    var summaryLead = tier.days === 0
      ? '尚未点燃'
      : '连续 <b>' + tier.days + '</b> 天';
    var xIcon = '<svg viewBox="0 0 12 12" width="12" height="12" aria-hidden="true" focusable="false">' +
      '<path d="M2 2 10 10M10 2 2 10" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="square"/></svg>';

    return '<div class="sb-g-panel" role="dialog" aria-modal="true" aria-labelledby="sb-g-title" tabindex="-1" style="' + tierVars(tier) + '">' +
      '<div class="sb-g-head">' +
      '<div class="sb-g-kicker"><span class="sb-g-kick-dot"></span>STREAK EVOLUTION <em>//</em> 连胜进化</div>' +
      '<button type="button" class="sb-g-x" data-sb-close aria-label="关闭图鉴">' + xIcon + '</button>' +
      '<div class="sb-g-title" id="sb-g-title">火种进化图鉴</div>' +
      '<div class="sb-g-summary">' + summaryLead + ' · 当前 <strong>' + global.YQ.esc(tier.code + ' ' + tier.name) + '</strong></div>' +
      '<div class="sb-g-next">' + global.YQ.esc(galleryNextText(tier)) + '</div>' +
      '<div class="sb-g-pips" aria-hidden="true">' + pips + '</div>' +
      '</div>' +
      '<div class="sb-g-grid">' + cards + '</div>' +
      '<div class="sb-g-foot"><button type="button" class="sb-g-done" data-sb-close>知道了</button></div>' +
      '</div>';
  }

  function openGallery(days) {
    if (!doc || !doc.body) return;
    var tier = getTier(days);
    var modal = doc.getElementById(MODAL_ID);
    var wasOpen = !!(modal && modal.classList && modal.classList.contains('open'));

    if (!modal) {
      modal = doc.createElement('div');
      modal.id = MODAL_ID;
      modal.className = 'sb-gallery';
      modal.setAttribute('aria-hidden', 'true');
      doc.body.appendChild(modal);
      modal.addEventListener('click', function (e) {
        if (e.target === modal) closeGallery(modal);
      }, false);
    }

    if (!wasOpen) {
      galleryLastFocus = doc.activeElement;
    }

    modal.innerHTML = galleryHtml(tier);
    modal.classList.add('open');
    modal.setAttribute('aria-hidden', 'false');
    if (doc.body && doc.body.classList) doc.body.classList.add('sb-gallery-lock');

    var focusTarget = modal.querySelector('.sb-g-done');
    if (focusTarget && focusTarget.focus) {
      focusTarget.focus();
    }
  }

  function closeGallery(modal) {
    if (!doc) return;
    var target = modal || doc.getElementById(MODAL_ID);
    if (!target) return;
    target.classList.remove('open');
    target.setAttribute('aria-hidden', 'true');
    if (doc.body && doc.body.classList) doc.body.classList.remove('sb-gallery-lock');
    if (galleryLastFocus && galleryLastFocus.focus) {
      galleryLastFocus.focus();
    }
    galleryLastFocus = null;
  }

  /* ------------------------------------------------------------------ *
   *  Delegated events (survive every screens.js re-render)
   * ------------------------------------------------------------------ */

  function handleDocumentClick(e) {
    var target = e.target;
    if (target && target.nodeType !== 1) target = target.parentNode;

    var opener = closestMatch(target, '[data-act="openStreakGallery"]');
    if (opener) {
      if (e.preventDefault) e.preventDefault();
      var raw = opener.getAttribute('data-sb-days');
      var days = raw != null && raw !== ''
        ? raw
        : global.YQ.streak();
      openGallery(days);
      return;
    }

    var closer = closestMatch(target, '[data-sb-close]');
    if (closer) {
      var modal = closestMatch(closer, '#' + MODAL_ID);
      if (modal) {
        if (e.preventDefault) e.preventDefault();
        closeGallery(modal);
      }
    }
  }

  function handleDocumentKey(e) {
    var key = e.key || '';
    if (key === 'Escape' || key === 'Esc' || e.keyCode === 27) {
      var modal = doc.getElementById(MODAL_ID);
      if (modal && modal.classList.contains('open')) closeGallery(modal);
    }
  }

  /* ------------------------------------------------------------------ *
  /* ------------------------------------------------------------------ *
   *  Boot + public API
   * ------------------------------------------------------------------ */

  global.YQ_STREAK_BADGE = {
    getTier: getTier,
    renderIconSvg: renderIconSvg,
    renderHomeStrip: renderHomeStrip,
    openGallery: openGallery,
    ensureStyles: function () {}
  };

  if (doc) {
    if (doc.addEventListener) {
      doc.addEventListener('click', handleDocumentClick, false);
      doc.addEventListener('keydown', handleDocumentKey, false);
    }
  }
})(window);
