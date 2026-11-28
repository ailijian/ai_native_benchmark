// 纯函数渲染层：状态 → HTML 字符串（可在无 DOM 环境测试，输出统一转义）
var FLRender = (function () {
  'use strict';

  var CAT = {
    '餐饮': { color: '#f59e0b', path: 'M4 11h16c0 4.4-3.6 8-8 8s-8-3.6-8-8zM9.5 7.5c0-1.5 1-1.5 1-3M13.5 7.5c0-1.5 1-1.5 1-3' },
    '日用': { color: '#0ea5e9', path: 'M6 8h12l1 12H5L6 8zM9 8V6a3 3 0 0 1 6 0v2' },
    '交通': { color: '#8b5cf6', path: 'M3 13l2-6h14l2 6v4H3v-4zM6.5 17.5a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3zM17.5 17.5a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3z' },
    '教育': { color: '#22c55e', path: 'M4 5h6a2 2 0 0 1 2 2v12a2 2 0 0 0-2-2H4V5zM20 5h-6a2 2 0 0 0-2 2v12a2 2 0 0 1 2-2h6V5z' },
    '健康': { color: '#ef4444', path: 'M12 20C12 20 5 15.5 5 10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.5-7 10-7 10z' },
    '居住': { color: '#0f766e', path: 'M4 11l8-7 8 7M6 10v10h12V10M10 20v-6h4v6' }
  };
  var MEMBER_COLORS = ['#e05d7a', '#4f6ef7', '#18a683', '#b57edc', '#d98b2b'];

  function escapeHtml(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  function catColor(c) { return (CAT[c] && CAT[c].color) || '#64748b'; }

  function catIcon(c) {
    var p = CAT[c] ? CAT[c].path : 'M12 8v8M8 12h8';
    return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="' + p + '"/></svg>';
  }

  function memberColor(m, members) {
    var i = members.indexOf(m);
    return MEMBER_COLORS[(i === -1 ? 0 : i) % MEMBER_COLORS.length];
  }

  var WEEK = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];

  function monthLabel(key) { return (+key.slice(0, 4)) + '年' + (+key.slice(5, 7)) + '月'; }

  function dayLabel(date) {
    var y = +date.slice(0, 4), m = +date.slice(5, 7), d = +date.slice(8, 10);
    var w = WEEK[new Date(y, m - 1, d).getDay()];
    return m + '月' + d + '日 · ' + w;
  }

  function money(fen) { return FLModel.formatFen(fen); }

  // —— 概览页 ——
  function overviewHtml(stats, recent, members) {
    if (!stats.count) {
      return emptyHtml('这个月还没有记账', '点击下方“记一笔”，开始记录');
    }
    var h = '<section class="card hero"><div class="hero-top"><span class="muted">' + escapeHtml(monthLabel(stats.month)) + '总支出</span><span class="muted">' + stats.count + ' 笔</span></div>' +
      '<div class="hero-total">' + escapeHtml(money(stats.total)) + '</div>' +
      '<div class="hero-sub muted">日均支出 ' + escapeHtml(money(stats.dailyAvg)) + '</div></section>';
    h += '<section class="card"><h2>按类别</h2>' + rowsHtml(stats.byCategory, 'cat', members) + '</section>';
    h += '<section class="card"><h2>按成员</h2>' + rowsHtml(stats.byMember, 'mem', members) + '</section>';
    h += '<section class="card"><h2>最近支出</h2><ul class="mini-list">';
    recent.slice(0, 5).forEach(function (e) {
      h += '<li>' + iconBadge(e.category) + '<span class="li-main">' + escapeHtml(e.note || e.category) +
        '<span class="li-sub">' + escapeHtml(e.member) + ' · ' + escapeHtml(e.category) + '</span></span>' +
        '<span class="li-amt">' + escapeHtml(money(e.amountFen)) + '</span></li>';
    });
    h += '</ul></section>';
    return h;
  }

  function rowsHtml(rows, kind, members) {
    var h = '<ul class="stat-rows">';
    rows.forEach(function (r) {
      var color = kind === 'cat' ? catColor(r.name) : memberColor(r.name, members);
      var badge = kind === 'cat' ? iconBadge(r.name) : avatarHtml(r.name, color);
      h += '<li class="stat-row" data-jump="' + kind + ':' + escapeHtml(r.name) + '">' + badge +
        '<div class="stat-mid"><div class="stat-name">' + escapeHtml(r.name) + '<span class="stat-pct">' + r.pct + '%</span></div>' +
        '<div class="bar-track"><div class="bar" style="width:' + Math.max(2, r.pct) + '%;background:' + color + '"></div></div></div>' +
        '<div class="stat-amt">' + escapeHtml(money(r.fen)) + '</div></li>';
    });
    return h + '</ul>';
  }

  function iconBadge(category) {
    return '<span class="cat-badge" style="color:' + catColor(category) + '">' + catIcon(category) + '</span>';
  }

  function avatarHtml(name, color) {
    return '<span class="avatar" style="background:' + color + '">' + escapeHtml(name.slice(0, 1)) + '</span>';
  }

  // —— 明细页 ——
  function listHtml(list, members) {
    if (!list.length) return emptyHtml('没有符合条件的账单', '换个筛选条件，或点击“记一笔”新增');
    var h = '', day = '', dayFen = 0, buf = [];
    function flush() {
      if (!day) return;
      h += '<div class="day-group"><div class="day-head"><span>' + escapeHtml(dayLabel(day)) + '</span><span>' + escapeHtml(money(dayFen)) + '</span></div><ul>';
      h += buf.join('');
      h += '</ul></div>';
      buf = []; dayFen = 0;
    }
    list.forEach(function (e) {
      if (e.date !== day) { flush(); day = e.date; }
      dayFen += e.amountFen;
      buf.push('<li class="exp-item" data-id="' + escapeHtml(e.id) + '" tabindex="0" role="button">' +
        iconBadge(e.category) +
        '<span class="li-main">' + escapeHtml(e.note || e.category) +
        '<span class="li-sub">' + escapeHtml(e.category) + '</span></span>' +
        '<span class="li-right"><span class="li-amt">' + escapeHtml(money(e.amountFen)) + '</span>' +
        '<span class="avatar xs" style="background:' + memberColor(e.member, members) + '">' + escapeHtml(e.member.slice(0, 1)) + '</span></span></li>');
    });
    flush();
    return h;
  }

  function emptyHtml(title, sub) {
    return '<div class="empty"><div class="empty-ico">' + catIcon('') + '</div><p class="empty-title">' + escapeHtml(title) + '</p><p class="muted">' + escapeHtml(sub) + '</p></div>';
  }

  function chipsHtml(items, selected, group) {
    return items.map(function (it) {
      return '<button type="button" class="chip' + (it === selected ? ' on' : '') + '" data-group="' + group + '" data-val="' + escapeHtml(it) + '">' + escapeHtml(it) + '</button>';
    }).join('');
  }

  return {
    escapeHtml: escapeHtml, monthLabel: monthLabel, dayLabel: dayLabel, money: money,
    catIcon: catIcon, catColor: catColor, memberColor: memberColor, avatarHtml: avatarHtml,
    overviewHtml: overviewHtml, listHtml: listHtml, emptyHtml: emptyHtml, chipsHtml: chipsHtml
  };
})();
