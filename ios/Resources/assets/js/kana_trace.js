/* YakiQuiz Android — dual-script kana stroke-order animation + guided tracing */
(function (global) {
  'use strict';

  var SVG_NS = 'http://www.w3.org/2000/svg';
  var SAMPLE_N = 32;
  var USER_N = 24;
  var activeInstances = [];
  var strokeCache = (typeof Object.create === 'function') ? Object.create(null) : {};
  var samplerPath = null;
  var samplerSvg = null;
  var samplerTried = false;

  var doc = global.document;

  /* ------------------------------------------------------------------ */
  /* Small shared helpers                                                */
  /* ------------------------------------------------------------------ */

  function toChars(value) {
    var str = String(value == null ? '' : value);
    if (typeof Array.from === 'function') return Array.from(str);
    var out = [];
    for (var i = 0; i < str.length; i++) {
      var code = str.charCodeAt(i);
      if (code >= 0xD800 && code <= 0xDBFF && i + 1 < str.length) {
        var next = str.charCodeAt(i + 1);
        if (next >= 0xDC00 && next <= 0xDFFF) {
          out.push(str.slice(i, i + 2));
          i++;
          continue;
        }
      }
      out.push(str.charAt(i));
    }
    return out;
  }

  function hasStrokeChar(ch) {
    var map = global.YQ_KANA_STROKES;
    return !!(map && map[ch] && map[ch].length);
  }

  function hasStrokes(str) {
    var text = String(str || '');
    if (!text.length) return false;
    var chars = toChars(text);
    if (!chars.length) return false;
    for (var i = 0; i < chars.length; i++) {
      if (!hasStrokeChar(chars[i])) return false;
    }
    return true;
  }

  function strokeCount(str) {
    var map = global.YQ_KANA_STROKES;
    if (!map) return 0;
    var text = String(str || '');
    if (!text.length) return 0;
    var chars = toChars(text);
    var total = 0;
    for (var i = 0; i < chars.length; i++) {
      var list = map[chars[i]];
      if (list && list.length) total += list.length;
    }
    return total;
  }

  function clamp(value, min, max) {
    return value < min ? min : (value > max ? max : value);
  }

  function dist(a, b) {
    if (!a || !b) return Infinity;
    var dx = a.x - b.x;
    var dy = a.y - b.y;
    return Math.sqrt(dx * dx + dy * dy);
  }

  function polylineLength(points) {
    if (!points || points.length < 2) return 0;
    var total = 0;
    for (var i = 1; i < points.length; i++) total += dist(points[i - 1], points[i]);
    return total;
  }

  function resamplePolyline(points, count) {
    if (!points || !points.length) return [];
    if (points.length === 1) return [{ x: points[0].x, y: points[0].y }];
    var total = polylineLength(points);
    if (!(total > 0)) return [{ x: points[0].x, y: points[0].y }];
    var out = [];
    var segment = 0;
    var travelled = 0;
    var segmentLen = dist(points[0], points[1]);
    for (var i = 0; i < count; i++) {
      var target = count === 1 ? 0 : (total * i / (count - 1));
      while (segment < points.length - 2 && travelled + segmentLen < target) {
        travelled += segmentLen;
        segment++;
        segmentLen = dist(points[segment], points[segment + 1]);
      }
      var a = points[segment];
      var b = points[Math.min(segment + 1, points.length - 1)];
      var t = segmentLen > 0 ? (target - travelled) / segmentLen : 0;
      t = clamp(t, 0, 1);
      out.push({
        x: a.x + (b.x - a.x) * t,
        y: a.y + (b.y - a.y) * t
      });
    }
    return out;
  }

  function makeEl(tag, className, text) {
    var el = doc.createElement(tag);
    if (className) el.className = className;
    if (text != null) el.textContent = text;
    return el;
  }

  function svgEl(tag, attrs) {
    var el = doc.createElementNS(SVG_NS, tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (key) {
        el.setAttribute(key, attrs[key]);
      });
    }
    return el;
  }

  function addClass(el, name) {
    if (!el || !name) return;
    if (el.classList) el.classList.add(name);
    else {
      var old = ' ' + (el.className || '') + ' ';
      if (old.indexOf(' ' + name + ' ') < 0) el.className = (el.className ? el.className + ' ' : '') + name;
    }
  }

  function removeClass(el, name) {
    if (!el || !name) return;
    if (el.classList) el.classList.remove(name);
    else {
      el.className = (' ' + (el.className || '') + ' ').replace(' ' + name + ' ', ' ').replace(/^\s+|\s+$/g, '');
    }
  }

  function clearNode(el) {
    if (!el) return;
    while (el.firstChild) el.removeChild(el.firstChild);
  }

  /* ------------------------------------------------------------------ */
  /* Stepper skin                                                        */
  /* The shared sheet owns the base pad skin; the sequential single-     */
  /* canvas stepper (tabs + one generous square canvas + one tool row)   */
  /* is injected from here so no stylesheet outside this module needs    */
  /* to change.                                                          */
  /* ------------------------------------------------------------------ */

  var stepperStylesDone = false;

  function ensureStepperStyles() {
    if (stepperStylesDone || !doc || !doc.head) return;
    if (doc.getElementById('kt-stepper-style')) {
      stepperStylesDone = true;
      return;
    }
    var css = [
      /* One-screen stepper: a single 2-row header (tabs + slim meta line),
         one square canvas and one tool row. Every redundant banner strip is
         gone so the whole writing pad stays above the thumb dock. */
      '.kt-wrap.kt-compact{padding:8px 9px 9px;}',
      '.kt-wrap .kt-dual-tabs{display:flex;flex-wrap:nowrap;align-items:stretch;gap:6px;margin:0 0 4px;}',
      '.kt-wrap .kt-dual-tab{position:relative;flex:1 1 0;min-width:0;display:flex;align-items:center;justify-content:center;gap:5px;min-height:32px;padding:5px 6px;background:var(--surface-soft);border:1px solid var(--line);color:var(--ink2);font-family:inherit;font-size:11px;font-weight:700;line-height:1.2;letter-spacing:.02em;white-space:nowrap;text-align:center;cursor:pointer;-webkit-appearance:none;appearance:none;touch-action:manipulation;transition:background-color .15s ease,border-color .15s ease,color .15s ease;}',
      '.kt-wrap .kt-dual-tab:active{background:var(--surface-hover);}',
      '.kt-wrap .kt-dual-tab.on{background:var(--signal-tint);border-color:var(--signal);color:var(--ink);box-shadow:inset 0 0 0 1px var(--signal-border);}',
      '.kt-wrap .kt-dual-tab.done{border-color:var(--ok);}',
      '.kt-wrap .kt-dual-tab.done.on{background:rgba(45,198,83,.13);border-color:var(--ok);box-shadow:inset 0 0 0 1px rgba(45,198,83,.35);}',
      '.kt-wrap .kt-tab-num{flex:none;font-family:var(--font-display);font-size:12px;font-weight:800;line-height:1;color:var(--ink3);}',
      '.kt-wrap .kt-dual-tab.on .kt-tab-num{color:var(--ink);}',
      '.kt-wrap .kt-tab-script{flex:none;font-size:10px;font-weight:700;color:var(--ink3);}',
      '.kt-wrap .kt-dual-tab.on .kt-tab-script{color:var(--ink2);}',
      '.kt-wrap .kt-tab-char{flex:none;font-family:var(--font-jp);font-size:16px;font-weight:700;line-height:1;color:var(--ink);}',
      '.kt-wrap .kt-tab-check{display:none;flex:none;align-items:center;justify-content:center;width:14px;height:14px;margin-left:1px;background:var(--ok);color:var(--card);font-style:normal;font-size:9px;font-weight:800;line-height:1;}',
      '.kt-wrap .kt-dual-tab.done .kt-tab-check{display:inline-flex;}',
      '.kt-wrap .kt-dual-count{flex:none;align-self:center;display:inline-flex;align-items:center;padding:3px 7px;border:1px solid var(--line-strong);background:var(--surface-soft);font-family:var(--font-display);font-size:10.5px;font-weight:700;line-height:1;color:var(--ink2);white-space:nowrap;}',
      '.kt-wrap .kt-dual-count.done{border-color:var(--ok);background:rgba(45,198,83,.14);color:var(--ok);}',
      /* Ultra-slim 22px status line: left script·stroke-count, right step. */
      '.kt-wrap .kt-dual-status{display:flex;align-items:center;justify-content:space-between;gap:8px;height:22px;margin:0 0 4px;padding:0 2px;background:transparent;border:0;color:var(--ink3);font-size:10.5px;line-height:1;letter-spacing:.02em;white-space:nowrap;overflow:hidden;text-align:left;}',
      '.kt-wrap .kt-dual-status .kt-dual-meta{flex:1 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis;}',
      '.kt-wrap .kt-dual-status .kt-dual-step{flex:none;font-weight:700;color:var(--ink2);}',
      '.kt-wrap .kt-dual-status.flash{color:var(--ink);}',
      '.kt-wrap .kt-dual-status.flash .kt-dual-meta{font-weight:700;}',
      '.kt-wrap .kt-dual-status.done{color:var(--ok);}',
      '.kt-wrap .kt-dual-status.done .kt-dual-meta,.kt-wrap .kt-dual-status.done .kt-dual-step{color:var(--ok);font-weight:700;}',
      /* Square canvas sized to stay fully visible on 360x780 and 390x844. */
      '.kt-wrap .kt-pane{width:min(216px,56vw);max-width:100%;margin:6px auto;}',
      '.kt-wrap .kt-pane .kt-pad{border:0;background:transparent;padding:0;box-shadow:none;}',
      '.kt-wrap .kt-pane .kt-pad-head{display:none;}',
      '.kt-wrap .kt-pane .kt-stage{width:min(216px,56vw);height:min(216px,56vw);max-width:100%;margin:0 auto;}',
      '.kt-wrap .kt-pane .kt-hint{margin-top:4px;padding:0 1px;font-size:10px;line-height:1.3;min-height:13px;color:var(--ink3);}',
      '.kt-wrap .kt-tools{display:flex;flex-wrap:nowrap;gap:5px;width:100%;margin-top:6px;}',
      '.kt-wrap .kt-tool-btn{white-space:nowrap;flex:1;min-width:0;min-height:36px;padding:0 4px;font-size:11px;font-weight:700;line-height:1.15;}'
    ].join('');
    var style = doc.createElement('style');
    style.id = 'kt-stepper-style';
    style.appendChild(doc.createTextNode(css));
    doc.head.appendChild(style);
    stepperStylesDone = true;
  }

  /* ------------------------------------------------------------------ */
  /* Pure-math fallback sampler: M/m L/l C/c S/s/H/h/V/v/Z/z             */
  /* ------------------------------------------------------------------ */

  function fallbackSample(d) {
    var source = String(d || '');
    var tokens = source.match(/[a-zA-Z]|[-+]?(?:\d*\.\d+|\d+\.?)(?:[eE][-+]?\d+)?/g);
    if (!tokens || !tokens.length) {
      var emptyPts = [];
      for (var z = 0; z < SAMPLE_N; z++) emptyPts.push({ x: 0, y: 0 });
      return { len: 0, pts: emptyPts };
    }

    var subs = [];
    var sub = null;
    var cur = { x: 0, y: 0 };
    var subStart = { x: 0, y: 0 };
    var lastC2 = null;
    var lastWasCurve = false;
    var tokenAt = 0;
    var command = null;

    function isCommandToken(token) {
      return /^[A-Za-z]$/.test(token);
    }

    function ensureSub() {
      if (!sub) {
        sub = [{ x: cur.x, y: cur.y }];
        subs.push(sub);
        subStart = { x: cur.x, y: cur.y };
      }
    }

    function moveTo(x, y) {
      sub = [{ x: x, y: y }];
      subs.push(sub);
      cur = { x: x, y: y };
      subStart = { x: x, y: y };
      lastC2 = null;
      lastWasCurve = false;
    }

    function lineTo(x, y) {
      ensureSub();
      var p = { x: x, y: y };
      var previous = sub[sub.length - 1];
      if (!previous || previous.x !== x || previous.y !== y) sub.push(p);
      cur = p;
      lastC2 = null;
      lastWasCurve = false;
    }

    function cubicTo(x1, y1, x2, y2, x3, y3) {
      ensureSub();
      var p0 = { x: cur.x, y: cur.y };
      var approx = dist(p0, { x: x1, y: y1 }) + dist({ x: x1, y: y1 }, { x: x2, y: y2 }) + dist({ x: x2, y: y2 }, { x: x3, y: y3 });
      var steps = Math.max(8, Math.min(64, Math.ceil(approx / 3)));
      for (var s = 1; s <= steps; s++) {
        var t = s / steps;
        var mt = 1 - t;
        sub.push({
          x: mt * mt * mt * p0.x + 3 * mt * mt * t * x1 + 3 * mt * t * t * x2 + t * t * t * x3,
          y: mt * mt * mt * p0.y + 3 * mt * mt * t * y1 + 3 * mt * t * t * y2 + t * t * t * y3
        });
      }
      cur = { x: x3, y: y3 };
      lastC2 = { x: x2, y: y2 };
      lastWasCurve = true;
    }

    function readNumbers(count) {
      var values = [];
      for (var k = 0; k < count; k++) {
        if (tokenAt >= tokens.length || isCommandToken(tokens[tokenAt])) return null;
        var token = tokens[tokenAt++];
        var number = parseFloat(token);
        if (!isFinite(number)) return null;
        values.push(number);
      }
      return values;
    }

    while (tokenAt < tokens.length) {
      if (isCommandToken(tokens[tokenAt])) {
        command = tokens[tokenAt++];
        if (command === 'Z' || command === 'z') {
          ensureSub();
          if (cur.x !== subStart.x || cur.y !== subStart.y) lineTo(subStart.x, subStart.y);
          cur = { x: subStart.x, y: subStart.y };
          command = null;
          lastC2 = null;
          lastWasCurve = false;
          continue;
        }
      } else if (!command) {
        tokenAt++;
        continue;
      }

      var relative = command === command.toLowerCase();
      var upper = command.toUpperCase();

      if (upper === 'M') {
        var mv = readNumbers(2);
        if (!mv) break;
        var mx = relative ? cur.x + mv[0] : mv[0];
        var my = relative ? cur.y + mv[1] : mv[1];
        moveTo(mx, my);
        command = relative ? 'l' : 'L';
      } else if (upper === 'L') {
        var lv = readNumbers(2);
        if (!lv) break;
        lineTo(relative ? cur.x + lv[0] : lv[0], relative ? cur.y + lv[1] : lv[1]);
      } else if (upper === 'H') {
        var hv = readNumbers(1);
        if (!hv) break;
        lineTo(relative ? cur.x + hv[0] : hv[0], cur.y);
      } else if (upper === 'V') {
        var vv = readNumbers(1);
        if (!vv) break;
        lineTo(cur.x, relative ? cur.y + vv[0] : vv[0]);
      } else if (upper === 'C') {
        var cv = readNumbers(6);
        if (!cv) break;
        var baseX = cur.x;
        var baseY = cur.y;
        cubicTo(
          relative ? baseX + cv[0] : cv[0],
          relative ? baseY + cv[1] : cv[1],
          relative ? baseX + cv[2] : cv[2],
          relative ? baseY + cv[3] : cv[3],
          relative ? baseX + cv[4] : cv[4],
          relative ? baseY + cv[5] : cv[5]
        );
      } else if (upper === 'S') {
        var sv = readNumbers(4);
        if (!sv) break;
        var sbx = cur.x;
        var sby = cur.y;
        var c1x = (lastWasCurve && lastC2) ? (2 * sbx - lastC2.x) : sbx;
        var c1y = (lastWasCurve && lastC2) ? (2 * sby - lastC2.y) : sby;
        cubicTo(
          c1x,
          c1y,
          relative ? sbx + sv[0] : sv[0],
          relative ? sby + sv[1] : sv[1],
          relative ? sbx + sv[2] : sv[2],
          relative ? sby + sv[3] : sv[3]
        );
      } else {
        break;
      }
    }

    var edges = [];
    var total = 0;
    for (var a = 0; a < subs.length; a++) {
      var points = subs[a];
      for (var b = 1; b < points.length; b++) {
        var segLen = dist(points[b - 1], points[b]);
        if (segLen > 0) {
          edges.push({ a: points[b - 1], b: points[b], len: segLen, start: total });
          total += segLen;
        }
      }
    }

    if (!edges.length) {
      var anchor = (subs.length && subs[0].length) ? subs[0][0] : { x: 0, y: 0 };
      var flat = [];
      for (var q = 0; q < SAMPLE_N; q++) flat.push({ x: anchor.x, y: anchor.y });
      return { len: 0, pts: flat };
    }

    var sampled = [];
    var edgeAt = 0;
    for (var j = 0; j < SAMPLE_N; j++) {
      var target = total * (SAMPLE_N === 1 ? 0 : j / (SAMPLE_N - 1));
      while (edgeAt < edges.length - 1 && target > edges[edgeAt].start + edges[edgeAt].len) edgeAt++;
      var edge = edges[edgeAt];
      var frac = edge.len > 0 ? (target - edge.start) / edge.len : 0;
      frac = clamp(frac, 0, 1);
      sampled.push({
        x: edge.a.x + (edge.b.x - edge.a.x) * frac,
        y: edge.a.y + (edge.b.y - edge.a.y) * frac
      });
    }
    return { len: total, pts: sampled };
  }

  /* ------------------------------------------------------------------ */
  /* Sampling cache                                                      */
  /* ------------------------------------------------------------------ */

  function ensureSampler() {
    if (samplerPath || samplerTried || !doc) return samplerPath;
    if (!doc.body) return null;
    samplerTried = true;
    try {
      samplerSvg = doc.createElementNS(SVG_NS, 'svg');
      samplerSvg.setAttribute('width', '0');
      samplerSvg.setAttribute('height', '0');
      samplerSvg.setAttribute('aria-hidden', 'true');
      samplerSvg.setAttribute('style', 'position:fixed;left:-9999px;top:-9999px;width:0;height:0;overflow:hidden;pointer-events:none');
      samplerPath = doc.createElementNS(SVG_NS, 'path');
      samplerSvg.appendChild(samplerPath);
      doc.body.appendChild(samplerSvg);
    } catch (e) {
      samplerSvg = null;
      samplerPath = null;
    }
    return samplerPath;
  }

  function finishSample(d, len, pts) {
    if (!pts || !pts.length) {
      pts = [];
      for (var i = 0; i < SAMPLE_N; i++) pts.push({ x: 0, y: 0 });
    }
    var last = pts[pts.length - 1];
    var before = pts[Math.max(0, pts.length - 4)];
    var angle = Math.atan2(last.y - before.y, last.x - before.x);
    return {
      d: d,
      len: len,
      pts: pts,
      start: pts[0],
      end: last,
      dirAngle: angle
    };
  }

  function getStroke(d) {
    d = String(d || '');
    var key = '$' + d;
    if (strokeCache[key]) return strokeCache[key];

    var result = null;
    var pathEl = ensureSampler();
    if (pathEl) {
      try {
        pathEl.setAttribute('d', d);
        var total = pathEl.getTotalLength();
        if (total > 0 && isFinite(total)) {
          var pts = [];
          for (var i = 0; i < SAMPLE_N; i++) {
            var at = total * i / (SAMPLE_N - 1);
            var point = pathEl.getPointAtLength(at);
            if (!point || !isFinite(point.x) || !isFinite(point.y)) throw new Error('bad point');
            pts.push({ x: point.x, y: point.y });
          }
          result = finishSample(d, total, pts);
        }
      } catch (e) {
        result = null;
      }
    }

    if (!result) {
      var fallback = fallbackSample(d);
      result = finishSample(d, fallback.len, fallback.pts);
    }
    strokeCache[key] = result;
    return result;
  }

  /* ------------------------------------------------------------------ */
  /* Forgiving stroke matcher                                            */
  /* ------------------------------------------------------------------ */

  function evaluateStroke(uPts, uLen, ref, missCount) {
    var boost = 1 + Math.min(2, missCount) * 0.3;
    var isShort = ref.len < 24;
    var refGap = dist(ref.start, ref.end);
    var isLoopOrLong = ref.len > 95 || refGap < 22;
    var first = uPts.length ? uPts[0] : ref.start;
    var last = uPts.length ? uPts[uPts.length - 1] : first;
    var dStart = dist(first, ref.start);
    var dEnd = dist(last, ref.end);

    var u2r = Infinity;
    if (uPts.length && ref.pts.length) {
      var sum = 0;
      for (var i = 0; i < uPts.length; i++) {
        var nearest = Infinity;
        for (var j = 0; j < ref.pts.length; j++) {
          var dd = dist(uPts[i], ref.pts[j]);
          if (dd < nearest) nearest = dd;
        }
        sum += nearest;
      }
      u2r = sum / uPts.length;
    }

    var coverage = 0;
    if (uPts.length && ref.pts.length) {
      var threshold = (isShort ? 26 : 22) * boost;
      var covered = 0;
      for (var r = 0; r < ref.pts.length; r++) {
        var found = false;
        for (var u = 0; u < uPts.length; u++) {
          if (dist(ref.pts[r], uPts[u]) <= threshold) {
            found = true;
            break;
          }
        }
        if (found) covered++;
      }
      coverage = covered / ref.pts.length;
    }

    var forwardOk = false;
    if (refGap >= 18) {
      if (uPts.length >= 2) {
        var dot = (last.x - first.x) * (ref.end.x - ref.start.x) + (last.y - first.y) * (ref.end.y - ref.start.y);
        forwardOk = (dStart < dist(first, ref.end) + 8) && dot > -25;
      }
    } else {
      var ui = Math.min(6, uPts.length - 1);
      var ri = Math.min(6, ref.pts.length - 1);
      var initialDot = 0;
      if (ui >= 0 && ri >= 0) {
        initialDot = (uPts[ui].x - uPts[0].x) * (ref.pts[ri].x - ref.pts[0].x) +
          (uPts[ui].y - uPts[0].y) * (ref.pts[ri].y - ref.pts[0].y);
      }
      forwardOk = initialDot > -20 || (ref.len < 55 && refGap < 8);
    }

    var maxStart = (isShort ? 34 : 29) * boost;
    var maxEnd = (isShort ? 36 : (isLoopOrLong ? 38 : 32)) * boost;
    var maxAvg = (isShort ? 24 : 21) * boost;
    var minCov = isShort ? 0.42 : (isLoopOrLong ? 0.48 : 0.54);
    var lengthOk = uLen >= Math.min(10, ref.len * 0.35);

    var ok = !!(forwardOk && dStart <= maxStart && dEnd <= maxEnd && u2r <= maxAvg &&
      coverage >= minCov && lengthOk);
    var mercy = false;
    if (!ok && missCount >= 3 && u2r <= 30 && coverage >= 0.38 && uLen >= ref.len * 0.3) {
      ok = true;
      mercy = true;
    }

    var reason = mercy ? 'mercy' : (!forwardOk ? 'direction' : (dStart > maxStart ? 'start' : 'shape'));
    return {
      ok: ok,
      forwardOk: forwardOk,
      dStart: dStart,
      dEnd: dEnd,
      u2r: u2r,
      coverage: coverage,
      maxStart: maxStart,
      reason: reason,
      mercy: mercy
    };
  }

  /* ------------------------------------------------------------------ */
  /* Public API                                                          */
  /* ------------------------------------------------------------------ */

  function mountDualWidget(containerOrId, opts) {
    if (!doc) return null;
    var container = typeof containerOrId === 'string' ? doc.getElementById(containerOrId) : containerOrId;
    if (!container || container.nodeType !== 1) return null;

    if (container.__ktInstance && typeof container.__ktInstance.destroy === 'function') {
      try { container.__ktInstance.destroy(); } catch (e) {}
    }

    opts = opts || {};
    var hiraText = opts.hira == null ? '' : String(opts.hira);
    var kataText = opts.kata == null ? '' : String(opts.kata);
    var hiraOk = hasStrokes(hiraText);
    var kataOk = hasStrokes(kataText);
    if (!hiraOk && !kataOk) return null;

    var destroyed = false;
    var timers = [];
    var rafs = [];
    var autoStartTimer = 0;
    var dualAdvanceTimer = 0;
    var lastBothDone = false;
    var persisted = false;
    var listeners = [];
    var pads = [];
    var padBySide = { hira: null, kata: null };
    var activeSide = hiraOk ? 'hira' : 'kata';
    var wrap = null;
    var progEl = null;
    var statusEl = null;
    var metaEl = null;
    var stepEl = null;
    var statusFlashTimer = 0;
    var tabsEl = null;
    var onStateChange = typeof opts.onStateChange === 'function' ? opts.onStateChange : null;
    var onBothComplete = typeof opts.onBothComplete === 'function' ? opts.onBothComplete : null;

    function later(fn, delay) {
      if (destroyed) return 0;
      var id = setTimeout(function () {
        var at = timers.indexOf(id);
        if (at >= 0) timers.splice(at, 1);
        if (!destroyed) fn();
      }, delay);
      timers.push(id);
      return id;
    }

    function killTimer(id) {
      if (!id) return;
      clearTimeout(id);
      var at = timers.indexOf(id);
      if (at >= 0) timers.splice(at, 1);
    }

    function requestFrame(fn) {
      if (destroyed) return 0;
      var nativeRaf = (typeof global.requestAnimationFrame === 'function' &&
        typeof global.cancelAnimationFrame === 'function');
      var id;
      if (nativeRaf) {
        id = global.requestAnimationFrame(function (stamp) {
          var at = rafs.indexOf(id);
          if (at >= 0) rafs.splice(at, 1);
          if (!destroyed) fn(stamp);
        });
      } else {
        id = setTimeout(function () {
          var at = rafs.indexOf(id);
          if (at >= 0) rafs.splice(at, 1);
          if (!destroyed) fn(Date.now());
        }, 16);
      }
      rafs.push(id);
      return id;
    }

    function killFrame(id) {
      if (!id) return;
      if (typeof global.requestAnimationFrame === 'function' && typeof global.cancelAnimationFrame === 'function') {
        global.cancelAnimationFrame(id);
      } else {
        clearTimeout(id);
      }
      var at = rafs.indexOf(id);
      if (at >= 0) rafs.splice(at, 1);
    }

    function listen(target, type, fn, options) {
      target.addEventListener(type, fn, options);
      listeners.push({ target: target, type: type, fn: fn, options: options });
    }

    /* ---------------------- stepper navigation ---------------------- */

    // The slim status line always shows the active pad's script·stroke-count
    // on the left and the current step on the right. Completion / guidance
    // messages briefly flash across the same line, then revert — no extra
    // vertical block is ever inserted above the canvas.
    function updateDualMeta() {
      if (!statusEl || !metaEl || !stepEl) return;
      if (statusFlashTimer) { killTimer(statusFlashTimer); statusFlashTimer = 0; }
      removeClass(statusEl, 'flash');
      var pad = padBySide[activeSide] || pads[0];
      if (!pad) { metaEl.textContent = ''; stepEl.textContent = ''; return; }
      var scriptLabel = pad.side === 'hira' ? '平假名' : '片假名';
      var meta = scriptLabel + ' · ' + pad.totalStrokes + '画';
      if (pad.subChars.length > 1) {
        meta = scriptLabel + ' · ' + pad.text + ' · ' + (pad.subIdx + 1) + '/' + pad.subChars.length;
      }
      metaEl.textContent = meta;
      var step;
      if (pad.done) step = '✓ 已写完';
      else if (pad.demoing) step = '笔顺演示';
      else if (pad.locked) step = '✓ ' + pad.subChars[pad.subIdx];
      else {
        var list = currentStrokes(pad);
        var n = Math.max(1, list.length);
        step = '第 ' + Math.min(pad.curStroke + 1, n) + '/' + n + ' 笔';
      }
      stepEl.textContent = step;
      var doneCount = 0;
      for (var i = 0; i < pads.length; i++) if (pads[i].done) doneCount++;
      if (pads.length > 0 && doneCount === pads.length) addClass(statusEl, 'done');
      else removeClass(statusEl, 'done');
    }

    function setDualStatus(text, done) {
      if (!statusEl || !metaEl || !stepEl) return;
      var msg = text == null ? '' : String(text);
      if (!msg) { updateDualMeta(); return; }
      if (statusFlashTimer) { killTimer(statusFlashTimer); statusFlashTimer = 0; }
      metaEl.textContent = msg;
      stepEl.textContent = '';
      addClass(statusEl, 'flash');
      if (done) addClass(statusEl, 'done');
      else removeClass(statusEl, 'done');
      statusFlashTimer = later(function () {
        statusFlashTimer = 0;
        updateDualMeta();
      }, 1600);
    }

    function setInitialStatus() {
      updateDualMeta();
    }

    function refreshDualStatus() {
      updateDualMeta();
    }

    // Only one pane is laid out at a time. The idle pane keeps every SVG
    // node, traced stroke and completion flag alive for lossless switching.
    function updateTabs() {
      for (var i = 0; i < pads.length; i++) {
        var pad = pads[i];
        var on = !!activeSide && pad.side === activeSide;
        if (pad.paneEl) {
          pad.paneEl.style.display = on ? '' : 'none';
          if (on) addClass(pad.paneEl, 'on');
          else removeClass(pad.paneEl, 'on');
        }
        if (pad.tabEl) {
          if (on) addClass(pad.tabEl, 'on');
          else removeClass(pad.tabEl, 'on');
          if (pad.done) addClass(pad.tabEl, 'done');
          else removeClass(pad.tabEl, 'done');
          pad.tabEl.setAttribute('aria-selected', on ? 'true' : 'false');
          pad.tabEl.setAttribute('aria-label',
            (pad.side === 'hira' ? '① 平假名 ' : '② 片假名 ') + pad.text +
            (pad.done ? '，已完成' : '') + (on ? '，当前显示' : '，点击切换'));
        }
      }
      updateDualMeta();
    }

    function cancelDualAdvance() {
      if (dualAdvanceTimer) {
        killTimer(dualAdvanceTimer);
        dualAdvanceTimer = 0;
      }
    }

    function switchTab(side, options) {
      options = options || {};
      if (destroyed) return false;
      var pad = padBySide[side];
      if (!pad) return false;
      cancelAutoStart();
      if (options.cancelAdvance !== false) cancelDualAdvance();
      var previous = padBySide[activeSide];
      if (previous && previous !== pad) {
        if (previous.drawing) abortInk(previous);
        if (previous.demo) stopPadDemo(previous, false, true);
      }
      activeSide = side;
      updateTabs();
      if (!pad.done) setActivePad(pad);
      if (options.play && !pad.done && !pad.locked && !pad.demo) {
        startPadDemo(pad, { mode: 'manual', chrome: true });
      }
      return true;
    }

    function scheduleDualAdvance(target, delay) {
      cancelDualAdvance();
      if (!target || target.done) return;
      dualAdvanceTimer = later(function () {
        dualAdvanceTimer = 0;
        if (destroyed || target.done) return;
        switchTab(target.side, { cancelAdvance: false });
        replayActive();
      }, delay);
    }

    function replayActive() {
      if (destroyed) return;
      var pad = padBySide[activeSide] || pads[0];
      if (!pad) return;
      stopSequence();
      cancelAllPadDemos();
      if (pad.locked) commitPadAdvance(pad);
      setActivePad(pad);
      startPadDemo(pad, { mode: 'manual', chrome: true });
    }

    /* ------------------------- geometry UI ------------------------- */

    function currentStrokes(pad) {
      return pad.subStrokes[pad.subIdx] || [];
    }

    function currentStroke(pad) {
      var list = currentStrokes(pad);
      return list[pad.curStroke] || null;
    }

    function allStrokes(pad) {
      var result = [];
      for (var i = 0; i < pad.subStrokes.length; i++) {
        for (var j = 0; j < pad.subStrokes[i].length; j++) result.push(pad.subStrokes[i][j]);
      }
      return result;
    }

    function makePath(d, className) {
      var path = svgEl('path', { 'class': className, d: d, fill: 'none' });
      path.setAttribute('pointer-events', 'none');
      return path;
    }

    function renderGhost(pad) {
      clearNode(pad.ghostLayer);
      var list = currentStrokes(pad);
      for (var i = 0; i < list.length; i++) {
        pad.ghostLayer.appendChild(makePath(list[i].d, 'kt-ghost'));
      }
      pad.ghostLayer.style.display = pad.ghostOn ? '' : 'none';
    }

    function pulseStartMarker(pad) {
      renderStage(pad);
      var dot = pad.markerLayer.querySelector('.kt-start-dot');
      if (!dot) return;
      dot.setAttribute('class', 'kt-start-dot pulse');
      later(function () {
        if (dot.parentNode) dot.setAttribute('class', 'kt-start-dot');
      }, 380);
    }

    function renderStage(pad) {
      renderGhost(pad);
      if (pad.demoing) return;
      clearNode(pad.guideLayer);
      clearNode(pad.markerLayer);
      pad.doneLayer.style.display = '';
      if (pad.done || pad.locked) return;

      var ref = currentStroke(pad);
      if (!ref) return;

      var track = makePath(ref.d, 'kt-guide-track');
      pad.guideLayer.appendChild(track);
      var flow = makePath(ref.d, 'kt-guide-flow');
      pad.guideLayer.appendChild(flow);

      var x0 = ref.start.x;
      var y0 = ref.start.y;
      var x1 = ref.end.x;
      var y1 = ref.end.y;
      var textX = clamp(x0, 11, 98);
      var textY = clamp(y0, 11, 98);

      pad.markerLayer.appendChild(svgEl('circle', {
        'class': 'kt-start-pulse',
        cx: x0,
        cy: y0,
        r: 9.5
      }));
      pad.markerLayer.appendChild(svgEl('circle', {
        'class': 'kt-start-dot',
        cx: x0,
        cy: y0,
        r: 6.8
      }));
      var num = svgEl('text', {
        'class': 'kt-start-num',
        x: textX,
        y: textY,
        dy: '0.35em',
        'text-anchor': 'middle'
      });
      num.textContent = String(pad.curStroke + 1);
      pad.markerLayer.appendChild(num);

      var pA = ref.pts[Math.max(0, ref.pts.length - 4)];
      var pB = ref.pts[ref.pts.length - 1];
      var tangentX = pB.x - pA.x;
      var tangentY = pB.y - pA.y;
      var angle = Math.atan2(tangentY, tangentX) * 180 / Math.PI;
      var arrow = svgEl('polygon', {
        'class': 'kt-end-arrow',
        points: '0,0 -7,-3.6 -7,3.6',
        transform: 'translate(' + x1 + ' ' + y1 + ') rotate(' + angle + ')'
      });
      pad.markerLayer.appendChild(arrow);
      pad.markerLayer.appendChild(svgEl('circle', {
        'class': 'kt-end-dot',
        cx: x1,
        cy: y1,
        r: 3.2
      }));
    }

    function updatePill(pad, override) {
      if (!pad.pillEl) return;
      if (override != null) {
        pad.pillEl.textContent = override;
      } else {
        var total = pad.subChars.length;
        pad.pillEl.textContent = (pad.subIdx + 1) + '/' + total + ' ' + pad.subChars[pad.subIdx];
      }
    }

    function updatePadChrome(pad) {
      if (!pad) return;
      if (pad.done) {
        pad.statusEl.textContent = '✓ 已写完';
        addClass(pad.statusEl, 'done');
        pad.hintEl.textContent = '✓ 书写完成！字形已锁定';
      } else if (pad.locked) {
        pad.statusEl.textContent = '✓ ' + pad.subChars[pad.subIdx];
        removeClass(pad.statusEl, 'done');
        pad.hintEl.textContent = '✓ ' + pad.subChars[pad.subIdx] + ' 完成！';
      } else {
        var list = currentStrokes(pad);
        var n = Math.max(1, list.length);
        pad.statusEl.textContent = '第 ' + Math.min(pad.curStroke + 1, n) + '/' + n + ' 笔';
        removeClass(pad.statusEl, 'done');
        if (pad.subChars.length > 1) {
          pad.hintEl.textContent = '从 ① 起笔，写 ' + pad.subChars[pad.subIdx] +
            '（' + (pad.subIdx + 1) + '/' + pad.subChars.length + '）';
        } else {
          pad.hintEl.textContent = '从 ① 起笔顺着笔画滑动';
        }
      }
      updatePill(pad);
      if (pad === padBySide[activeSide]) updateDualMeta();
    }

    function makeTab(pad, host) {
      var tab = makeEl('button', 'kt-dual-tab');
      tab.setAttribute('type', 'button');
      tab.setAttribute('role', 'tab');
      tab.setAttribute('data-kt-tab', pad.side);
      tab.setAttribute('data-side', pad.side);
      tab.appendChild(makeEl('span', 'kt-tab-num', pad.side === 'hira' ? '①' : '②'));
      tab.appendChild(makeEl('span', 'kt-tab-script', pad.side === 'hira' ? '平假名' : '片假名'));
      tab.appendChild(makeEl('b', 'kt-tab-char', pad.text));
      var check = makeEl('i', 'kt-tab-check', '✓');
      check.setAttribute('aria-hidden', 'true');
      tab.appendChild(check);
      pad.tabEl = tab;
      listen(tab, 'click', function (event) {
        event.preventDefault();
        event.stopPropagation();
        if (destroyed) return;
        switchTab(pad.side, { play: false });
        refreshDualStatus();
      }, false);
      host.appendChild(tab);
    }

    function makePad(side, text, isActive) {
      var subChars = toChars(text).filter(hasStrokeChar);
      var subStrokes = [];
      var totalStrokes = 0;
      subChars.forEach(function (ch) {
        var source = global.YQ_KANA_STROKES[ch] || [];
        var list = [];
        source.forEach(function (pathD) {
          list.push(getStroke(pathD));
        });
        subStrokes.push(list);
        totalStrokes += list.length;
      });

      var pad = {
        side: side,
        text: text,
        subChars: subChars,
        subStrokes: subStrokes,
        totalStrokes: totalStrokes,
        subIdx: 0,
        curStroke: 0,
        missCount: 0,
        done: false,
        locked: false,
        ghostOn: true,
        drawing: false,
        demoing: false,
        demo: null,
        advanceTimer: 0,
        liveTimer: 0,
        shakeTimer: 0,
        pointerId: null,
        inputKind: null,
        inkPoints: []
      };

      var scriptLabel = side === 'hira' ? '平假名' : '片假名';
      var padEl = makeEl('div', 'kt-pad' + (isActive ? ' active' : ''));
      padEl.setAttribute('data-side', side);
      pad.el = padEl;

      var head = makeEl('div', 'kt-pad-head');
      var label = makeEl('div', 'kt-pad-label');
      label.appendChild(makeEl('span', 'kt-pad-meta', scriptLabel + ' · ' + totalStrokes + '画'));
      if (subChars.length > 1) {
        var pill = makeEl('em', 'kt-sub-pill');
        label.appendChild(pill);
        pad.pillEl = pill;
      }
      head.appendChild(label);
      var padStatusEl = makeEl('span', 'kt-pad-status');
      head.appendChild(padStatusEl);
      pad.statusEl = padStatusEl;
      padEl.appendChild(head);

      var stage = makeEl('div', 'kt-stage');
      stage.setAttribute('role', 'application');
      stage.setAttribute('aria-label', scriptLabel + ' ' + text + ' 描红手写板');
      stage.style.touchAction = 'none';
      stage.style.webkitUserSelect = 'none';
      stage.style.webkitTouchCallout = 'none';
      pad.stage = stage;

      var svg = doc.createElementNS(SVG_NS, 'svg');
      svg.setAttribute('class', 'kt-svg');
      svg.setAttribute('viewBox', '0 0 109 109');
      svg.setAttribute('xmlns', SVG_NS);
      svg.setAttribute('aria-hidden', 'true');
      svg.style.touchAction = 'none';
      svg.style.display = 'block';
      pad.svg = svg;

      svg.appendChild(svgEl('rect', {
        'class': 'kt-grid-border',
        x: 1.5,
        y: 1.5,
        width: 106,
        height: 106,
        fill: 'none'
      }));
      svg.appendChild(svgEl('line', {
        'class': 'kt-grid-line',
        x1: 54.5,
        y1: 2,
        x2: 54.5,
        y2: 107
      }));
      svg.appendChild(svgEl('line', {
        'class': 'kt-grid-line',
        x1: 2,
        y1: 54.5,
        x2: 107,
        y2: 54.5
      }));
      svg.appendChild(svgEl('line', {
        'class': 'kt-grid-diag',
        x1: 2,
        y1: 2,
        x2: 107,
        y2: 107
      }));
      svg.appendChild(svgEl('line', {
        'class': 'kt-grid-diag',
        x1: 107,
        y1: 2,
        x2: 2,
        y2: 107
      }));

      var ghostLayer = svgEl('g', { 'class': 'kt-ghost-layer' });
      ghostLayer.setAttribute('pointer-events', 'none');
      svg.appendChild(ghostLayer);
      pad.ghostLayer = ghostLayer;

      var doneLayer = svgEl('g', { 'class': 'kt-done-layer' });
      doneLayer.setAttribute('pointer-events', 'none');
      svg.appendChild(doneLayer);
      pad.doneLayer = doneLayer;

      var guideLayer = svgEl('g', { 'class': 'kt-guide-layer' });
      guideLayer.setAttribute('pointer-events', 'none');
      svg.appendChild(guideLayer);
      pad.guideLayer = guideLayer;

      var markerLayer = svgEl('g', { 'class': 'kt-marker-layer' });
      markerLayer.setAttribute('pointer-events', 'none');
      svg.appendChild(markerLayer);
      pad.markerLayer = markerLayer;

      var live = svgEl('path', { 'class': 'kt-live', d: '', fill: 'none' });
      live.setAttribute('pointer-events', 'none');
      svg.appendChild(live);
      pad.live = live;

      stage.appendChild(svg);
      padEl.appendChild(stage);

      var hintEl = makeEl('div', 'kt-hint', '从 ① 起笔顺着笔画滑动');
      pad.hintEl = hintEl;
      padEl.appendChild(hintEl);

      var tools = makeEl('div', 'kt-tools');
      var toolDefs = [
        { act: 'demo', label: '▶ 笔顺' },
        { act: 'ghost', label: '底字' },
        { act: 'reset', label: '↺ 重写' }
      ];
      pad.buttons = {};
      toolDefs.forEach(function (def) {
        var button = makeEl('button', 'kt-tool-btn' + (def.act === 'ghost' ? ' on' : ''), def.label);
        button.setAttribute('type', 'button');
        button.setAttribute('data-kt-act', def.act);
        button.setAttribute('data-side', side);
        if (def.act === 'ghost') button.setAttribute('aria-pressed', 'true');
        tools.appendChild(button);
        pad.buttons[def.act] = button;
      });
      padEl.appendChild(tools);

      renderGhost(pad);
      updatePadChrome(pad);
      renderStage(pad);
      padBySide[side] = pad;
      pads.push(pad);
      return pad;
    }

    /* -------------------------- state -------------------------- */

    function getState() {
      var hira = padBySide.hira;
      var kata = padBySide.kata;
      var doneCount = 0;
      for (var i = 0; i < pads.length; i++) if (pads[i].done) doneCount++;
      return {
        hira: hira ? hira.text : '',
        kata: kata ? kata.text : '',
        hiraDone: !!(hira && hira.done),
        kataDone: !!(kata && kata.done),
        bothDone: pads.length > 0 && doneCount === pads.length,
        doneCount: doneCount,
        totalPads: pads.length,
        activeSide: activeSide || ''
      };
    }

    function updateProgress() {
      if (!progEl) return;
      var doneCount = 0;
      for (var i = 0; i < pads.length; i++) if (pads[i].done) doneCount++;
      removeClass(progEl, 'done');
      var total = Math.max(1, pads.length);
      if (pads.length > 0 && doneCount === pads.length) {
        progEl.textContent = '✓ ' + doneCount + '/' + total;
        addClass(progEl, 'done');
      } else {
        progEl.textContent = doneCount + '/' + total;
      }
    }

    function persistAndPulse() {
      try {
        var yq = global.YQ;
        var state = (yq && typeof yq.state === 'function') ? yq.state() : null;
        if (state) {
          if (!state.kana || typeof state.kana !== 'object') state.kana = {};
          if (!state.kana.traced || typeof state.kana.traced !== 'object') state.kana.traced = {};
          if (padBySide.hira) {
            var hiraKey = padBySide.hira.text;
            state.kana.traced[hiraKey] = (Number(state.kana.traced[hiraKey]) || 0) + 1;
          }
          if (padBySide.kata) {
            var kataKey = padBySide.kata.text;
            state.kana.traced[kataKey] = (Number(state.kana.traced[kataKey]) || 0) + 1;
          }
          if (yq && typeof yq.save === 'function') yq.save();
        }
      } catch (e) {}
      try {
        var yq2 = global.YQ;
        if (yq2 && yq2.Progress && typeof yq2.Progress.pulseGain === 'function') {
          var hiraTextNow = padBySide.hira ? padBySide.hira.text : '';
          var kataTextNow = padBySide.kata ? padBySide.kata.text : '';
          yq2.Progress.pulseGain('kana', { char: hiraTextNow + '⇄' + kataTextNow, level: 2 });
        }
      } catch (e2) {}
    }

    function notifyState() {
      if (destroyed) return;
      updateProgress();
      var info = getState();
      var wasBoth = lastBothDone;
      lastBothDone = info.bothDone;
      if (onStateChange) {
        try { onStateChange(info); } catch (e) {}
      }
      if (info.bothDone && !wasBoth) {
        if (!persisted) {
          persisted = true;
          persistAndPulse();
        }
        if (!destroyed && onBothComplete) {
          try { onBothComplete(info); } catch (e2) {}
        }
      }
    }

    function haptic(value) {
      try {
        if (global.YQ && typeof global.YQ.haptic === 'function') global.YQ.haptic(value);
      } catch (e) {}
    }

    function speak(text) {
      try {
        if (global.YQ && typeof global.YQ.speak === 'function') {
          global.YQ.speak(text, { isKana: true, user: true });
        }
      } catch (e) {}
    }

    function setActivePad(pad) {
      for (var i = 0; i < pads.length; i++) {
        if (pads[i] === pad) {
          if (!pads[i].done) addClass(pads[i].el, 'active');
        } else if (!pads[i].done) {
          removeClass(pads[i].el, 'active');
        }
      }
    }

    function shakePad(pad, duration) {
      if (!pad) return;
      if (pad.shakeTimer) killTimer(pad.shakeTimer);
      addClass(pad.el, 'shake');
      pad.shakeTimer = later(function () {
        pad.shakeTimer = 0;
        removeClass(pad.el, 'shake');
      }, duration || 380);
    }

    /* -------------------------- demos -------------------------- */

    function setDemoChrome(pad) {
      pad.statusEl.textContent = '笔顺演示';
      removeClass(pad.statusEl, 'done');
      pad.hintEl.textContent = '跟着 ① 起笔看方向 · 点击手写板立即开始';
      if (pad === padBySide[activeSide] && stepEl) stepEl.textContent = '笔顺演示';
    }

    function stopPadDemo(pad, notify, canceled) {
      var demo = pad.demo;
      if (!demo) return;
      demo.active = false;
      pad.demo = null;
      pad.demoing = false;
      if (demo.timer) {
        killTimer(demo.timer);
        demo.timer = 0;
      }
      if (demo.raf) {
        killFrame(demo.raf);
        demo.raf = 0;
      }
      pad.doneLayer.style.display = '';
      clearNode(pad.guideLayer);
      clearNode(pad.markerLayer);
      if (demo.cfg.chrome !== false) updatePadChrome(pad);
      renderStage(pad);
      if (notify && typeof demo.cfg.onDone === 'function') {
        try { demo.cfg.onDone({ canceled: !!canceled }); } catch (e) {}
      }
    }

    function finishPadDemo(pad, demo) {
      if (destroyed || !demo || pad.demo !== demo) return;
      demo.active = false;
      pad.demo = null;
      pad.demoing = false;
      demo.timer = 0;
      demo.raf = 0;
      pad.doneLayer.style.display = '';
      clearNode(pad.guideLayer);
      clearNode(pad.markerLayer);
      if (demo.cfg.chrome !== false) updatePadChrome(pad);
      renderStage(pad);
      if (typeof demo.cfg.onDone === 'function') {
        try { demo.cfg.onDone({ canceled: false }); } catch (e) {}
      }
    }

    function startPadDemo(pad, cfg) {
      if (destroyed || !pad) return;
      cfg = cfg || {};
      if (pad.locked) commitPadAdvance(pad);
      if (pad.demo) stopPadDemo(pad, false, false);

      var refs;
      if (cfg.onlyCurrent) {
        var ref = currentStroke(pad);
        refs = ref ? [ref] : [];
      } else {
        refs = allStrokes(pad);
      }
      if (!refs.length) {
        if (typeof cfg.onDone === 'function') {
          try { cfg.onDone({ canceled: false }); } catch (e) {}
        }
        return;
      }

      clearNode(pad.guideLayer);
      clearNode(pad.markerLayer);
      pad.doneLayer.style.display = 'none';
      if (!cfg.keepLive) {
        pad.live.setAttribute('d', '');
        pad.live.setAttribute('class', 'kt-live');
      }
      if (cfg.chrome !== false) setDemoChrome(pad);

      var demo = {
        cfg: cfg,
        refs: refs,
        idx: 0,
        active: true,
        timer: 0,
        raf: 0
      };
      pad.demo = demo;
      pad.demoing = true;

      function nextStroke() {
        if (destroyed || !demo.active) return;
        if (demo.idx >= refs.length) {
          demo.timer = later(function () {
            demo.timer = 0;
            finishPadDemo(pad, demo);
          }, cfg.mode === 'auto' ? 70 : 150);
          return;
        }

        var stroke = refs[demo.idx];
        var track = makePath(stroke.d, 'kt-guide-track');
        track.style.strokeDasharray = 'none';
        pad.guideLayer.appendChild(track);

        var flow = makePath(stroke.d, 'kt-guide-flow');
        var dash = Math.max(0.01, stroke.len);
        flow.style.strokeDasharray = dash + ' ' + dash;
        flow.style.strokeDashoffset = String(dash);
        flow.setAttribute('stroke-dasharray', dash + ' ' + dash);
        flow.setAttribute('stroke-dashoffset', String(dash));
        pad.guideLayer.appendChild(flow);

        var duration = cfg.duration;
        if (duration == null) {
          if (cfg.mode === 'auto') {
            duration = 210;
          } else {
            duration = Math.max(180, Math.min(360, stroke.len * 3.2));
          }
        }
        duration = Math.max(80, duration);
        var startedAt = null;

        function animate(stamp) {
          if (destroyed || !demo.active) return;
          if (stamp == null || typeof stamp !== 'number') stamp = Date.now();
          if (startedAt == null) startedAt = stamp;
          var progress = clamp((stamp - startedAt) / duration, 0, 1);
          var offset = dash * (1 - progress);
          flow.style.strokeDashoffset = String(offset);
          flow.setAttribute('stroke-dashoffset', String(offset));
          if (progress < 1) {
            demo.raf = requestFrame(animate);
          } else {
            demo.raf = 0;
            demo.idx++;
            var gap = cfg.mode === 'auto' ? 0 : (cfg.onlyCurrent ? 0 : 55);
            if (demo.idx >= refs.length) gap = cfg.mode === 'auto' ? 70 : 150;
            demo.timer = later(function () {
              demo.timer = 0;
              if (demo.idx >= refs.length) finishPadDemo(pad, demo);
              else nextStroke();
            }, gap);
          }
        }

        demo.raf = requestFrame(animate);
      }

      nextStroke();
    }

    function cancelAllPadDemos() {
      for (var i = 0; i < pads.length; i++) {
        if (pads[i].demo) stopPadDemo(pads[i], false, false);
      }
    }

    function cancelAutoStart() {
      if (autoStartTimer) {
        killTimer(autoStartTimer);
        autoStartTimer = 0;
      }
    }

    function stopSequence() {
      cancelAutoStart();
      cancelDualAdvance();
    }

    // One visible canvas at a time: the auto tour only demonstrates the tab
    // the learner is currently looking at. The hop to the other script is
    // driven by completePad()/scheduleDualAdvance() below.
    function startSequence(mode) {
      if (destroyed) return;
      stopSequence();
      var pad = padBySide[activeSide] || pads[0];
      if (!pad || pad.done) return;
      startPadDemo(pad, {
        mode: mode === 'auto' ? 'auto' : 'manual',
        chrome: true
      });
    }

    /* --------------------- tracing transitions --------------------- */

    function commitPadAdvance(pad) {
      if (pad.advanceTimer) {
        killTimer(pad.advanceTimer);
        pad.advanceTimer = 0;
      }
      if (!pad.locked) return;
      pad.locked = false;
      if (pad.subIdx + 1 >= pad.subChars.length) return;
      pad.subIdx++;
      pad.curStroke = 0;
      pad.missCount = 0;
      clearNode(pad.doneLayer);
      clearNode(pad.guideLayer);
      clearNode(pad.markerLayer);
      pad.live.setAttribute('d', '');
      pad.live.setAttribute('class', 'kt-live');
      updatePadChrome(pad);
      renderStage(pad);
      pad.hintEl.textContent = '接着写 ' + pad.subChars[pad.subIdx] + '：从 ① 起笔';
    }

    function scheduleSubAdvance(pad) {
      if (!pad || pad.subIdx + 1 >= pad.subChars.length) return;
      pad.locked = true;
      clearNode(pad.guideLayer);
      clearNode(pad.markerLayer);
      updatePill(pad, '✓ ' + pad.subChars[pad.subIdx]);
      pad.statusEl.textContent = '✓ ' + pad.subChars[pad.subIdx];
      pad.hintEl.textContent = '✓ ' + pad.subChars[pad.subIdx] + ' 完成！';
      if (pad === padBySide[activeSide]) updateDualMeta();
      pad.advanceTimer = later(function () {
        pad.advanceTimer = 0;
        if (!destroyed && pad.locked) commitPadAdvance(pad);
      }, 160);
    }

    function completePad(pad) {
      if (pad.done) return;
      stopSequence();
      pad.done = true;
      pad.locked = false;
      removeClass(pad.el, 'active');
      addClass(pad.el, 'done');
      pad.statusEl.textContent = '✓ 已写完';
      addClass(pad.statusEl, 'done');
      pad.hintEl.textContent = '✓ 书写完成！字形已锁定';
      clearNode(pad.guideLayer);
      clearNode(pad.markerLayer);
      pad.live.setAttribute('d', '');
      pad.live.setAttribute('class', 'kt-live');
      renderGhost(pad);
      updateTabs();
      haptic(14);
      if (global.YQ_SFX && global.YQ_SFX.correct) {
        try { global.YQ_SFX.correct(1); } catch (e) { /* audio never blocks tracing */ }
      }
      speak(pad.text);

      var other = null;
      for (var i = 0; i < pads.length; i++) {
        if (pads[i] !== pad && !pads[i].done) other = pads[i];
      }
      if (other) {
        for (var d = 0; d < pads.length; d++) {
          if (pads[d] !== pad && pads[d].demo) stopPadDemo(pads[d], false, true);
        }
        if (other.side === 'kata') {
          setDualStatus('✓ 平假名完成 → 切到片假名', true);
        } else {
          setDualStatus('✓ 片假名完成 → 切到平假名', true);
        }
        // Keep the celebratory beat, then slide the single canvas onto the
        // remaining script and replay its stroke order.
        scheduleDualAdvance(other, 480);
      } else if (pads.length > 1) {
        setDualStatus('✓ 平片都已写完 · 点标签可复习', true);
      } else {
        setDualStatus('✓ 已写完 · 点「↺ 重写」再练', true);
      }
      notifyState();
    }

    function appendDone(pad, ref) {
      var path = makePath(ref.d, 'kt-done');
      path.setAttribute('pointer-events', 'none');
      pad.doneLayer.appendChild(path);
    }

    function markInvalid(pad, evaluation) {
      pad.missCount++;
      var live = pad.live;
      live.setAttribute('class', 'kt-live bad');
      if (pad.liveTimer) killTimer(pad.liveTimer);
      pad.liveTimer = later(function () {
        pad.liveTimer = 0;
        live.setAttribute('d', '');
        live.setAttribute('class', 'kt-live');
      }, 240);
      shakePad(pad, 320);
      haptic(16);

      if (!evaluation.forwardOk) {
        pad.hintEl.textContent = '注意笔顺方向：从 ① 起笔向箭头方向写';
      } else if (evaluation.dStart > evaluation.maxStart) {
        pad.hintEl.textContent = '起笔偏了：请从标号 ① 圆点处落笔';
      } else {
        pad.hintEl.textContent = '沿着虚线轨迹写完整第 ' + (pad.curStroke + 1) + ' 笔';
      }

      startPadDemo(pad, {
        mode: 'sweep',
        onlyCurrent: true,
        duration: 280,
        chrome: false,
        keepLive: true
      });
    }

    function onValidStroke(pad, ref) {
      clearNode(pad.guideLayer);
      clearNode(pad.markerLayer);
      appendDone(pad, ref);
      pad.live.setAttribute('d', '');
      pad.live.setAttribute('class', 'kt-live');
      var list = currentStrokes(pad);
      pad.missCount = 0;
      haptic(8);
      if (global.YQ_SFX && global.YQ_SFX.stroke) {
        try { global.YQ_SFX.stroke(); } catch (e) { /* audio never blocks tracing */ }
      }

      var wasStroke = pad.curStroke + 1;
      var total = Math.max(1, list.length);
      pad.curStroke++;

      if (pad.curStroke >= list.length) {
        if (pad.subIdx + 1 < pad.subChars.length) {
          updatePill(pad, '✓ ' + pad.subChars[pad.subIdx]);
          scheduleSubAdvance(pad);
          return;
        }
        completePad(pad);
        return;
      }

      pad.statusEl.textContent = '第 ' + (pad.curStroke + 1) + '/' + total + ' 笔';
      removeClass(pad.statusEl, 'done');
      pad.hintEl.textContent = '✓ 第 ' + wasStroke + ' 笔到位，继续第 ' + (pad.curStroke + 1) + ' 笔';
      updateDualMeta();
      renderStage(pad);
    }

    function tapGuard(pad) {
      pad.live.setAttribute('d', '');
      pad.live.setAttribute('class', 'kt-live');
      pad.hintEl.textContent = '请从 ① 起笔按住滑到终点';
      pulseStartMarker(pad);
    }

    /* --------------------------- input --------------------------- */

    function mapPoint(pad, clientX, clientY) {
      var rect = pad.stage.getBoundingClientRect();
      if (!rect || !rect.width || !rect.height) rect = pad.svg.getBoundingClientRect();
      var x = ((clientX - rect.left) / Math.max(1, rect.width)) * 109;
      var y = ((clientY - rect.top) / Math.max(1, rect.height)) * 109;
      return { x: clamp(x, 0, 109), y: clamp(y, 0, 109) };
    }

    function livePathData(points) {
      if (!points.length) return '';
      var d = 'M ' + points[0].x.toFixed(2) + ' ' + points[0].y.toFixed(2);
      for (var i = 1; i < points.length; i++) {
        d += ' L ' + points[i].x.toFixed(2) + ' ' + points[i].y.toFixed(2);
      }
      return d;
    }

    function trackPoint(pad, clientX, clientY) {
      if (!pad.drawing) return;
      var point = mapPoint(pad, clientX, clientY);
      var last = pad.inkPoints[pad.inkPoints.length - 1];
      if (last && dist(last, point) < 0.35) return;
      pad.inkPoints.push(point);
      pad.live.setAttribute('d', livePathData(pad.inkPoints));
    }

    function prepareInk(pad) {
      cancelPadDemo(pad);
      if (pad.locked) return false;
      if (pad.done) {
        pad.hintEl.textContent = '已完成！点「↺ 重写」可再练一遍';
        return false;
      }
      setActivePad(pad);
      return true;
    }

    function cancelPadDemo(pad) {
      pad.autoCancelled = true;
      if (pad.demo) stopPadDemo(pad, true, true);
    }

    function beginInk(pad, clientX, clientY) {
      if (pad.liveTimer) {
        killTimer(pad.liveTimer);
        pad.liveTimer = 0;
      }
      pad.drawing = true;
      pad.inkPoints = [];
      pad.live.setAttribute('class', 'kt-live');
      pad.live.setAttribute('d', '');
      pad.hintEl.textContent = pad.subChars.length > 1 ?
        ('从 ① 起笔，写 ' + pad.subChars[pad.subIdx]) : '从 ① 起笔顺着笔画滑动';
      trackPoint(pad, clientX, clientY);
    }

    function abortInk(pad) {
      if (!pad.drawing) return;
      pad.drawing = false;
      pad.pointerId = null;
      pad.inputKind = null;
      pad.inkPoints = [];
      if (pad.liveTimer) {
        killTimer(pad.liveTimer);
        pad.liveTimer = 0;
      }
      pad.live.setAttribute('d', '');
      pad.live.setAttribute('class', 'kt-live');
    }

    function finishInk(pad, clientX, clientY) {
      if (!pad.drawing) return;
      if (clientX != null && clientY != null) trackPoint(pad, clientX, clientY);
      pad.drawing = false;
      pad.pointerId = null;
      pad.inputKind = null;
      pad.inkPoints = pad.inkPoints.slice();
      var points = pad.inkPoints;
      pad.inkPoints = [];

      var ref = currentStroke(pad);
      if (!ref) {
        pad.live.setAttribute('d', '');
        return;
      }

      var uLen = polylineLength(points);
      if (uLen < 4.5 && ref.len > 12) {
        tapGuard(pad);
        return;
      }

      var uPts = resamplePolyline(points, USER_N);
      var evaluation = evaluateStroke(uPts, uLen, ref, pad.missCount);
      if (evaluation.ok) {
        onValidStroke(pad, ref);
      } else {
        markInvalid(pad, evaluation);
      }
    }

    function releaseCapture(pad, pointerId) {
      if (pointerId == null) return;
      try {
        if (pad.stage.releasePointerCapture) pad.stage.releasePointerCapture(pointerId);
      } catch (e) {}
    }

    function onPointerDown(pad, event) {
      if (event.pointerType === 'mouse' && event.button !== 0) return;
      event.preventDefault();
      if (pad.drawing || pad.locked) return;
      if (!prepareInk(pad)) return;
      pad.pointerId = event.pointerId;
      pad.inputKind = 'pointer';
      try {
        if (pad.stage.setPointerCapture && event.pointerId != null) {
          pad.stage.setPointerCapture(event.pointerId);
        }
      } catch (e) {}
      beginInk(pad, event.clientX, event.clientY);
    }

    function onPointerMove(pad, event) {
      event.preventDefault();
      if (!pad.drawing || pad.inputKind !== 'pointer' || event.pointerId !== pad.pointerId) return;
      trackPoint(pad, event.clientX, event.clientY);
    }

    function onPointerUp(pad, event) {
      if (!pad.drawing || pad.inputKind !== 'pointer' || event.pointerId !== pad.pointerId) return;
      event.preventDefault();
      var id = pad.pointerId;
      finishInk(pad, event.clientX, event.clientY);
      releaseCapture(pad, id);
    }

    function onPointerCancel(pad, event) {
      if (pad.inputKind !== 'pointer' || event.pointerId !== pad.pointerId) return;
      abortInk(pad);
      releaseCapture(pad, event.pointerId);
    }

    function findTouch(list, id) {
      if (!list) return null;
      for (var i = 0; i < list.length; i++) {
        if (list[i].identifier === id) return list[i];
      }
      return null;
    }

    function onMouseDown(pad, event) {
      if (event.button !== 0) return;
      event.preventDefault();
      if (pad.drawing || pad.locked) return;
      if (!prepareInk(pad)) return;
      pad.inputKind = 'mouse';
      beginInk(pad, event.clientX, event.clientY);
    }

    function onTouchStart(pad, event) {
      event.preventDefault();
      if (pad.drawing || pad.locked) return;
      var touch = event.changedTouches && event.changedTouches[0];
      if (!touch) return;
      if (!prepareInk(pad)) return;
      pad.inputKind = 'touch';
      pad.touchId = touch.identifier;
      beginInk(pad, touch.clientX, touch.clientY);
    }

    function onTouchMove(pad, event) {
      event.preventDefault();
      if (!pad.drawing || pad.inputKind !== 'touch') return;
      var touch = findTouch(event.changedTouches, pad.touchId) || findTouch(event.touches, pad.touchId);
      if (touch) trackPoint(pad, touch.clientX, touch.clientY);
    }

    function onTouchEnd(pad, event) {
      event.preventDefault();
      if (!pad.drawing || pad.inputKind !== 'touch') return;
      var touch = findTouch(event.changedTouches, pad.touchId) || findTouch(event.touches, pad.touchId);
      if (!touch) return;
      pad.touchId = null;
      finishInk(pad, touch.clientX, touch.clientY);
    }

    function onTouchCancel(pad, event) {
      if (pad.inputKind !== 'touch') return;
      abortInk(pad);
      pad.touchId = null;
    }

    function abortAllInk() {
      for (var i = 0; i < pads.length; i++) {
        if (pads[i].drawing) abortInk(pads[i]);
      }
    }

    function setupPadEvents(pad) {
      var stage = pad.stage;
      function cancelDemoHandler() {
        cancelPadDemo(pad);
        cancelAutoStart();
      }
      listen(pad.el, 'pointerdown', cancelDemoHandler, true);
      listen(pad.el, 'touchstart', cancelDemoHandler, true);
      listen(pad.el, 'mousedown', cancelDemoHandler, true);
      if (typeof global.PointerEvent !== 'undefined') {
        listen(stage, 'pointerdown', function (e) { onPointerDown(pad, e); }, { passive: false });
        listen(stage, 'pointermove', function (e) { onPointerMove(pad, e); }, { passive: false });
        listen(stage, 'pointerup', function (e) { onPointerUp(pad, e); }, { passive: false });
        listen(stage, 'pointercancel', function (e) { onPointerCancel(pad, e); }, { passive: false });
      } else {
        listen(stage, 'mousedown', function (e) { onMouseDown(pad, e); }, false);
        listen(stage, 'touchstart', function (e) { onTouchStart(pad, e); }, { passive: false });
        listen(stage, 'touchmove', function (e) { onTouchMove(pad, e); }, { passive: false });
        listen(stage, 'touchend', function (e) { onTouchEnd(pad, e); }, { passive: false });
        listen(stage, 'touchcancel', function (e) { onTouchCancel(pad, e); }, { passive: false });
      }
      listen(stage, 'contextmenu', function (e) { e.preventDefault(); }, false);

      Object.keys(pad.buttons).forEach(function (act) {
        var button = pad.buttons[act];
        listen(button, 'click', function (e) {
          e.preventDefault();
          e.stopPropagation();
          handleTool(pad, act);
        }, false);
      });
    }

    function handleTool(pad, act) {
      if (destroyed) return;
      if (act === 'demo') {
        pad.autoCancelled = true;
        stopSequence();
        cancelAllPadDemos();
        setActivePad(pad);
        startPadDemo(pad, {
          mode: 'manual',
          chrome: true
        });
      } else if (act === 'ghost') {
        pad.ghostOn = !pad.ghostOn;
        if (pad.ghostOn) addClass(pad.buttons.ghost, 'on');
        else removeClass(pad.buttons.ghost, 'on');
        pad.buttons.ghost.setAttribute('aria-pressed', pad.ghostOn ? 'true' : 'false');
        renderGhost(pad);
      } else if (act === 'reset') {
        resetOnePad(pad);
      }
    }

    /* --------------------------- reset --------------------------- */

    function resetPadInternal(pad) {
      if (pad.demo) stopPadDemo(pad, false, false);
      if (pad.advanceTimer) {
        killTimer(pad.advanceTimer);
        pad.advanceTimer = 0;
      }
      if (pad.liveTimer) {
        killTimer(pad.liveTimer);
        pad.liveTimer = 0;
      }
      if (pad.shakeTimer) {
        killTimer(pad.shakeTimer);
        pad.shakeTimer = 0;
      }
      removeClass(pad.el, 'shake');
      pad.drawing = false;
      pad.pointerId = null;
      pad.inputKind = null;
      pad.subIdx = 0;
      pad.curStroke = 0;
      pad.missCount = 0;
      pad.done = false;
      pad.locked = false;
      pad.inkPoints = [];
      pad.live.setAttribute('d', '');
      pad.live.setAttribute('class', 'kt-live');
      pad.doneLayer.style.display = '';
      clearNode(pad.doneLayer);
      clearNode(pad.guideLayer);
      clearNode(pad.markerLayer);
      removeClass(pad.el, 'done');
      removeClass(pad.statusEl, 'done');
      updatePadChrome(pad);
      renderStage(pad);
    }

    function resetOnePad(pad) {
      stopSequence();
      cancelAllPadDemos();
      resetPadInternal(pad);
      switchTab(pad.side, { cancelAdvance: false });
      setActivePad(pad);
      refreshDualStatus();
      notifyState();
    }

    function resetAllPads() {
      if (destroyed) return;
      stopSequence();
      cancelAllPadDemos();
      for (var i = 0; i < pads.length; i++) resetPadInternal(pads[i]);
      if (pads.length) {
        switchTab(pads[0].side, { cancelAdvance: false });
        setActivePad(pads[0]);
      }
      refreshDualStatus();
      notifyState();
    }

    /* ------------------------ instance API ------------------------ */

    function destroyInstance() {
      if (destroyed) return;
      destroyed = true;
      stopSequence();
      for (var i = 0; i < pads.length; i++) {
        var pad = pads[i];
        if (pad.demo) {
          pad.demo.active = false;
          if (pad.demo.timer) killTimer(pad.demo.timer);
          if (pad.demo.raf) killFrame(pad.demo.raf);
          pad.demo = null;
        }
        pad.demoing = false;
        pad.drawing = false;
        pad.advanceTimer = 0;
        pad.liveTimer = 0;
        pad.shakeTimer = 0;
      }
      for (var t = 0; t < timers.length; t++) clearTimeout(timers[t]);
      timers.length = 0;
      for (var r = 0; r < rafs.length; r++) {
        if (typeof global.cancelAnimationFrame === 'function') global.cancelAnimationFrame(rafs[r]);
        else clearTimeout(rafs[r]);
      }
      rafs.length = 0;
      for (var l = 0; l < listeners.length; l++) {
        var item = listeners[l];
        try { item.target.removeEventListener(item.type, item.fn, item.options); } catch (e) {}
      }
      listeners.length = 0;
      if (wrap && wrap.parentNode) wrap.parentNode.removeChild(wrap);
      if (container.__ktInstance === inst) container.__ktInstance = null;
      var index = activeInstances.indexOf(inst);
      if (index >= 0) activeInstances.splice(index, 1);
    }

    /* ------------------------- build UI ------------------------- */

    ensureStepperStyles();

    if (hiraOk) makePad('hira', hiraText, activeSide === 'hira');
    if (kataOk) makePad('kata', kataText, activeSide === 'kata');

    while (container.firstChild) container.removeChild(container.firstChild);

    wrap = makeEl('div', 'kt-wrap' + (opts.compact ? ' kt-compact' : ''));
    wrap.setAttribute('data-guide', 'kana-trace');

    // Row 1: the two script tabs (with inline ✓ checkmarks) plus a compact
    // done-counter pinned on the right. No kicker / title / banner strip.
    tabsEl = makeEl('div', 'kt-dual-tabs');
    tabsEl.setAttribute('role', 'tablist');
    tabsEl.setAttribute('aria-label', '平假名 / 片假名手写板切换');
    wrap.appendChild(tabsEl);

    // Row 2: one ultra-slim status line (script·stroke-count | current step).
    statusEl = makeEl('div', 'kt-dual-status');
    statusEl.setAttribute('role', 'status');
    statusEl.setAttribute('aria-live', 'polite');
    metaEl = makeEl('span', 'kt-dual-meta', '');
    stepEl = makeEl('span', 'kt-dual-step', '');
    statusEl.appendChild(metaEl);
    statusEl.appendChild(stepEl);
    wrap.appendChild(statusEl);

    var panes = makeEl('div', 'kt-panes');
    wrap.appendChild(panes);
    for (var pi = 0; pi < pads.length; pi++) {
      var thisPad = pads[pi];
      var pane = makeEl('div', 'kt-pane');
      pane.setAttribute('data-side', thisPad.side);
      thisPad.paneEl = pane;
      pane.appendChild(thisPad.el);
      panes.appendChild(pane);
      makeTab(thisPad, tabsEl);
    }

    progEl = makeEl('span', 'kt-dual-count', '0/' + Math.max(1, pads.length));
    progEl.setAttribute('aria-label', '已完成进度');
    tabsEl.appendChild(progEl);

    container.appendChild(wrap);
    listen(wrap, 'pointerdown', cancelAutoStart, true);
    listen(wrap, 'touchstart', cancelAutoStart, true);

    switchTab(activeSide, { cancelAdvance: false });
    setInitialStatus();

    var inst = {
      getState: getState,
      isBothDone: function () {
        if (destroyed) return false;
        return getState().bothDone;
      },
      replay: replayActive,
      replayAll: replayActive,
      reset: resetAllPads,
      resetAll: resetAllPads,
      setTab: function (side) {
        return switchTab(side, { cancelAdvance: false, play: false });
      },
      pulsePending: function () {
        if (destroyed) return;
        var pending = [];
        for (var i = 0; i < pads.length; i++) {
          if (!pads[i].done) pending.push(pads[i]);
        }
        if (!pending.length) return;
        try {
          if (wrap.scrollIntoView) {
            try { wrap.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); }
            catch (e) { wrap.scrollIntoView(false); }
          }
        } catch (e2) {}
        for (var s = 0; s < pending.length; s++) shakePad(pending[s], 380);
        stopSequence();
        cancelAllPadDemos();
        var first = pending[0];
        switchTab(first.side, { cancelAdvance: false });
        setDualStatus('请先描红「' + first.text + '」· 从 ① 起笔', false);
        setActivePad(first);
        startPadDemo(first, {
          mode: 'sweep',
          onlyCurrent: true,
          duration: 380,
          chrome: false
        });
      },
      destroy: destroyInstance
    };

    container.__ktInstance = inst;
    activeInstances.push(inst);

    for (var ei = 0; ei < pads.length; ei++) {
      setupPadEvents(pads[ei]);
      renderStage(pads[ei]);
    }
    if (typeof global.PointerEvent === 'undefined') {
      listen(doc, 'mousemove', function (event) {
        for (var i = 0; i < pads.length; i++) {
          if (pads[i].drawing && pads[i].inputKind === 'mouse') {
            event.preventDefault();
            trackPoint(pads[i], event.clientX, event.clientY);
          }
        }
      }, false);
      listen(doc, 'mouseup', function (event) {
        for (var i = 0; i < pads.length; i++) {
          if (pads[i].drawing && pads[i].inputKind === 'mouse') {
            finishInk(pads[i], event.clientX, event.clientY);
          }
        }
      }, false);
    }
    listen(global, 'blur', abortAllInk, false);

    notifyState();
    if (!destroyed && opts.autoDemo !== false) {
      var autoDemoDelay = Number(opts.autoDemoDelay);
      if (!isFinite(autoDemoDelay) || autoDemoDelay < 0) autoDemoDelay = 0;
      if (autoDemoDelay > 0) {
        autoStartTimer = later(function () {
          autoStartTimer = 0;
          if (!destroyed) startSequence('auto');
        }, autoDemoDelay);
      } else {
        startSequence('auto');
      }
    }

    return inst;
  }

  /* ------------------------------------------------------------------ */
  /* Pending auto-mounts and teardown                                    */
  /* ------------------------------------------------------------------ */

  function hydratePending(rootEl) {
    if (!doc) return;
    var root = rootEl;
    if (typeof rootEl === 'string') root = doc.getElementById(rootEl);
    if (!root) root = doc;
    if (!root || typeof root.querySelectorAll !== 'function') return;
    var nodes = root.querySelectorAll('[data-kt-auto="1"]');
    for (var i = 0; i < nodes.length; i++) {
      var el = nodes[i];
      if (el.__ktInstance) continue;
      mountDualWidget(el, {
        hira: el.getAttribute('data-kt-hira') || '',
        kata: el.getAttribute('data-kt-kata') || '',
        compact: el.getAttribute('data-kt-compact') === '1',
        autoDemo: el.getAttribute('data-kt-demo') !== '0'
      });
    }
  }

  function unmount(containerOrId) {
    if (!doc) return;
    if (containerOrId === undefined || containerOrId === null) {
      var all = activeInstances.slice();
      for (var i = 0; i < all.length; i++) {
        try { all[i].destroy(); } catch (e) {}
      }
      return;
    }
    var container = typeof containerOrId === 'string' ? doc.getElementById(containerOrId) : containerOrId;
    if (!container || !container.__ktInstance) return;
    try { container.__ktInstance.destroy(); } catch (e) {}
  }

  global.YQ = global.YQ || {};
  global.YQ.KanaTrace = {
    hasStrokes: hasStrokes,
    strokeCount: strokeCount,
    mountDualWidget: mountDualWidget,
    mountDual: mountDualWidget,
    hydratePending: hydratePending,
    unmount: unmount
  };
  if (global.YQ_KANA_TRACE == null) global.YQ_KANA_TRACE = global.YQ.KanaTrace;
})(window);