/* ==========================================================================
   charts.js —— 用原生 SVG 画的小图表（不依赖任何外部库）
   donut()      分类占比环形图
   dailyBars()  每日支出柱状图
   trendSpark() 近几个月总览的迷你趋势
   ========================================================================== */
(function (global) {
  'use strict';

  var Store = global.Store;

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  /* ---------- 分类占比环形图 ---------- */
  function donut(items, opts) {
    var o = opts || {};
    var size = 132, r = 48, sw = 19, cx = size / 2, cy = size / 2;
    var C = 2 * Math.PI * r;
    var total = o.totalFen || items.reduce(function (s, it) { return s + it.fen; }, 0);

    var rings = '<circle cx="' + cx + '" cy="' + cy + '" r="' + r + '" fill="none" stroke="var(--surface-3)" stroke-width="' + sw + '"/>';
    var acc = 0;

    items.forEach(function (it) {
      var frac = total > 0 ? it.fen / total : 0;
      var len = frac * C;
      var gap = items.length > 1 ? Math.min(3, len * 0.25) : 0;
      var dash = Math.max(len - gap, 0.6);
      rings += '<circle cx="' + cx + '" cy="' + cy + '" r="' + r + '" fill="none"'
        + ' stroke="' + esc(it.color) + '" stroke-width="' + sw + '" stroke-linecap="butt"'
        + ' stroke-dasharray="' + dash.toFixed(2) + ' ' + (C - dash).toFixed(2) + '"'
        + ' stroke-dashoffset="' + (-acc).toFixed(2) + '"'
        + ' transform="rotate(-90 ' + cx + ' ' + cy + ')">'
        + '<title>' + esc(it.name) + ' ¥' + Store.formatFen(it.fen) + ' · ' + it.pct + '%</title>'
        + '</circle>';
      acc += len;
    });

    var centerBig = o.centerTop || ('¥' + Store.formatCompact(total));
    var centerSmall = o.centerLabel || '本月支出';

    return '<svg class="chart-svg" viewBox="0 0 ' + size + ' ' + size + '" role="img"'
      + ' aria-label="' + esc(o.aria || ('支出构成，合计 ' + Store.formatYuan(total))) + '">'
      + rings
      + '<text x="' + cx + '" y="' + (cy - 1) + '" text-anchor="middle" font-size="' + (centerBig.length > 8 ? 15 : 19) + '" font-weight="700" fill="var(--ink)">' + esc(centerBig) + '</text>'
      + '<text x="' + cx + '" y="' + (cy + 16) + '" text-anchor="middle" font-size="10.5" fill="var(--ink-3)">' + esc(centerSmall) + '</text>'
      + '</svg>';
  }

  /* ---------- 每日支出柱状图 ---------- */
  function dailyBars(days, opts) {
    var o = opts || {};
    var step = 10, barW = 6, padL = 4, padR = 4, padT = 16, plotH = 64, labelH = 14;
    var days31 = days.length;
    var W = padL + padR + step * days31;
    var H = padT + plotH + labelH;
    var baseline = padT + plotH;
    var max = days.reduce(function (m, d) { return d.fen > m ? d.fen : m; }, 0);
    var scale = max > 0 ? plotH : 0;
    var today = o.today || '';
    var monthKey = o.monthKey || '';

    var parts = ['<svg class="chart-svg" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="' + esc(o.aria || '每日支出柱状图') + '">'];

    // 参考线
    parts.push('<line x1="' + padL + '" y1="' + baseline + '" x2="' + (W - padR) + '" y2="' + baseline + '" stroke="var(--line)" stroke-width="1"/>');
    if (max > 0) {
      var midY = padT + plotH / 2;
      parts.push('<line x1="' + padL + '" y1="' + midY + '" x2="' + (W - padR) + '" y2="' + midY + '" stroke="var(--line)" stroke-width="1" stroke-dasharray="3 4"/>');
      parts.push('<text x="' + padL + '" y="' + (midY - 4) + '" font-size="9" fill="var(--ink-3)">¥' + Store.formatCompact(Math.round(max / 2)) + '</text>');
      parts.push('<text x="' + (W - padR) + '" y="' + (padT - 6) + '" font-size="9" fill="var(--ink-3)" text-anchor="end">最高 ¥' + Store.formatCompact(max) + '</text>');
    }

    days.forEach(function (d, i) {
      var x = padL + i * step;
      var dateStr = monthKey + '-' + Store.pad2(d.day);
      var isFuture = dateStr > today;
      var isToday = dateStr === today;
      var h = max > 0 && d.fen > 0 ? Math.max(3, d.fen / max * scale) : 0;
      var weekend = isWeekend(dateStr);
      var fill = isToday ? 'var(--gold)' : (d.fen > 0 ? 'var(--brand)' : 'transparent');

      if (weekend) {
        parts.push('<rect x="' + (x - 1) + '" y="' + padT + '" width="' + (step - 1) + '" height="' + plotH + '" fill="var(--surface-3)" opacity=".55" rx="3"/>');
      }
      if (isToday) {
        parts.push('<rect x="' + (x - 1) + '" y="' + padT + '" width="' + (step - 1) + '" height="' + plotH + '" fill="var(--gold)" opacity=".09" rx="3"/>');
      }
      if (h > 0) {
        parts.push('<g class="bar-col" data-day="' + d.day + '" data-date="' + esc(dateStr) + '" data-fen="' + d.fen + '" data-count="' + d.count + '">'
          + '<rect x="' + x + '" y="' + (baseline - h).toFixed(1) + '" width="' + barW + '" height="' + h.toFixed(1) + '" rx="3" fill="' + fill + '" opacity="' + (isFuture ? .4 : 1) + '"/>'
          + '<rect x="' + (x - 2) + '" y="' + padT + '" width="' + (barW + 4) + '" height="' + plotH + '" fill="transparent"/>'
          + '<title>' + d.day + '日 ¥' + Store.formatFen(d.fen) + ' · ' + d.count + ' 笔</title>'
          + '</g>');
      } else if (d.count > 0 || isToday) {
        parts.push('<circle cx="' + (x + barW / 2) + '" cy="' + baseline + '" r="1.8" fill="var(--ink-3)"/>');
      }

      if (d.day === 1 || d.day % 5 === 0 || d.day === days31) {
        parts.push('<text x="' + (x + barW / 2) + '" y="' + (baseline + 11) + '" font-size="8.8" fill="var(--ink-3)" text-anchor="middle">' + d.day + '</text>');
      }
    });

    parts.push('</svg>');
    return parts.join('');
  }

  function isWeekend(dateStr) {
    var p = Store.splitDate(dateStr);
    if (!p) return false;
    var wd = new Date(p.y, p.m - 1, p.d).getDay();
    return wd === 0 || wd === 6;
  }

  /* ---------- 近月趋势（小图） ---------- */
  function trendSpark(points, opts) {
    var o = opts || {};
    var W = 300, H = 66, padX = 8, padTop = 10, padBottom = 16;
    if (!points.length) return '';
    var max = points.reduce(function (m, p) { return p.fen > m ? p.fen : m; }, 0) || 1;
    var stepX = points.length > 1 ? (W - padX * 2) / (points.length - 1) : 0;

    var coords = points.map(function (p, i) {
      var x = padX + (points.length > 1 ? i * stepX : (W - padX * 2) / 2);
      var y = padTop + (1 - p.fen / max) * (H - padTop - padBottom);
      return { x: x, y: y, p: p };
    });

    var line = coords.map(function (c, i) { return (i ? 'L' : 'M') + c.x.toFixed(1) + ' ' + c.y.toFixed(1); }).join(' ');
    var area = line + ' L' + coords[coords.length - 1].x.toFixed(1) + ' ' + (H - padBottom) + ' L' + coords[0].x.toFixed(1) + ' ' + (H - padBottom) + ' Z';

    var out = ['<svg class="chart-svg" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="' + esc(o.aria || '最近几个月支出趋势') + '">'];
    out.push('<defs><linearGradient id="tg" x1="0" y1="0" x2="0" y2="1">'
      + '<stop offset="0%" stop-color="var(--brand)" stop-opacity=".28"/>'
      + '<stop offset="100%" stop-color="var(--brand)" stop-opacity="0"/>'
      + '</linearGradient></defs>');
    out.push('<path d="' + area + '" fill="url(#tg)"/>');
    out.push('<path d="' + line + '" fill="none" stroke="var(--brand)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>');
    coords.forEach(function (c) {
      var isCur = o.currentKey === c.p.key;
      out.push('<circle cx="' + c.x.toFixed(1) + '" cy="' + c.y.toFixed(1) + '" r="' + (isCur ? 4 : 2.6) + '" fill="' + (isCur ? 'var(--gold)' : 'var(--surface)') + '" stroke="var(--brand)" stroke-width="1.6">'
        + '<title>' + Store.monthLabel(c.p.key) + ' ¥' + Store.formatFen(c.p.fen) + '</title></circle>');
      out.push('<text x="' + c.x.toFixed(1) + '" y="' + (H - 4) + '" font-size="9" fill="' + (isCur ? 'var(--gold)' : 'var(--ink-3)') + '" text-anchor="middle">' + Store.monthShort(c.p.key) + '</text>');
    });
    out.push('</svg>');
    return out.join('');
  }

  global.Charts = { donut: donut, dailyBars: dailyBars, trendSpark: trendSpark, isWeekend: isWeekend };
})(window);
