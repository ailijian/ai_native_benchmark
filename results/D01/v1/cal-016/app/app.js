/* 家账 · 家庭记账本 —— 纯静态实现，数据保存在本机浏览器 */
(function () {
  'use strict';

  var STORAGE_KEY = 'jiazhang-ledger-v1';

  /* ---------------- 图标 ---------------- */
  var PATHS = {
    food: '<path d="M3.6 11.5h16.8a8.4 8.4 0 0 1-16.8 0Z"/><path d="M9 7.4V4.6M12 7.4V3.6M15 7.4V4.6"/>',
    bag: '<path d="M5.6 8h12.8l1 12H4.6Z"/><path d="M9 8.4V7a3 3 0 0 1 6 0v1.4"/>',
    car: '<path d="M4.2 16.4v-3.8l1.9-4.5A2 2 0 0 1 8 6.9h8a2 2 0 0 1 1.9 1.2l1.9 4.5v3.8Z"/><path d="M4.2 13.2h15.6M7.4 16.4v2.2M16.6 16.4v2.2"/>',
    book: '<path d="M12 6.6C10.2 5.3 7.6 4.6 4.5 4.6v13.5c3.1 0 5.7.7 7.5 2 1.8-1.3 4.4-2 7.5-2V4.6c-3.1 0-5.7.7-7.5 2Z"/><path d="M12 6.6v13.5"/>',
    heart: '<path d="M12 19.8s-7.2-4.3-7.2-9.4A3.9 3.9 0 0 1 12 8a3.9 3.9 0 0 1 7.2 2.4c0 5.1-7.2 9.4-7.2 9.4Z"/>',
    home: '<path d="M3.8 10.8 12 4l8.2 6.8"/><path d="M6 10v10h12V10"/><path d="M10.4 20v-5.2h3.2V20"/>',
    dot: '<circle cx="12" cy="12" r="4.6"/>',
    chart: '<path d="M4 19.4h16"/><path d="M7.4 19.4v-6.2M12 19.4V6.6M16.6 19.4v-9"/>',
    list: '<path d="M8.4 6.4h11M8.4 12h11M8.4 17.6h11"/><circle cx="4.6" cy="6.4" r="1.1"/><circle cx="4.6" cy="12" r="1.1"/><circle cx="4.6" cy="17.6" r="1.1"/>',
    gear: '<circle cx="12" cy="12" r="3.3"/><path d="M12 3.4v2.3M12 18.3v2.3M4.4 7.7l2 1.1M17.6 15.2l2 1.1M4.4 16.3l2-1.1M17.6 8.8l2-1.1"/>',
    search: '<circle cx="11" cy="11" r="6.4"/><path d="m15.8 15.8 4 4"/>',
    chevD: '<path d="m6.5 9.5 5.5 5.5 5.5-5.5"/>',
    chevL: '<path d="m14.5 6 -6 6 6 6"/>',
    chevR: '<path d="m9.5 6 6 6-6 6"/>',
    close: '<path d="m6.6 6.6 10.8 10.8M17.4 6.6 6.6 17.4"/>',
    trash: '<path d="M4.8 7h14.4"/><path d="M8.6 7V5.6A1.6 1.6 0 0 1 10.2 4h3.6a1.6 1.6 0 0 1 1.6 1.6V7"/><path d="M6.4 7 7.5 20h9L17.6 7"/>',
    alert: '<path d="M12 4.6 2.9 20h18.2Z"/><path d="M12 10v4.6"/><circle cx="12" cy="17.3" r=".9" fill="currentColor" stroke="none"/>',
    wallet: '<path d="M4.4 8.4A2.4 2.4 0 0 1 6.8 6h10.8a2.4 2.4 0 0 1 2.4 2.4v8.8a2.4 2.4 0 0 1-2.4 2.4H6.8a2.4 2.4 0 0 1-2.4-2.4Z"/><path d="M15.4 12.6h3.4"/>'
  };
  var CAT_ICON = { '餐饮': 'food', '日用': 'bag', '交通': 'car', '教育': 'book', '健康': 'heart', '居住': 'home' };
  var CAT_COLOR = { '餐饮': '#E0703C', '日用': '#3E8E7E', '交通': '#4A7FC1', '教育': '#7A5AC8', '健康': '#C9455F', '居住': '#B0872E' };
  var SPARE = ['#5B84B1', '#8A6FBF', '#2F8F7A', '#C05F7E', '#6E9B4E', '#B5652E'];
  var AVATAR = ['#16795f', '#4A7FC1', '#E0703C', '#7A5AC8', '#C9455F', '#B0872E', '#5B84B1', '#6E9B4E'];

  function svg(name, size, sw) {
    return '<svg viewBox="0 0 24 24" width="' + (size || 20) + '" height="' + (size || 20) +
      '" fill="none" stroke="currentColor" stroke-width="' + (sw || 1.7) +
      '" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + (PATHS[name] || PATHS.dot) + '</svg>';
  }
  function catIcon(name) { return CAT_ICON[name] || 'dot'; }
  function catColor(name) {
    if (CAT_COLOR[name]) return CAT_COLOR[name];
    var i = state.categories.indexOf(name);
    return SPARE[(i < 0 ? 0 : i) % SPARE.length];
  }
  function memberColor(name) {
    var i = state.members.indexOf(name);
    return AVATAR[(i < 0 ? 0 : i) % AVATAR.length];
  }
  function tint(hex, a) {
    var n = parseInt(hex.slice(1), 16);
    return 'rgba(' + (n >> 16 & 255) + ',' + (n >> 8 & 255) + ',' + (n & 255) + ',' + a + ')';
  }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  /* ---------------- 金额与日期 ---------------- */
  function money(fen) {
    var v = Math.abs(fen) / 100;
    var s = v.toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    return (fen < 0 ? '-¥' : '¥') + s;
  }
  function plain(fen) { return money(fen).replace('¥', ''); }
  function pct(part, whole) {
    if (!whole) return '0%';
    var v = part / whole * 100;
    return (v >= 10 ? Math.round(v) : Math.round(v * 10) / 10) + '%';
  }
  function parseFen(text) {
    var t = String(text == null ? '' : text).trim().replace(/[\s,，]/g, '').replace(/^[￥¥]/, '');
    if (!t) return { error: '请填写金额' };
    if (!/^\d+(\.\d{0,2})?$/.test(t)) return { error: '金额只能是数字，最多两位小数，例如 36.50' };
    var fen = Math.round(Number(t) * 100);
    if (!(fen > 0)) return { error: '金额要大于 0' };
    if (fen > 1000000000) return { error: '单笔金额太大了，请分笔记录' };
    return { fen: fen };
  }
  var WEEK = ['日', '一', '二', '三', '四', '五', '六'];
  function p2(n) { return (n < 10 ? '0' : '') + n; }
  function isoOf(d) { return d.getFullYear() + '-' + p2(d.getMonth() + 1) + '-' + p2(d.getDate()); }
  function today() {
    var d = isoOf(new Date());
    var b = (state && state.businessDate) || '';
    return b > d ? b : d; // 设备时间比业务日期早时，以已有账单的日期为准
  }
  function curMonth() { return today().slice(0, 7); }
  function monthLabel(m) { return Number(m.slice(0, 4)) + '年' + Number(m.slice(5, 7)) + '月'; }
  function shortMonth(m) { return Number(m.slice(5, 7)) + '月' + (m.slice(0, 4) !== curMonth().slice(0, 4) ? '（' + m.slice(0, 4) + '）' : ''); }
  function dayLabel(d) { return Number(d.slice(5, 7)) + '月' + Number(d.slice(8, 10)) + '日'; }
  function weekday(d) { return '星期' + WEEK[new Date(d + 'T00:00:00').getDay()]; }
  function shiftMonth(m, n) {
    var y = Number(m.slice(0, 4)), mo = Number(m.slice(5, 7)) + n;
    while (mo < 1) { mo += 12; y--; }
    while (mo > 12) { mo -= 12; y++; }
    return y + '-' + p2(mo);
  }
  function daysInMonth(m) { return new Date(Number(m.slice(0, 4)), Number(m.slice(5, 7)), 0).getDate(); }
  function validDate(s) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
    var d = new Date(s + 'T00:00:00');
    return !isNaN(d.getTime()) && isoOf(d) === s;
  }
  function allMonths() {
    var set = {};
    state.expenses.forEach(function (e) { set[e.date.slice(0, 7)] = 1; });
    set[curMonth()] = 1;
    return Object.keys(set).sort().reverse();
  }

  /* ---------------- 数据与本地存储 ---------------- */
  var storageOK = true;
  var state = null;
  var ui = { view: 'stats', month: '', ledgerMonth: '', member: '', category: '', keyword: '', day: '' };

  function normalize(s) {
    s.members = Array.isArray(s.members) && s.members.length ? s.members : ['我'];
    s.categories = Array.isArray(s.categories) && s.categories.length ? s.categories : ['餐饮'];
    s.expenses = Array.isArray(s.expenses) ? s.expenses : [];
    var maxSeq = 0;
    s.expenses.forEach(function (e, i) {
      e.amount_fen = Math.max(0, Math.round(Number(e.amount_fen) || 0));
      e.note = e.note == null ? '' : String(e.note);
      if (typeof e.seq !== 'number') e.seq = i + 1;
      maxSeq = Math.max(maxSeq, e.seq);
      if (e.member && s.members.indexOf(e.member) < 0) s.members.push(e.member);
      if (e.category && s.categories.indexOf(e.category) < 0) s.categories.push(e.category);
    });
    s.nextSeq = Math.max(maxSeq + 1, s.expenses.length + 1);
    s.nextId = s.expenses.length + 1;
    return s;
  }
  function seed() {
    var s = window.LEDGER_SEED || { members: [], categories: [], expenses: [], businessDate: today() };
    return normalize({
      version: 1,
      businessDate: s.businessDate || today(),
      members: s.members.slice(),
      categories: s.categories.slice(),
      sample: true,
      expenses: s.expenses.map(function (e) {
        return { id: e.id, date: e.date, member: e.member, category: e.category, amount_fen: e.amount_fen, note: e.note || '' };
      })
    });
  }
  function load() {
    var raw = null;
    try { raw = window.localStorage.getItem(STORAGE_KEY); } catch (err) { storageOK = false; }
    if (raw) {
      try {
        var parsed = JSON.parse(raw);
        if (parsed && Array.isArray(parsed.expenses)) return normalize(parsed);
      } catch (err) { /* 数据损坏则回到示例 */ }
    }
    return seed();
  }
  function persist() {
    if (!storageOK) return false;
    try { window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); return true; }
    catch (err) { storageOK = false; render(); toast('浏览器存储不可用，本次记录关闭后不会保存'); return false; }
  }
  function newId() {
    var id;
    do { id = 'E' + (state.nextId++); } while (state.expenses.some(function (e) { return e.id === id; }));
    return id;
  }

  /* ---------------- 统计 ---------------- */
  function monthList(m) {
    return state.expenses.filter(function (e) { return e.date.slice(0, 7) === m; });
  }
  function totalOf(list) { return list.reduce(function (s, e) { return s + e.amount_fen; }, 0); }
  function stats(m) {
    var list = monthList(m).slice().sort(byNewest);
    var total = totalOf(list);
    var byCat = {}, byMem = {}, days = new Array(daysInMonth(m)).fill(0);
    list.forEach(function (e) {
      byCat[e.category] = (byCat[e.category] || 0) + e.amount_fen;
      byMem[e.member] = (byMem[e.member] || 0) + e.amount_fen;
      var d = Number(e.date.slice(8, 10));
      if (d >= 1 && d <= days.length) days[d - 1] += e.amount_fen;
    });
    var cats = Object.keys(byCat).map(function (k) { return { name: k, fen: byCat[k], count: list.filter(function (e) { return e.category === k; }).length }; })
      .sort(function (a, b) { return b.fen - a.fen; });
    var mems = Object.keys(byMem).map(function (k) { return { name: k, fen: byMem[k], count: list.filter(function (e) { return e.member === k; }).length }; })
      .sort(function (a, b) { return b.fen - a.fen; });
    var maxDay = 0, maxDayIdx = -1;
    days.forEach(function (v, i) { if (v > maxDay) { maxDay = v; maxDayIdx = i; } });
    var biggest = list.slice().sort(function (a, b) { return b.amount_fen - a.amount_fen; })[0] || null;
    var isCur = m === curMonth();
    var elapsed = isCur ? Math.min(days.length, Number(today().slice(8, 10))) : days.length;
    elapsed = Math.max(1, elapsed);
    var prev = totalOf(monthList(shiftMonth(m, -1)));
    return {
      month: m, list: list, total: total, count: list.length, byCat: cats, byMem: mems,
      days: days, maxDay: maxDay, maxDayIdx: maxDayIdx, biggest: biggest, avg: Math.round(total / elapsed),
      prev: prev, isCur: isCur, elapsed: isCur ? Number(today().slice(8, 10)) : days.length
    };
  }
  function byNewest(a, b) {
    return a.date === b.date ? (b.seq - a.seq) : (a.date < b.date ? 1 : -1);
  }
  function defaultMonth() {
    if (monthList(curMonth()).length) return curMonth();
    var all = state.expenses.slice().sort(byNewest)[0];
    return all ? all.date.slice(0, 7) : curMonth();
  }
  function deltaText(s) {
    if (!s.prev) return s.total ? '上月没有记账' : '还没有账单';
    var d = (s.total - s.prev) / s.prev * 100;
    if (Math.abs(d) < 0.5) return '与上月持平';
    return '比上月' + (d > 0 ? '多 ' : '少 ') + Math.abs(Math.round(d * 10) / 10) + '%';
  }

  /* ---------------- 导航 ---------------- */
  var NAV = [
    { id: 'stats', label: '本月', icon: 'chart' },
    { id: 'ledger', label: '账单', icon: 'list' },
    { id: 'manage', label: '管理', icon: 'gear' }
  ];
  function navHTML() {
    return NAV.map(function (n) {
      return '<button class="tab' + (n.id === ui.view ? ' is-active' : '') + '" data-act="go" data-view="' + n.id + '"' +
        ' aria-current="' + (n.id === ui.view ? 'page' : 'false') + '">' + svg(n.icon, 21) + '<span>' + n.label + '</span></button>';
    }).join('');
  }

  /* ---------------- 渲染入口 ---------------- */
  function render() {
    var m = ui.month || curMonth();
    document.getElementById('navSide').innerHTML = navHTML();
    document.getElementById('tabbar').innerHTML = navHTML();
    var wide = window.matchMedia('(min-width:880px)').matches;
    var fab = document.getElementById('fabAdd');
    var want = wide ? document.querySelector('.side') : document.body;
    if (fab.parentNode !== want) want.appendChild(fab);
    var vname = ui.view === 'stats' ? '本月' : (ui.view === 'ledger' ? '账单' : '管理');
    document.getElementById('mBar').innerHTML =
      '<span class="brand-mark">家</span><span class="brand-text"><strong>家账</strong><small>' + vname + '</small></span>' +
      '<span class="m-total">' + monthLabel(m) + ' ' + money(totalOf(monthList(m))) + '</span>';
    var foot = document.getElementById('sideFoot');
    foot.innerHTML = storageOK
      ? '账单只保存在这台设备上，不需要账号和网络。'
      : '⚠ 这台设备的浏览器存储不可用，记录关闭后不会保存。';
    var views = document.querySelectorAll('.view');
    for (var i = 0; i < views.length; i++) {
      var v = views[i];
      var on = v.getAttribute('data-view') === ui.view;
      v.classList.toggle('is-active', on);
      if (on && v.getAttribute('data-view') === 'stats') v.innerHTML = viewStats();
      if (on && v.getAttribute('data-view') === 'ledger') v.innerHTML = viewLedger();
      if (on && v.getAttribute('data-view') === 'manage') v.innerHTML = viewManage();
    }
  }
  function go(view) {
    ui.view = view;
    window.scrollTo({ top: 0, behavior: 'auto' });
    render();
  }

  /* ---------------- 视图：本月 ---------------- */
  function viewStats() {
    var m = ui.month || (ui.month = defaultMonth());
    var s = stats(m);
    var canNext = m < curMonth();
    var head =
      '<div class="monthbar">' +
      '<button class="mb-btn" data-act="month-prev" aria-label="上个月">' + svg('chevL', 20) + '</button>' +
      '<div class="mb-title"><strong>' + monthLabel(m) + (s.isCur ? ' · 本月' : '') + '</strong>' +
      '<small>' + (s.count ? (s.isCur ? '已记 ' + s.count + ' 笔，截至 ' + s.elapsed + ' 日' : s.count + ' 笔记录') : '这个月还没有账单') + '</small></div>' +
      (m !== curMonth() && monthList(curMonth()).length
        ? '<button class="mb-today" data-act="month-today">回到本月</button>' : '<span style="width:38px"></span>') +
      '<button class="mb-btn" data-act="month-next"' + (canNext ? '' : ' disabled style="opacity:.35"') + ' aria-label="下个月">' + svg('chevR', 20) + '</button>' +
      '</div>';

    if (!s.count) {
      return head + notice() + emptyMonth(m, s);
    }

    var hero =
      '<div class="card hero span-all">' +
      '<div class="hero-top"><div><div class="hero-label">' + (s.isCur ? '本月已支出' : '当月共支出') + '</div>' +
      '<div class="hero-amount">' + money(s.total) + '</div></div>' +
      '<div class="hero-delta">' + esc(deltaText(s)) + '</div></div>' +
      '<ul class="hero-grid">' +
      '<li><span>' + (s.isCur ? '日均（截至' + s.elapsed + '日）' : '日均') + '</span><b>' + money(s.avg) + '</b></li>' +
      '<li><span>记录笔数</span><b>' + s.count + ' 笔</b></li>' +
      '<li><span>单日最高</span><b>' + (s.maxDay ? money(s.maxDay) : '—') + '</b></li>' +
      '<li><span>最大一笔</span><b>' + (s.biggest ? money(s.biggest.amount_fen) : '—') + '</b></li>' +
      '</ul></div>';

    return head + notice() + '<div class="cols">' + hero + donutCard(s) + memberCard(s) + trendCard(s) + topCard(s) + '</div>';
  }

  function notice() {
    if (!storageOK) {
      return '<div class="notice">' + svg('alert', 18) + '<span>这台设备的浏览器存储被禁用了（可能是隐私模式）。现在记的账，关闭页面后会丢失。</span></div>';
    }
    if (state.sample) {
      return '<div class="notice">' + svg('alert', 18) + '<span>这是为你准备的一份示例账单，先看效果。到「管理 → 账单数据」可以一键清空，从零开始记自己家的账。</span></div>';
    }
    return '';
  }

  function emptyMonth(m, s) {
    var prev = shiftMonth(m, -1), next = shiftMonth(m, 1);
    var jump = monthList(prev).length ? { m: prev, act: 'month-prev' } :
      (monthList(next).length ? { m: next, act: 'month-next' } : null);
    return '<div class="card span-all"><div class="empty">' +
      '<div class="empty-ico">' + svg('wallet', 26) + '</div>' +
      '<h3>' + monthLabel(m) + '还没有账单</h3>' +
      '<p>' + (state.expenses.length ? '这个月还没有记账，也可以先翻翻有账单的月份。' : '记下第一笔，月底就能看到钱都花在了哪里。') + '</p>' +
      '<button class="btn btn-primary" data-act="add">记一笔</button>' +
      (jump ? ' <button class="btn" data-act="' + jump.act + '">看' + shortMonth(jump.m) + '</button>' : '') +
      '</div></div>';
  }

  function donutCard(s) {
    var r = 52, c = 2 * Math.PI * r, off = 0, segs = '';
    s.byCat.forEach(function (g) {
      var len = s.total ? c * g.fen / s.total : 0;
      var draw = Math.max(len - 1.6, 0.6);
      segs += '<circle cx="64" cy="64" r="' + r + '" fill="none" stroke="' + catColor(g.name) + '" stroke-width="15"' +
        ' stroke-dasharray="' + draw.toFixed(2) + ' ' + (c - draw).toFixed(2) + '" stroke-dashoffset="' + (-off).toFixed(2) + '"' +
        ' transform="rotate(-90 64 64)"><title>' + esc(g.name) + ' ' + money(g.fen) + '</title></circle>';
      off += len;
    });
    var ring = '<svg viewBox="0 0 128 128" role="img" aria-label="分类占比">' +
      '<circle cx="64" cy="64" r="52" fill="none" stroke="rgba(30,27,22,.07)" stroke-width="15"/>' + segs + '</svg>';
    var rows = s.byCat.map(function (g) {
      return '<li><button class="legend-row" data-act="pick-cat" data-name="' + esc(g.name) + '">' +
        '<span class="dot" style="background:' + catColor(g.name) + '"></span>' +
        '<span class="name">' + esc(g.name) + '</span>' +
        '<span class="cnt">' + g.count + ' 笔</span>' +
        '<span class="pct">' + pct(g.fen, s.total) + '</span>' +
        '<span class="amt">' + money(g.fen) + '</span></button></li>';
    }).join('');
    return '<div class="card"><div class="card-head"><h2 class="card-title">钱花在哪了</h2>' +
      '<span class="card-sub">点分类看明细</span></div>' +
      '<div class="split"><div class="donut">' + ring +
      '<div class="donut-hole"><b>' + money(s.total) + '</b><span>共 ' + s.byCat.length + ' 类</span></div></div>' +
      '<ul class="legend">' + rows + '</ul></div></div>';
  }

  function memberCard(s) {
    var rows = s.byMem.map(function (g) {
      var color = memberColor(g.name);
      return '<button class="bar-row" data-act="pick-member" data-name="' + esc(g.name) + '">' +
        '<span class="bar-head"><span class="avatar" style="background:' + tint(color, .14) + ';color:' + color + '">' + esc(g.name.slice(0, 1)) + '</span>' +
        '<span class="name">' + esc(g.name) + '</span>' +
        '<span class="pct">' + pct(g.fen, s.total) + '</span>' +
        '<span class="amt">' + money(g.fen) + '</span></span>' +
        '<span class="bar"><i style="width:' + Math.max(2, Math.round(g.fen / s.total * 10000) / 100) + '%;background:' + color + '"></i></span>' +
        '</button>';
    }).join('');
    var top = s.byMem[0];
    return '<div class="card"><div class="card-head"><h2 class="card-title">谁花得多</h2>' +
      '<span class="card-sub">' + (top ? esc(top.name) + ' 最多' : '') + '</span></div>' + rows +
      '<p class="card-sub" style="margin:10px 2px 0">这里的“谁”指记账时选择的家庭成员。</p></div>';
  }

  function trendCard(s) {
    var max = Math.max.apply(null, s.days.concat([1]));
    var bars = s.days.map(function (v, i) {
      var d = s.month + '-' + p2(i + 1);
      var h = v ? Math.max(4, Math.round(v / max * 100)) : 0;
      var future = s.isCur && i + 1 > s.elapsed;
      var cls = 'trend-col' + (i === s.maxDayIdx ? ' is-max' : '');
      var bar = v
        ? '<span class="trend-bar" style="height:' + h + '%"></span>'
        : '<span class="trend-bar is-zero"></span>';
      return '<button class="' + cls + '" data-act="pick-day" data-date="' + d + '"' +
        ' title="' + dayLabel(d) + ' ' + (v ? money(v) : '没有记录') + '" aria-label="' + dayLabel(d) + ' ' + (v ? money(v) : '没有记录') + '">' +
        (future && !v ? '<span style="height:14px"></span>' : bar) + '</button>';
    }).join('');
    var axis = s.days.map(function (v, i) {
      var n = i + 1;
      return '<span>' + (n === 1 || n % 10 === 0 ? n : '') + '</span>';
    }).join('');
    var busiest = s.maxDayIdx >= 0 ? dayLabel(s.month + '-' + p2(s.maxDayIdx + 1)) : '';
    return '<div class="card span-all"><div class="card-head"><h2 class="card-title">每天的节奏</h2>' +
      '<span class="card-sub">花得最多的一天：' + busiest + ' ' + money(s.maxDay) + '</span></div>' +
      '<div class="trend">' + bars + '</div><div class="trend-axis">' + axis + '</div>' +
      '<p class="card-sub" style="margin:12px 2px 0">点任意一天，可以在账单里只看那一天。</p></div>';
  }

  function topCard(s) {
    var top = s.list.slice().sort(function (a, b) { return b.amount_fen - a.amount_fen; }).slice(0, 5);
    var rows = top.map(function (e, i) {
      return '<li><span class="idx">' + (i + 1) + '</span>' + ico(e.category) +
        '<span class="meta"><b>' + esc(e.note || e.category) + '</b><span>' + esc(e.category) + ' · ' + esc(e.member) + ' · ' + dayLabel(e.date) + '</span></span>' +
        '<span class="amt">' + money(e.amount_fen) + '</span></li>';
    }).join('');
    return '<div class="card span-all"><div class="card-head"><h2 class="card-title">本月最大的 5 笔</h2>' +
      '<span class="card-sub">点击查看或修改</span></div><ul class="rank">' + rows + '</ul></div>';
  }

  function ico(cat, size) {
    var c = catColor(cat);
    return '<span class="cat-ico" style="background:' + tint(c, .12) + ';color:' + c + '">' + svg(catIcon(cat), size || 20) + '</span>';
  }

  /* ---------------- 视图：账单 ---------------- */
  function filtered() {
    var m = ui.ledgerMonth, mem = ui.member, cat = ui.category, day = ui.day;
    var kw = ui.keyword.trim().toLowerCase();
    var numK = /^[\d.]+$/.test(kw) ? Math.round(Number(kw) * 100) : null;
    return state.expenses.filter(function (e) {
      if (m !== 'all' && e.date.slice(0, 7) !== m) return false;
      if (day && e.date !== day) return false;
      if (mem && e.member !== mem) return false;
      if (cat && e.category !== cat) return false;
      if (kw) {
        var hay = (e.note + ' ' + e.category + ' ' + e.member).toLowerCase();
        if (hay.indexOf(kw) < 0 && !(numK && e.amount_fen === numK)) return false;
      }
      return true;
    }).sort(byNewest);
  }
  function options(list, cur, allLabel) {
    return (allLabel ? '<option value="">' + allLabel + '</option>' : '') +
      list.map(function (v) { return '<option value="' + esc(v) + '"' + (v === cur ? ' selected' : '') + '>' + esc(v) + '</option>'; }).join('');
  }
  function viewLedger() {
    var list = filtered();
    var total = totalOf(list);
    var months = allMonths();
    var sel = function (name, inner, label) {
      return '<label class="sel' + (name === 'ledgerMonth' ? ' wide' : '') + '"><span class="sr">' + label + '</span>' +
        '<select data-act="filter" data-key="' + name + '" aria-label="' + label + '">' + inner + '</select>' + svg('chevD', 16) + '</label>';
    };
    var dayPill = ui.day ? '<button class="mb-today" data-act="clear-day" style="margin-right:6px">只看 ' + dayLabel(ui.day) + '</button>' : '';
    var head =
      '<div class="card filters span-all card-tight">' +
      '<div class="search">' + svg('search', 19) +
      '<input id="kw" type="search" inputmode="search" placeholder="搜备注、分类、成员，或直接输金额" value="' + esc(ui.keyword) + '" autocomplete="off"></div>' +
      '<div class="selects">' +
      sel('ledgerMonth', '<option value="all"' + (ui.ledgerMonth === 'all' ? ' selected' : '') + '>全部月份</option>' +
        months.map(function (m) { return '<option value="' + m + '"' + (m === ui.ledgerMonth ? ' selected' : '') + '>' + monthLabel(m) + '</option>'; }).join(''), '按月份筛选') +
      sel('member', options(state.members, ui.member, '全部成员'), '按成员筛选') +
      sel('category', options(state.categories, ui.category, '全部分类'), '按分类筛选') +
      '</div>' +
      '<div class="filter-sum"><span>共 <b>' + list.length + '</b> 笔，合计 <b>' + money(total) + '</b></span><span>' + dayPill +
      (ui.day || ui.keyword || ui.member || ui.category || ui.ledgerMonth === 'all'
        ? '<button class="link" data-act="clear-filters">清除筛选</button>' : '') + '</span></div>' +
      '</div>';

    if (!list.length) {
      return '<div class="cols">' + head + '<div class="card span-all"><div class="empty">' +
        '<div class="empty-ico">' + svg('search', 26) + '</div><h3>没有找到账单</h3>' +
        '<p>' + (state.expenses.length ? '换个关键词，或把筛选条件放宽一些。' : '还没有任何账单，先记一笔吧。') + '</p>' +
        (state.expenses.length ? '<button class="btn" data-act="clear-filters">清除筛选</button> ' : '') +
        '<button class="btn btn-primary" data-act="add">记一笔</button></div></div></div>';
    }

    var groups = [], byDate = {};
    list.forEach(function (e) {
      if (!byDate[e.date]) { byDate[e.date] = []; groups.push(e.date); }
      byDate[e.date].push(e);
    });
    var body = groups.map(function (d) {
      var rows = byDate[d].map(function (e) {
        return '<button class="entry" data-act="edit" data-id="' + esc(e.id) + '">' + ico(e.category) +
          '<span class="meta"><b>' + esc(e.note || e.category) + '</b>' +
          '<span>' + esc(e.category) + ' · ' + esc(e.member) + (e.updatedAt ? ' · 已修改' : '') + '</span></span>' +
          '<span class="amt">' + money(e.amount_fen) + '</span></button>';
      }).join('');
      return '<div class="daygroup span-all"><div class="day-head"><div><b>' + dayLabel(d) + '</b>' +
        '<span>' + weekday(d) + '</span></div><span class="sum">' + money(totalOf(byDate[d])) + '</span></div>' +
        rows + '</div>';
    }).join('');

    return '<div class="cols">' + head + body + '</div>';
  }

  /* ---------------- 视图：管理 ---------------- */
  function viewManage() {
    var usedMem = {}, usedCat = {};
    state.expenses.forEach(function (e) {
      usedMem[e.member] = (usedMem[e.member] || 0) + 1;
      usedCat[e.category] = (usedCat[e.category] || 0) + 1;
    });
    var memChips = state.members.map(function (n) {
      var c = memberColor(n);
      return '<span class="mchip"><span class="avatar" style="background:' + tint(c, .14) + ';color:' + c + ';margin:0">' + esc(n.slice(0, 1)) + '</span>' +
        esc(n) + (usedMem[n] ? ' <small>' + usedMem[n] + ' 笔</small>' : ' <small>未使用</small>') +
        (state.members.length > 1 ? '<button class="x" data-act="del-member" data-name="' + esc(n) + '" aria-label="删除成员 ' + esc(n) + '">' + svg('close', 13) + '</button>' : '') + '</span>';
    }).join('');
    var catChips = state.categories.map(function (n) {
      var c = catColor(n);
      return '<span class="mchip"><span class="dot" style="width:10px;height:10px;border-radius:50%;background:' + c + '"></span>' +
        esc(n) + (usedCat[n] ? ' <small>' + usedCat[n] + ' 笔</small>' : ' <small>未使用</small>') +
        (state.categories.length > 1 ? '<button class="x" data-act="del-category" data-name="' + esc(n) + '" aria-label="删除分类 ' + esc(n) + '">' + svg('close', 13) + '</button>' : '') + '</span>';
    }).join('');
    var ds = state.expenses.slice().sort(function (a, b) { return a.date < b.date ? -1 : 1; });
    var span = ds.length ? dayLabel(ds[0].date) + ' — ' + dayLabel(ds[ds.length - 1].date) + '（' + allMonths().filter(function (m) { return monthList(m).length; }).length + ' 个月）' : '—';

    return '<div class="cols narrow">' +
      '<div class="card"><div class="card-head"><h2 class="card-title">家庭成员</h2><span class="card-sub">记一笔时可选</span></div>' +
      '<div class="chip-list">' + memChips + '</div>' +
      '<form class="inline-form" data-act="add-member"><input name="v" maxlength="6" placeholder="新成员名字，如：奶奶" autocomplete="off"><button class="btn btn-primary" type="submit">添加</button></form>' +
      '<span class="err" id="err-member"></span></div>' +

      '<div class="card"><div class="card-head"><h2 class="card-title">开支分类</h2><span class="card-sub">月底按这些分类汇总</span></div>' +
      '<div class="chip-list">' + catChips + '</div>' +
      '<form class="inline-form" data-act="add-category"><input name="v" maxlength="5" placeholder="新分类，如：宠物" autocomplete="off"><button class="btn btn-primary" type="submit">添加</button></form>' +
      '<span class="err" id="err-category"></span></div>' +

      '<div class="card span-all"><div class="card-head"><h2 class="card-title">账单数据</h2></div>' +
      '<div class="stat-line"><span>已记录账单</span><b>' + state.expenses.length + ' 笔，共 ' + money(totalOf(state.expenses)) + '</b></div>' +
      '<div class="stat-line"><span>账单日期范围</span><b>' + span + '</b></div>' +
      '<div class="stat-line"><span>保存位置</span><b>' + (storageOK ? '本机浏览器，不联网' : '无法保存（存储被禁用）') + '</b></div>' +
      '<div class="stat-line"><span>' + monthLabel(ui.month || curMonth()) + '支出</span><b>' + money(totalOf(monthList(ui.month || curMonth()))) + '</b></div>' +
      '<p class="card-sub" style="margin:14px 2px 10px;line-height:1.7">账单只存在这台设备的这个浏览器里：换手机、换浏览器或清除浏览数据都会看不到记录，请留意。</p>' +
      '<button class="btn btn-danger" data-act="clear-all">' + svg('trash', 17) + '清空全部账单</button></div>' +
      '</div>';
  }

  /* ---------------- 弹层 ---------------- */
  var sheetSel = { member: '', category: '' };
  function host() { return document.getElementById('sheetHost'); }
  function openSheet(html, onMount) {
    var h = host();
    h.hidden = false;
    h.innerHTML = '<div class="scrim" data-act="close-sheet"></div>' + html;
    document.body.classList.add('locked');
    if (onMount) onMount(h);
    var first = h.querySelector('[data-focus]');
    if (first) setTimeout(function () { first.focus(); }, 80);
  }
  function closeSheet() {
    var h = host();
    h.hidden = true;
    h.innerHTML = '';
    document.body.classList.remove('locked');
  }
  function snapshot() { return JSON.stringify({ expenses: state.expenses, members: state.members, categories: state.categories }); }
  function restore(snap) {
    var o = JSON.parse(snap);
    state.expenses = o.expenses; state.members = o.members; state.categories = o.categories;
    normalize(state); persist(); render();
  }

  function chipHTML(kind, items, cur, decorate) {
    return items.map(function (v) {
      return '<button type="button" class="chip' + (v === cur ? ' is-on' : '') + '" data-act="pick" data-kind="' + kind + '" data-name="' + esc(v) + '">' +
        decorate(v) + esc(v) + '</button>';
    }).join('');
  }
  function catDot(v) { return '<span class="dot" style="background:' + catColor(v) + '"></span>'; }
  function memDot(v) {
    var c = memberColor(v);
    return '<span class="avatar" style="background:' + tint(c, .14) + ';color:' + c + ';margin:0">' + esc(v.slice(0, 1)) + '</span>';
  }

  function entrySheet(entry) {
    var isNew = !entry;
    var d = isNew
      ? { date: ui.day || today(), member: state.prefs.member || state.members[0], category: state.prefs.category || state.categories[0], amount: '', note: '' }
      : { date: entry.date, member: entry.member, category: entry.category, amount: plain(entry.amount_fen), note: entry.note || '', id: entry.id };
    sheetSel.member = d.member; sheetSel.category = d.category;
    sheetSel.isNew = isNew; sheetSel.id = d.id;

    var html = '<div class="sheet" role="dialog" aria-modal="true" aria-label="' + (isNew ? '记一笔' : '编辑账单') + '">' +
      '<div class="sheet-head"><h2>' + (isNew ? '记一笔' : '编辑账单') + '</h2>' +
      '<button class="sheet-x" data-act="close-sheet" aria-label="关闭">' + svg('close', 17) + '</button></div>' +
      '<div class="sheet-body">' +
      '<div class="field"><label class="field-label" for="f-amount">花了多少钱</label>' +
      '<div class="amount-box"><span class="cur">¥</span>' +
      '<input id="f-amount" data-focus type="text" inputmode="decimal" autocomplete="off" placeholder="0.00" value="' + esc(d.amount) + '" maxlength="12"></div>' +
      '<span class="err" id="e-amount"></span></div>' +
      '<div class="field"><span class="field-label">分类</span><div class="chips" data-group="category">' +
      chipHTML('category', state.categories, d.category, catDot) + '</div></div>' +
      '<div class="field"><span class="field-label">谁花的</span><div class="chips" data-group="member">' +
      chipHTML('member', state.members, d.member, memDot) + '</div></div>' +
      '<div class="field"><label class="field-label" for="f-date">日期</label><div class="date-row">' +
      '<input id="f-date" type="date" value="' + esc(d.date) + '" max="' + today() + '">' +
      '<button type="button" class="quick" data-act="quick-date" data-v="' + today() + '">今天</button>' +
      '<button type="button" class="quick" data-act="quick-date" data-v="' + isoOf(new Date(Date.now() - 864e5)) + '">昨天</button>' +
      '</div><span class="err" id="e-date"></span></div>' +
      '<div class="field"><label class="field-label" for="f-note">备注（可留空）</label>' +
      '<input id="f-note" class="text-input" type="text" maxlength="24" placeholder="如：买菜、加油、门诊" value="' + esc(d.note) + '" autocomplete="off"></div>' +
      '</div>' +
      '<div class="sheet-foot" id="sheetFoot">' +
      (isNew ? '' : '<button class="btn btn-danger" data-act="ask-delete">' + svg('trash', 17) + '删除</button>') +
      '<button class="btn btn-primary" data-act="save">' + (isNew ? '记下这笔' : '保存修改') + '</button>' +
      '</div></div>';
    openSheet(html);
  }

  function askDelete() {
    var f = document.getElementById('sheetFoot');
    f.innerHTML = '<span style="flex:1;font-size:14px;color:var(--warn);font-weight:600">删除后不计入统计</span>' +
      '<button class="btn" data-act="cancel-delete">取消</button>' +
      '<button class="btn btn-danger" data-act="do-delete">确认删除</button>';
  }
  function saveEntry() {
    var h = host();
    var amtEl = h.querySelector('#f-amount'), dateEl = h.querySelector('#f-date'), noteEl = h.querySelector('#f-note');
    var eAmt = h.querySelector('#e-amount'), eDate = h.querySelector('#e-date');
    eAmt.textContent = ''; eDate.textContent = '';
    var fields = h.querySelectorAll('.field');
    for (var fi = 0; fi < fields.length; fi++) fields[fi].classList.remove('has-error');
    var r = parseFen(amtEl.value);
    var ds = (dateEl.value || '').trim();
    if (r.error) {
      eAmt.textContent = r.error; amtEl.closest('.field').classList.add('has-error'); amtEl.closest('.field').classList.add('shake');
      setTimeout(function () { var el = h.querySelector('.shake'); if (el) el.classList.remove('shake'); }, 320);
      amtEl.focus(); return;
    }
    if (!validDate(ds)) { eDate.textContent = '请选择有效日期'; dateEl.closest('.field').classList.add('has-error'); return; }
    if (ds > today()) { eDate.textContent = '还不能记未来的日子，选 ' + dayLabel(today()) + ' 或更早'; dateEl.closest('.field').classList.add('has-error'); return; }
    var snap = snapshot();
    var note = (noteEl.value || '').trim().slice(0, 24);
    var isNew = sheetSel.isNew;
    var obj = { date: ds, member: sheetSel.member, category: sheetSel.category, amount_fen: r.fen, note: note };
    if (isNew) {
      obj.id = newId(); obj.seq = state.nextSeq++;
      state.expenses.push(obj);
    } else {
      var i = indexOfId(sheetSel.id);
      if (i < 0) { closeSheet(); return; }
      obj.id = sheetSel.id; obj.seq = state.expenses[i].seq; obj.updatedAt = today();
      state.expenses[i] = obj;
    }
    state.prefs = { member: obj.member, category: obj.category };
    state.sample = false;
    persist(); closeSheet();
    if (obj.date.slice(0, 7) !== ui.month && monthList(obj.date.slice(0, 7)).length) ui.month = obj.date.slice(0, 7);
    render();
    toast((isNew ? '已记下 ' : '已修改为 ') + money(obj.amount_fen) + ' · ' + esc(obj.category), { label: '撤销', fn: function () { restore(snap); toast('已撤销'); } });
  }
  function deleteEntry() {
    var i = indexOfId(sheetSel.id);
    if (i < 0) { closeSheet(); return; }
    var snap = snapshot();
    var e = state.expenses[i];
    state.expenses.splice(i, 1);
    persist(); closeSheet(); render();
    toast('已删除 ' + dayLabel(e.date) + ' 的 ' + money(e.amount_fen), { label: '撤销', fn: function () { restore(snap); toast('已恢复'); } });
  }
  function indexOfId(id) {
    for (var i = 0; i < state.expenses.length; i++) if (state.expenses[i].id === id) return i;
    return -1;
  }
  function confirmClear() {
    openSheet('<div class="sheet" role="dialog" aria-modal="true" aria-label="清空全部账单">' +
      '<div class="sheet-head"><h2>清空全部账单？</h2><button class="sheet-x" data-act="close-sheet" aria-label="关闭">' + svg('close', 17) + '</button></div>' +
      '<div class="sheet-body"><p style="margin:6px 0 2px;font-size:15px;line-height:1.75">会删除 <b>' + state.expenses.length + '</b> 笔记录（共 ' + money(totalOf(state.expenses)) + '），统计会跟着归零。</p>' +
      '<p class="card-sub" style="margin:10px 0 4px">家庭成员和分类会保留。删除后可以在提示条里点“撤销”找回。</p></div>' +
      '<div class="sheet-foot"><button class="btn" data-act="close-sheet">再想想</button>' +
      '<button class="btn btn-danger" style="flex:1" data-act="do-clear">确认清空</button></div></div>');
  }
  function clearAll() {
    var snap = snapshot();
    state.expenses = [];
    state.sample = false;
    persist(); closeSheet(); render();
    toast('已清空账单', { label: '撤销', fn: function () { restore(snap); toast('已找回全部账单'); } });
  }

  /* ---------------- 提示条 ---------------- */
  function toast(msg, action) {
    var box = document.getElementById('toasts');
    var el = document.createElement('div');
    el.className = 'toast';
    el.innerHTML = '<span>' + msg + '</span>';
    var timer = setTimeout(kill, 4600);
    if (action) {
      var b = document.createElement('button');
      b.className = 't-act';
      b.textContent = action.label;
      b.addEventListener('click', function () { clearTimeout(timer); action.fn(); kill(); });
      el.appendChild(b);
    }
    box.appendChild(el);
    while (box.children.length > 2) box.removeChild(box.firstChild);
    function kill() {
      clearTimeout(timer);
      el.classList.add('is-out');
      setTimeout(function () { if (el.parentNode) el.parentNode.removeChild(el); }, 220);
    }
  }

  /* ---------------- 交互 ---------------- */
  document.addEventListener('click', function (ev) {
    var t = ev.target.closest ? ev.target.closest('[data-act]') : null;
    if (!t) return;
    var act = t.getAttribute('data-act');

    if (act === 'go') {
      if (t.getAttribute('data-view') === 'ledger' && ui.ledgerMonth !== 'all') ui.ledgerMonth = ui.month;
      go(t.getAttribute('data-view'));
      return;
    }
    if (act === 'month-prev') { ui.month = shiftMonth(ui.month, -1); render(); return; }
    if (act === 'month-next') { if (ui.month < curMonth()) { ui.month = shiftMonth(ui.month, 1); render(); } return; }
    if (act === 'month-today') { ui.month = curMonth(); render(); return; }
    if (act === 'add') { entrySheet(null); return; }
    if (act === 'edit') { var e = state.expenses[indexOfId(t.getAttribute('data-id'))]; if (e) entrySheet(e); return; }
    if (act === 'pick-cat') { ui.view = 'ledger'; ui.ledgerMonth = ui.month; ui.category = t.getAttribute('data-name'); ui.member = ''; ui.day = ''; ui.keyword = ''; render(); return; }
    if (act === 'pick-member') { ui.view = 'ledger'; ui.ledgerMonth = ui.month; ui.member = t.getAttribute('data-name'); ui.category = ''; ui.day = ''; ui.keyword = ''; render(); return; }
    if (act === 'pick-day') { ui.view = 'ledger'; ui.ledgerMonth = ui.month; ui.day = t.getAttribute('data-date'); ui.member = ''; ui.category = ''; ui.keyword = ''; render(); return; }
    if (act === 'clear-day') { ui.day = ''; render(); return; }
    if (act === 'clear-filters') { ui.member = ''; ui.category = ''; ui.keyword = ''; ui.day = ''; ui.ledgerMonth = ui.month; render(); return; }
    if (act === 'close-sheet') { closeSheet(); return; }
    if (act === 'save') { saveEntry(); return; }
    if (act === 'ask-delete') { askDelete(); return; }
    if (act === 'cancel-delete') { entrySheet(state.expenses[indexOfId(sheetSel.id)]); return; }
    if (act === 'do-delete') { deleteEntry(); return; }
    if (act === 'clear-all') { confirmClear(); return; }
    if (act === 'do-clear') { clearAll(); return; }
    if (act === 'quick-date') {
      var di = document.getElementById('f-date');
      if (di) { di.value = t.getAttribute('data-v'); document.getElementById('e-date').textContent = ''; }
      return;
    }
    if (act === 'pick') {
      var kind = t.getAttribute('data-kind'), name = t.getAttribute('data-name');
      sheetSel[kind] = name;
      var sib = t.parentNode.querySelectorAll('.chip');
      for (var i = 0; i < sib.length; i++) sib[i].classList.remove('is-on');
      t.classList.add('is-on');
      return;
    }
    if (act === 'del-member' || act === 'del-category') { removeItem(act === 'del-member' ? 'member' : 'category', t.getAttribute('data-name')); return; }
  });

  document.addEventListener('input', function (ev) {
    if (ev.target.id === 'kw') {
      var pos = ev.target.selectionStart;
      ui.keyword = ev.target.value;
      render();
      var el = document.getElementById('kw');
      if (el) { el.focus(); try { el.setSelectionRange(pos, pos); } catch (err) { } }
    }
  });
  document.addEventListener('change', function (ev) {
    var a = ev.target.getAttribute && ev.target.getAttribute('data-act');
    if (a === 'filter') {
      var k = ev.target.getAttribute('data-key');
      ui[k] = ev.target.value || 'all';
      if (k === 'ledgerMonth') ui.day = '';
      render();
    }
  });
  document.addEventListener('submit', function (ev) {
    var a = ev.target.getAttribute && ev.target.getAttribute('data-act');
    if (a === 'add-member' || a === 'add-category') { ev.preventDefault(); addItem(a === 'add-member' ? 'member' : 'category', ev.target); }
  });
  document.addEventListener('keydown', function (ev) {
    if (ev.key === 'Escape' && !host().hidden) closeSheet();
    if (ev.key === 'Enter' && ev.target.id === 'f-amount') { ev.preventDefault(); saveEntry(); }
    if (ev.key === 'Enter' && ev.target.id === 'f-note') { ev.preventDefault(); saveEntry(); }
  });

  function addItem(kind, form) {
    var isM = kind === 'member';
    var list = isM ? state.members : state.categories;
    var err = document.getElementById('err-' + (isM ? 'member' : 'category'));
    var v = (form.v.value || '').trim();
    if (!v) { err.textContent = isM ? '请填写成员名字' : '请填写分类名字'; return; }
    if (v.length > (isM ? 6 : 5)) { err.textContent = isM ? '名字请控制在 6 个字以内' : '分类名请控制在 5 个字以内'; return; }
    if (list.indexOf(v) >= 0) { err.textContent = (isM ? '成员「' : '分类「') + v + '」已经有了'; return; }
    err.textContent = '';
    list.push(v);
    form.v.value = '';
    persist(); render();
    toast('已添加' + (isM ? '成员 ' : '分类 ') + esc(v));
  }
  function removeItem(kind, name) {
    var isM = kind === 'member';
    var list = isM ? state.members : state.categories;
    var used = state.expenses.filter(function (e) { return (isM ? e.member : e.category) === name; }).length;
    if (used) { toast('「' + esc(name) + '」还有 ' + used + ' 笔账单，先在账单里改掉这些记录再删除'); return; }
    if (list.length <= 1) { toast(isM ? '至少保留一位家庭成员' : '至少保留一个分类'); return; }
    var i = list.indexOf(name);
    if (i >= 0) list.splice(i, 1);
    if (state.prefs && (isM ? state.prefs.member : state.prefs.category) === name) {
      state.prefs[kind] = list[0];
    }
    if (isM && ui.member === name) ui.member = '';
    if (!isM && ui.category === name) ui.category = '';
    persist(); render();
    toast('已删除' + (isM ? '成员 ' : '分类 ') + esc(name));
  }

  /* ---------------- 启动 ---------------- */
  state = load();
  if (!state.prefs || !state.members.length) state.prefs = { member: state.members[0], category: state.categories[0] };
  persist();
  ui.month = defaultMonth();
  ui.ledgerMonth = ui.month;
  render();
  window.JZ = { state: function () { return state; }, stats: stats, filtered: filtered, parseFen: parseFen, ui: ui };
})();
