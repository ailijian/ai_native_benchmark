/* 纯手算 SVG 图表：不依赖任何外部库、字体或图片 */
window.HZ = window.HZ || {};

HZ.charts = (function () {
  const M = HZ.money;

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>]/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c];
    });
  }

  /* 环形图：扇区长度按周长比例算，多段之间留细缝 */
  function donutHTML(rows, totalFen, opts) {
    const o = opts || {};
    const C = 2 * Math.PI * 52;
    const segs = (rows || []).filter((x) => x.fen > 0);
    const gap = segs.length > 1 ? 1.8 : 0;
    let acc = 0;
    let paths = '';

    if (!segs.length || !totalFen) {
      paths = `<circle cx="70" cy="70" r="52" fill="none" stroke="#ECE7DE" stroke-width="20"/>`;
    } else {
      segs.forEach((s) => {
        const len = (s.fen / totalFen) * C;
        const dash = Math.max(len - gap, 0.8);
        paths += `<circle class="donut-seg" cx="70" cy="70" r="52" fill="none" stroke="${s.color}" stroke-width="20"` +
          ` stroke-dasharray="${dash.toFixed(2)} ${(C - dash).toFixed(2)}" stroke-dashoffset="${(-acc).toFixed(2)}"` +
          ` transform="rotate(-90 70 70)"><title>${esc(s.name)} ${M.yuan(s.fen)}（${s.pct}%）</title></circle>`;
        acc += len;
      });
    }

    return `<div class="donut${o.compact ? ' is-compact' : ''}">` +
      `<svg viewBox="0 0 140 140" role="img" aria-label="${esc(o.aria || '分类占比环形图')}">${paths}</svg>` +
      `<div class="donut-center"><span class="dc-label">${esc(o.label || '本月支出')}</span>` +
      `<span class="dc-value">${M.format(totalFen)}</span></div></div>`;
  }

  /* 每日支出柱状图，带日均虚线，周末换色 */
  function dailyHTML(daily, avgFen, opts) {
    const o = opts || {};
    const days = daily || [];
    const W = 620, H = 170, padT = 20, padB = 28;
    const plotH = H - padT - padB;
    const step = W / days.length;
    const barW = Math.min(step * 0.56, 15);
    const max = Math.max.apply(null, [1].concat(days.map((d) => d.fen)));
    const top = max * 1.12;
    let bars = '';
    let labels = '';

    const avgY = avgFen > 0 ? padT + plotH - Math.min(avgFen / top, 1) * plotH : null;

    days.forEach((d, i) => {
      const x = i * step + step / 2;
      const h = d.fen > 0 ? Math.max((d.fen / top) * plotH, 4) : 0;
      const weekend = HZ.date.isWeekend(d.iso);
      const color = d.fen > 0 ? (weekend ? '#8FBFA6' : '#2F7D62') : 'transparent';
      bars += `<g class="dbar${d.fen > 0 ? '' : ' is-empty'}" data-action="${d.fen > 0 ? 'pick-day' : ''}" data-date="${d.iso}" data-fen="${d.fen}">` +
        `<rect class="dbar-hit" x="${(i * step).toFixed(2)}" y="0" width="${step.toFixed(2)}" height="${H}" fill="transparent"/>` +
        (h ? `<rect x="${(x - barW / 2).toFixed(2)}" y="${(padT + plotH - h).toFixed(2)}" width="${barW.toFixed(2)}" height="${h.toFixed(2)}" rx="${Math.min(barW / 2, 5).toFixed(2)}" fill="${color}"/>` : '') +
        `<title>${HZ.date.dayLabel(d.iso)}${d.fen > 0 ? ' 支出 ' + M.yuan(d.fen) + '，' + d.count + ' 笔' : ' 没有记录'}</title></g>`;
      if ((d.day - 1) % Math.ceil(days.length / 8) === 0 || d.day === days.length) {
        labels += `<text class="axis" x="${x.toFixed(2)}" y="${H - 8}" text-anchor="middle">${d.day}</text>`;
      }
    });

    const avgLine = avgY != null
      ? `<line class="avg-line" x1="0" y1="${avgY.toFixed(2)}" x2="${W}" y2="${avgY.toFixed(2)}"/>`
      : '';

    return `<svg class="daily-chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(o.aria || '每日支出柱状图')}">` +
      `<line class="axis-base" x1="0" y1="${padT + plotH}" x2="${W}" y2="${padT + plotH}"/>` + bars + avgLine + labels + `</svg>`;
  }

  return { donutHTML: donutHTML, dailyHTML: dailyHTML, esc: esc };
})();
