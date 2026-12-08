/* YakiQuiz — offline 6-tier evolving streak flame badge.
   Pure ES5, inline SVG + injected CSS only. No network, no external assets.
   Exposes window.YQ_STREAK_BADGE = { getTier, renderIconSvg, renderHomeStrip,
   openGallery, ensureStyles }. */
(function (global) {
  'use strict';

  if (global.YQ_STREAK_BADGE) return;

  var doc = global.document;
  var STYLE_ID = 'yq-streak-badge-style';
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

  function esc(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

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
    if (fn) {
      try { return fn.call(node, selector); } catch (e) { return false; }
    }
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
      ' role="img" focusable="false" aria-label="' + esc(tier.code + ' · ' + tier.name) + '"' +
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
    ensureStyles();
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
      ' aria-label="' + esc(aria) + '" style="' + tierVars(tier) + '">' +
      '<span class="sb-home-icon">' + icon + '</span>' +
      '<span class="sb-home-body">' +
      '<span class="sb-home-top">' +
      '<span class="sb-home-title">' + title + '</span>' +
      '<span class="sb-home-tag">' + esc(tier.code + ' · ' + tier.name) + '</span>' +
      '</span>' +
      '<span class="sb-home-sub">' + esc(nextEvolutionText(tier)) + '</span>' +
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
      '<span class="sb-g-code">' + esc(tier.code) + '</span>' +
      '<span class="sb-g-state' + stateClass + '">' + esc(stateText) + '</span>' +
      '</div>' +
      '<div class="sb-g-art">' + icon + '</div>' +
      '<div class="sb-g-name">' + esc(tier.name) + '</div>' +
      '<div class="sb-g-range">' + esc(tier.range) + '</div>' +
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
      '<div class="sb-g-summary">' + summaryLead + ' · 当前 <strong>' + esc(tier.code + ' ' + tier.name) + '</strong></div>' +
      '<div class="sb-g-next">' + esc(galleryNextText(tier)) + '</div>' +
      '<div class="sb-g-pips" aria-hidden="true">' + pips + '</div>' +
      '</div>' +
      '<div class="sb-g-grid">' + cards + '</div>' +
      '<div class="sb-g-foot"><button type="button" class="sb-g-done" data-sb-close>知道了</button></div>' +
      '</div>';
  }

  function openGallery(days) {
    ensureStyles();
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
      try { galleryLastFocus = doc.activeElement; } catch (e) { galleryLastFocus = null; }
    }

    modal.innerHTML = galleryHtml(tier);
    modal.classList.add('open');
    modal.setAttribute('aria-hidden', 'false');
    if (doc.body && doc.body.classList) doc.body.classList.add('sb-gallery-lock');

    var focusTarget = modal.querySelector('.sb-g-done');
    if (focusTarget && focusTarget.focus) {
      try { focusTarget.focus(); } catch (e2) {}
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
      try { galleryLastFocus.focus(); } catch (e) {}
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
        : (global.YQ && typeof global.YQ.streak === 'function' ? global.YQ.streak() : 0);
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
   *  Injected styles
   * ------------------------------------------------------------------ */

  var CSS = [
    /* ---- shared tier colour plumbing ---- */
    '.sb-home-strip,.sb-home-strip *,.sb-home-strip *:before,.sb-home-strip *:after,',
    '.sb-gallery,.sb-gallery *,.sb-gallery *:before,.sb-gallery *:after{box-sizing:border-box;}',
    '.sb-home-strip,.sb-g-panel,.sb-g-card{--sb-text-accent:var(--sb-ink,#55585F);}',
    ':root[data-theme="dark"] .sb-home-strip,',
    ':root[data-theme="dark"] .sb-g-panel,',
    ':root[data-theme="dark"] .sb-g-card{--sb-text-accent:var(--sb-ink-dark,#CBD5E1);}',
    '.sb-flame-svg{display:block;overflow:visible;flex:0 0 auto;}',
    '.sb-flame-svg[data-sb-motion="off"] *{animation:none !important;}',

    /* ---- home strip ---- */
    '.sb-home-strip{display:flex;align-items:center;gap:calc(9px * var(--fz,1));width:100%;height:58px;min-height:58px;',
    'margin:0;padding:0 10px 0 9px;border:1px solid var(--line);border-left:2px solid var(--sb-accent,var(--line));',
    'background:var(--card);color:var(--ink);font-family:inherit;text-align:left;position:relative;overflow:hidden;',
    '-webkit-appearance:none;appearance:none;cursor:pointer;',
    'transition:background-color .2s ease,border-color .2s ease,transform .12s ease;}',
    '.sb-home-strip:active{background:var(--surface-2,#ECECE8);transform:translateY(1px);}',
    '.sb-home-strip:focus-visible{outline:2px solid var(--hg-volt,#D4E100);outline-offset:2px;}',
    '.sb-home-icon{width:42px;height:42px;flex:0 0 42px;display:flex;align-items:center;justify-content:center;',
    'border:1px solid var(--sb-accent-line);background:var(--sb-accent-soft);position:relative;overflow:hidden;}',
    '.sb-home-icon:before{content:"";position:absolute;left:0;top:0;width:8px;height:8px;',
    'border-left:2px solid var(--sb-accent);border-top:2px solid var(--sb-accent);opacity:.82;pointer-events:none;}',
    '.sb-home-icon:after{content:"";position:absolute;right:0;bottom:0;width:8px;height:8px;',
    'border-right:2px solid var(--sb-accent);border-bottom:2px solid var(--sb-accent);opacity:.82;pointer-events:none;}',
    '.sb-home-body{display:flex;flex-direction:column;justify-content:center;gap:3px;flex:1 1 auto;min-width:0;}',
    '.sb-home-top{display:flex;align-items:center;gap:6px;min-width:0;overflow:hidden;}',
    '.sb-home-title{font-size:calc(13px * var(--fz,1));line-height:1.15;font-weight:800;letter-spacing:.2px;',
    'white-space:nowrap;flex:0 0 auto;}',
    '.sb-home-title b{font-family:var(--font-mono,monospace);font-size:calc(14px * var(--fz,1));font-weight:800;',
    'color:var(--sb-text-accent);}',
    '.sb-home-tag{display:inline-flex;align-items:center;height:calc(16px * var(--fz,1));min-width:0;max-width:100%;',
    'padding:0 calc(5px * var(--fz,1));border:1px solid var(--sb-accent-line);background:var(--sb-accent-soft);',
    'color:var(--sb-text-accent);font-family:var(--font-mono,monospace);font-size:calc(9px * var(--fz,1));',
    'line-height:1;font-weight:800;letter-spacing:.3px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;',
    'flex:0 1 auto;}',
    '.sb-home-sub{font-size:calc(11px * var(--fz,1));line-height:1.25;color:var(--ink2);white-space:nowrap;',
    'overflow:hidden;text-overflow:ellipsis;}',
    '.sb-home-cue{flex:0 0 auto;display:flex;align-items:center;gap:2px;padding-left:calc(8px * var(--fz,1));',
    'border-left:1px solid var(--line);font-family:var(--font-mono,monospace);',
    'font-size:calc(10px * var(--fz,1));font-weight:700;letter-spacing:.4px;color:var(--ink2);white-space:nowrap;}',
    '.sb-home-chev{font-family:var(--font-display,inherit);font-size:calc(15px * var(--fz,1));line-height:.8;',
    'color:var(--ink3,#7A7C83);transform:translateY(-1px);}',

    /* ---- gallery shell ---- */
    '.sb-gallery{position:fixed;left:0;top:0;right:0;bottom:0;width:100%;height:100%;z-index:960;display:none;',
    'align-items:center;justify-content:center;padding:14px;background:var(--modal-shade,rgba(20,20,24,.6));}',
    '.sb-gallery.open{display:flex;animation:sbFade .18s ease-out both;}',
    '.sb-g-panel{width:100%;max-width:430px;max-height:100%;',
    'max-height:calc(100vh - 28px - env(safe-area-inset-top,0px) - env(safe-area-inset-bottom,0px));',
    'display:flex;flex-direction:column;',
    'background:var(--card);border:1px solid var(--line-strong);border-top:3px solid var(--hg-volt,#D4E100);',
    'box-shadow:0 24px 70px rgba(0,0,0,.38);overflow:hidden;position:relative;',
    'animation:sbPanelRise .22s cubic-bezier(.2,.8,.25,1) both;}',
    '.sb-g-head{flex:0 0 auto;position:relative;padding:13px 14px 11px;border-bottom:1px solid var(--line);',
    'background:var(--card);overflow:hidden;}',
    '.sb-g-head:before{content:"";position:absolute;right:0;top:0;width:58px;height:58px;pointer-events:none;',
    'background-image:repeating-linear-gradient(135deg,var(--line) 0 1px,transparent 1px 5px);opacity:.55;}',
    '.sb-g-kicker{display:flex;align-items:center;gap:5px;padding-right:34px;font-family:var(--font-mono,monospace);',
    'font-size:calc(9px * var(--fz,1));font-weight:800;letter-spacing:.9px;color:var(--ink3,#7A7C83);',
    'line-height:1.2;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;position:relative;z-index:1;}',
    '.sb-g-kick-dot{width:6px;height:6px;flex:0 0 6px;background:var(--hg-volt,#D4E100);}',
    '.sb-g-kicker em{font-style:normal;color:var(--ink3,#7A7C83);opacity:.65;}',
    '.sb-g-x{position:absolute;top:9px;right:9px;width:28px;height:28px;display:flex;align-items:center;',
    'justify-content:center;padding:0;border:1px solid var(--line);background:transparent;color:var(--ink2);z-index:2;}',
    '.sb-g-x:active{background:var(--surface-2,#ECECE8);}',
    '.sb-g-title{font-size:calc(17px * var(--fz,1));line-height:1.2;font-weight:800;letter-spacing:.4px;',
    'color:var(--ink);margin-top:8px;padding-right:34px;position:relative;z-index:1;}',
    '.sb-g-summary{font-size:calc(11.5px * var(--fz,1));line-height:1.35;color:var(--ink2);margin-top:5px;',
    'position:relative;z-index:1;}',
    '.sb-g-summary b{font-family:var(--font-mono,monospace);font-size:calc(13px * var(--fz,1));color:var(--ink);}',
    '.sb-g-summary strong{font-weight:800;color:var(--sb-text-accent);}',
    '.sb-g-next{font-size:calc(10px * var(--fz,1));line-height:1.35;color:var(--ink3,#7A7C83);margin-top:4px;',
    'padding-left:6px;border-left:2px solid var(--sb-accent);position:relative;z-index:1;}',
    '.sb-g-pips{display:flex;align-items:flex-end;gap:3px;margin-top:9px;height:5px;position:relative;z-index:1;}',
    '.sb-g-pip{flex:1 1 0;height:3px;background:var(--line);transition:height .2s ease;}',
    '.sb-g-pip.is-on{background:var(--sb-pip);opacity:.6;}',
    '.sb-g-pip.is-current{height:5px;opacity:1;box-shadow:0 0 8px var(--sb-accent-soft);}',

    /* ---- gallery grid + cards ---- */
    '.sb-g-grid{flex:1 1 auto;min-height:0;overflow-y:auto;-webkit-overflow-scrolling:touch;display:grid;',
    'grid-template-columns:1fr 1fr;gap:8px;padding:12px;align-content:start;background:var(--bg);}',
    '.sb-g-card{position:relative;display:flex;flex-direction:column;align-items:center;gap:2px;min-height:120px;',
    'padding:8px 7px 9px;border:1px solid var(--line);background:var(--surface-soft,#F0F0ED);overflow:hidden;',
    'transition:background-color .2s ease,border-color .2s ease;}',
    '.sb-g-card.is-unlocked{background:var(--card);border-color:var(--sb-accent-line);}',
    '.sb-g-card.is-current{background:var(--signal-tint,#F5F8D4);border:2px solid var(--hg-volt,#D4E100);',
    'padding:8px 8px 9px;box-shadow:0 0 16px var(--sb-accent-soft);}',
    '.sb-g-card-top{display:flex;align-items:center;justify-content:space-between;gap:4px;width:100%;min-height:15px;}',
    '.sb-g-code{font-family:var(--font-mono,monospace);font-size:calc(9px * var(--fz,1));font-weight:800;',
    'letter-spacing:.5px;color:var(--ink3,#7A7C83);white-space:nowrap;}',
    '.sb-g-state{font-family:var(--font-mono,monospace);font-size:calc(8px * var(--fz,1));font-weight:800;',
    'letter-spacing:.2px;white-space:nowrap;}',
    '.sb-g-state-unlocked{color:var(--green,#18794E);}',
    '.sb-g-state-locked{color:var(--ink3,#7A7C83);}',
    '.sb-g-state-cur{background:var(--hg-volt,#D4E100);color:var(--accent-ink,#141416);padding:2px 4px;',
    'font-family:inherit;letter-spacing:.3px;}',
    '.sb-g-art{width:100%;height:56px;display:flex;align-items:center;justify-content:center;position:relative;',
    'margin-top:2px;}',
    '.sb-g-card.is-locked .sb-g-art{opacity:.26;filter:grayscale(1) contrast(.85);}',
    '.sb-g-name{font-size:calc(12.5px * var(--fz,1));line-height:1.2;font-weight:800;color:var(--ink);',
    'letter-spacing:.2px;margin-top:1px;white-space:nowrap;}',
    '.sb-g-range{font-family:var(--font-mono,monospace);font-size:calc(9px * var(--fz,1));line-height:1.2;',
    'color:var(--ink3,#7A7C83);white-space:nowrap;}',
    '.sb-g-card.is-locked .sb-g-name{color:var(--ink2);}',

    /* ---- gallery footer ---- */
    '.sb-g-foot{flex:0 0 auto;padding:10px;border-top:1px solid var(--line);background:var(--card);}',
    '.sb-g-done{display:block;width:100%;min-height:42px;border:0;background:var(--hg-volt,#D4E100);',
    'color:var(--accent-ink,#141416);font-family:inherit;font-size:calc(13px * var(--fz,1));font-weight:800;',
    'letter-spacing:3px;padding:0 10px;-webkit-appearance:none;appearance:none;}',
    '.sb-g-done:active{background:var(--hg-volt-d,#9EA800);}',
    'body.sb-gallery-lock{overflow:hidden !important;}',

    /* ---- motion ---- */
    '.sb-anim-flicker,.sb-anim-flicker-soft,.sb-anim-sway,.sb-anim-pulse,',
    '.sb-spark-a,.sb-spark-b,.sb-spark-c,.sb-spark-d{transform-box:fill-box;transform-origin:center;}',
    '.sb-anim-flicker{animation:sbFlicker 2.6s ease-in-out infinite;}',
    '.sb-anim-flicker-soft{animation:sbFlicker 3.5s ease-in-out infinite;}',
    '.sb-anim-sway{animation:sbSway 3.3s ease-in-out infinite;transform-origin:50% 92%;}',
    '.sb-anim-pulse{animation:sbPulse 2.8s ease-in-out infinite;}',
    '.sb-spark-a{animation:sbFloatA 2.2s ease-in-out infinite;}',
    '.sb-spark-b{animation:sbFloatB 2.8s ease-in-out .35s infinite;}',
    '.sb-spark-c{animation:sbFloatA 3.1s ease-in-out .7s infinite;}',
    '.sb-spark-d{animation:sbFloatB 2.5s ease-in-out 1.1s infinite;}',
    '.sb-idle-art{animation:none;}',
    '@keyframes sbFlicker{0%,100%{transform:scale(1) translateY(0);}35%{transform:scale(1.018,.987) translateY(.4px);}70%{transform:scale(.986,1.014) translateY(-.5px);}}',
    '@keyframes sbSway{0%,100%{transform:rotate(-1.4deg) translateY(0);}50%{transform:rotate(1.6deg) translateY(-.6px);}}',
    '@keyframes sbPulse{0%,100%{transform:scale(1);opacity:.78;}50%{transform:scale(1.035);opacity:1;}}',
    '@keyframes sbFloatA{0%,100%{transform:translateY(0);opacity:.9;}50%{transform:translateY(-2.6px);opacity:.35;}}',
    '@keyframes sbFloatB{0%,100%{transform:translateY(0);opacity:.75;}50%{transform:translateY(-3.4px);opacity:.3;}}',
    '@keyframes sbFade{from{opacity:0;}to{opacity:1;}}',
    '@keyframes sbPanelRise{from{opacity:0;transform:translateY(14px) scale(.985);}to{opacity:1;transform:translateY(0) scale(1);}}',
    '@media (prefers-reduced-motion: reduce){.sb-home-strip *,.sb-gallery *{animation:none !important;}}'
  ].join('');

  function ensureStyles() {
    if (!doc || !doc.head || !doc.createElement) return false;
    if (doc.getElementById && doc.getElementById(STYLE_ID)) return true;
    var style = doc.createElement('style');
    style.id = STYLE_ID;
    style.type = 'text/css';
    if (style.styleSheet) {
      style.styleSheet.cssText = CSS;
    } else if (doc.createTextNode) {
      style.appendChild(doc.createTextNode(CSS));
    } else {
      style.textContent = CSS;
    }
    doc.head.appendChild(style);
    return true;
  }

  /* ------------------------------------------------------------------ *
   *  Boot + public API
   * ------------------------------------------------------------------ */

  global.YQ_STREAK_BADGE = {
    getTier: getTier,
    renderIconSvg: renderIconSvg,
    renderHomeStrip: renderHomeStrip,
    openGallery: openGallery,
    ensureStyles: ensureStyles
  };

  if (doc) {
    ensureStyles();
    if (doc.addEventListener) {
      doc.addEventListener('click', handleDocumentClick, false);
      doc.addEventListener('keydown', handleDocumentKey, false);
    }
    if (doc.readyState === 'loading' && doc.addEventListener) {
      doc.addEventListener('DOMContentLoaded', ensureStyles, false);
    }
  }
})(window);
