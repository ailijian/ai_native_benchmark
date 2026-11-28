/* 家庭记账本 · 核心逻辑：金额一律以「分」为单位的整数计算，避免浮点误差 */
(function (root) {
  'use strict';

  var MAX_AMOUNT_FEN = 100000000;   // 单笔上限 1,000,000 元
  var NOTE_MAX = 20;
  var MIN_YEAR = 2000;
  var WEEK = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
  var PALETTE = ['#E07A3F', '#3E86A8', '#3F9D6B', '#C2578F', '#5B6FD6', '#B4842B', '#8B6CD6', '#C05B4A', '#2E8B8B', '#9A6B3F'];

  var CATEGORY_ICONS = {
    '餐饮': '<path d="M4 11h16a8 8 0 0 1-16 0z"/><path d="M14.5 3.2l1.2 4.2M17.8 3.2l-1.2 4.2"/>',
    '日用': '<path d="M6 8h12l1.1 12H4.9z"/><path d="M9 8V6.4a3 3 0 0 1 6 0V8"/>',
    '交通': '<path d="M4.2 16.5v-3.2L6 8.5h12l1.8 4.8v3.2z"/><path d="M4.2 13.4h15.6"/><circle cx="7.8" cy="17.8" r="1.4"/><circle cx="16.2" cy="17.8" r="1.4"/>',
    '教育': '<path d="M12 6.6C10.2 5.2 7.4 4.6 4 4.6v12.8c3.4 0 6.2.6 8 2 1.8-1.4 4.6-2 8-2V4.6c-3.4 0-6.2.6-8 2z"/><path d="M12 6.6v12.8"/>',
    '健康': '<circle cx="12" cy="12" r="8.2"/><path d="M12 8.2v7.6M8.2 12h7.6"/>',
    '居住': '<path d="M4 11.2L12 4.4l8 6.8V20H4z"/><path d="M9.8 20v-5.6h4.4V20"/>'
  };
  var DEFAULT_ICON = '<circle cx="12" cy="12" r="7.6"/><path d="M12 8.6v6.8M8.6 12h6.8"/>';

  /* ---------- 小工具 ---------- */
  function pad2(n) { return (n < 10 ? '0' : '') + n; }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  /* ---------- 金额 ---------- */
  function parseAmount(raw) {
    var s = String(raw == null ? '' : raw).trim().replace(/[，,\s￥¥元]/g, '');
    if (!s) return { ok: false, error: '请先填写金额' };
    if (!/^[+-]?[\d.]+$/.test(s)) return { ok: false, error: '金额只能写数字，例如 12.5 或 12.50' };
    if (!/^[+-]?\d+(\.\d*)?$/.test(s)) return { ok: false, error: '金额格式不对，例如 12.5 或 12.50' };
    var sign = s.charAt(0) === '-' ? -1 : 1;
    var parts = s.replace(/^[+-]/, '').split('.');
    var intPart = parts[0].replace(/^0+(?=\d)/, '');
    var decPart = parts[1] || '';
    if (decPart.length > 2) return { ok: false, error: '金额最多两位小数（到角和分），例如 12.50' };
    if (sign < 0) return { ok: false, error: '这里是支出账本，金额请输入正数' };
    if (intPart.length > 7) return { ok: false, error: '单笔最多 1,000,000 元，大额请分两笔记' };
    var fen = parseInt(intPart, 10) * 100 + (decPart ? parseInt((decPart + '00').slice(0, 2), 10) : 0);
    if (!isFinite(fen)) return { ok: false, error: '金额格式不对，例如 12.50' };
    if (fen <= 0) return { ok: false, error: '金额要比 0 大一些哦' };
    if (fen > MAX_AMOUNT_FEN) return { ok: false, error: '单笔最多 1,000,000 元，大额请分两笔记' };
    return { ok: true, fen: fen };
  }

  function fmtFen(fen) {
    var neg = fen < 0;
    var v = Math.abs(fen);
    var yuan = Math.floor(v / 100);
    var cent = v % 100;
    var s = String(yuan), out = '';
    while (s.length > 3) { out = ',' + s.slice(-3) + out; s = s.slice(0, -3); }
    return (neg ? '-' : '') + '¥' + s + out + '.' + (cent < 10 ? '0' : '') + cent;
  }
  function fenToText(fen) { // 用于搜索：1234.56
    var v = Math.abs(fen);
    return String(Math.floor(v / 100)) + '.' + pad2(v % 100);
  }

  /* ---------- 日期 ---------- */
  function isValidYMD(s) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(s || ''))) return false;
    var p = s.split('-');
    var d = new Date(Date.UTC(+p[0], +p[1] - 1, +p[2]));
    return d.getUTCFullYear() === +p[0] && d.getUTCMonth() === +p[1] - 1 && d.getUTCDate() === +p[2];
  }
  function monthOf(s) { return String(s || '').slice(0, 7); }
  function dayOf(s) { return +String(s || '').slice(8, 10); }
  function daysInMonth(mk) { var p = mk.split('-'); return new Date(Date.UTC(+p[0], +p[1], 0)).getUTCDate(); }
  function addMonths(mk, n) {
    var p = mk.split('-');
    var idx = (+p[0]) * 12 + (+p[1] - 1) + n;
    return String(Math.floor(idx / 12)) + '-' + pad2((idx % 12) + 1);
  }
  function shiftDay(ymd, back) {
    var p = String(ymd).split('-');
    var d = new Date(Date.UTC(+p[0], +p[1] - 1, +p[2] - back));
    return d.getUTCFullYear() + '-' + pad2(d.getUTCMonth() + 1) + '-' + pad2(d.getUTCDate());
  }
  function weekday(s) {
    var p = String(s).split('-');
    return WEEK[new Date(Date.UTC(+p[0], +p[1] - 1, +p[2])).getUTCDay()];
  }
  function fmtCNDate(s) { var p = String(s).split('-'); return p[0] + '年' + (+p[1]) + '月' + (+p[2]) + '日'; }
  function fmtCNDateShort(s) { var p = String(s).split('-'); return (+p[1]) + '月' + (+p[2]) + '日'; }
  function fmtCNMonth(mk) { var p = mk.split('-'); return p[0] + '年' + (+p[1]) + '月'; }

  /* ---------- 名单（成员 / 类别） ---------- */
  function normalizeList(items, fallback) {
    var out = [];
    (items || []).forEach(function (it, i) {
      if (typeof it === 'string') it = { name: it };
      var name = String(it.name || '').trim();
      if (!name || out.some(function (x) { return x.name === name; })) return;
      out.push({ name: name, color: it.color || PALETTE[i % PALETTE.length] });
    });
    if (!out.length) out = fallback.map(function (n, i) { return { name: n, color: PALETTE[i % PALETTE.length] }; });
    return out;
  }
  function categoryIcon(name) { return CATEGORY_ICONS[name] || DEFAULT_ICON; }
  function findIn(list, name) {
    for (var i = 0; i < (list || []).length; i++) if (list[i].name === name) return list[i];
    return null;
  }

  /* ---------- 数据校验与规整 ---------- */
  function normalizeSeed(raw) {
    var state = {
      version: 1,
      businessDate: isValidYMD(raw && raw.business_date) ? raw.business_date : todayISO(),
      members: normalizeList(raw && raw.members, ['林岚', '陈宇', '小禾']),
      categories: normalizeList(raw && raw.categories, ['餐饮', '日用', '交通', '教育', '健康', '居住']),
      expenses: []
    };
    var list = (raw && raw.expenses) || [];
    for (var i = 0; i < list.length; i++) {
      var e = list[i] || {};
      var fen = Math.round(Number(e.amount_fen));
      if (!isValidYMD(e.date) || !isFinite(fen) || fen <= 0) continue;
      state.expenses.push({
        id: String(e.id || ('S' + i)),
        date: e.date,
        member: String(e.member || ''),
        category: String(e.category || ''),
        amount_fen: fen,
        note: String(e.note || '')
      });
    }
    // 名单里补上账单出现过的成员与类别
    state.expenses.forEach(function (e) {
      if (e.member && !findIn(state.members, e.member)) state.members.push({ name: e.member, color: PALETTE[state.members.length % PALETTE.length] });
      if (e.category && !findIn(state.categories, e.category)) state.categories.push({ name: e.category, color: PALETTE[state.categories.length % PALETTE.length] });
    });
    return state;
  }

  function validateExpense(input, state, opts) {
    var today = (opts && opts.today) || (state && state.businessDate) || '';
    var errors = {};
    var amt = parseAmount(input.amount);
    if (!amt.ok) errors.amount = amt.error;

    var cat = String(input.category || '').trim();
    if (!cat) errors.category = '请选择花在什么类别上';
    else if (!findIn(state.categories, cat)) errors.category = '这个类别不存在，请重新选择';

    var mem = String(input.member || '').trim();
    if (!mem) errors.member = '请选择是谁花的钱';
    else if (!findIn(state.members, mem)) errors.member = '没有找到这位成员，请重新选择';

    var date = String(input.date || '').trim();
    if (!date) errors.date = '请选择日期';
    else if (!isValidYMD(date)) errors.date = '日期不完整，请按年 / 月 / 日选全';
    else if (date.slice(0, 4) < String(MIN_YEAR)) errors.date = '日期太早了，请重新选择';
    else if (today && date > today) errors.date = '这是已经发生的开支，日期不能晚于 ' + fmtCNDate(today);

    var note = String(input.note || '').trim();
    if (note.length > NOTE_MAX) errors.note = '备注最多 ' + NOTE_MAX + ' 个字';

    return {
      ok: !Object.keys(errors).length,
      errors: errors,
      expense: { date: date, member: mem, category: cat, amount_fen: amt.ok ? amt.fen : 0, note: note }
    };
  }

  function validateName(name, list, kind) {
    var n = String(name || '').trim();
    var who = kind === 'member' ? '成员' : '类别';
    if (!n) return { ok: false, error: '请先输入' + who + '名称' };
    if (n.length < 2) return { ok: false, error: who + '名称至少 2 个字' };
    if (n.length > 6) return { ok: false, error: who + '名称最多 6 个字' };
    if (/[<>"'&\\/|]/.test(n)) return { ok: false, error: who + '名称不能用这些符号' };
    if (findIn(list, n)) return { ok: false, error: who + '「' + n + '」已经有了' };
    return { ok: true, name: n };
  }

  /* ---------- 统计 ---------- */
  function sum(list) { var t = 0; for (var i = 0; i < list.length; i++) t += list[i].amount_fen; return t; }
  function sortDesc(a, b) { return b.value - a.value; }

  // 百分比用「最大余数法」，保证各项相加正好是 100%
  function allocatePct(values, total) {
    if (!total) return values.map(function () { return 0; });
    var raw = values.map(function (v) { return v * 100 / total; });
    var base = raw.map(function (r) { return Math.floor(r); });
    var rest = 100 - base.reduce(function (a, b) { return a + b; }, 0);
    var order = raw.map(function (r, i) { return { i: i, f: r - Math.floor(r) }; })
      .sort(function (a, b) { return b.f - a.f; });
    for (var k = 0; k < rest && k < order.length; k++) base[order[k].i] += 1;
    return base;
  }

  function monthExpenses(state, mk) {
    return state.expenses.filter(function (e) { return monthOf(e.date) === mk; });
  }

  function breakdown(list, keyName, metaList) {
    var map = {};
    list.forEach(function (e) {
      var k = e[keyName] || '未填写';
      if (!map[k]) map[k] = { name: k, value: 0, count: 0 };
      map[k].value += e.amount_fen;
      map[k].count += 1;
    });
    var out = Object.keys(map).map(function (k) { return map[k]; }).sort(sortDesc);
    var pct = allocatePct(out.map(function (x) { return x.value; }), sum(list));
    out.forEach(function (x, i) {
      x.pct = pct[i];
      var m = metaList ? findIn(metaList, x.name) : null;
      x.color = m ? m.color : PALETTE[i % PALETTE.length];
    });
    return out;
  }

  function monthStats(state, mk) {
    var list = monthExpenses(state, mk).slice().sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : 0; });
    var total = sum(list);
    var byCat = breakdown(list, 'category', state.categories);
    var byMem = breakdown(list, 'member', state.members);
    var days = daysInMonth(mk);
    var byDay = [];
    var dayMap = {};
    list.forEach(function (e) {
      if (!dayMap[e.date]) { dayMap[e.date] = { date: e.date, value: 0, count: 0 }; byDay.push(dayMap[e.date]); }
      dayMap[e.date].value += e.amount_fen;
      dayMap[e.date].count += 1;
    });
    var max = list.reduce(function (m, e) { return !m || e.amount_fen > m.amount_fen ? e : m; }, null);
    var peak = byDay.reduce(function (m, d) { return !m || d.value > m.value ? d : m; }, null);
    var elapsed = mk === monthOf(state.businessDate) ? Math.min(dayOf(state.businessDate), days) : days;
    return {
      month: mk,
      label: fmtCNMonth(mk),
      total: total,
      count: list.length,
      days: days,
      elapsed: elapsed,
      avg: elapsed > 0 ? Math.round(total / elapsed) : 0,
      avgPerDayInMonth: days > 0 ? Math.round(total / days) : 0,
      byCategory: byCat,
      byMember: byMem,
      byDay: byDay,
      maxDay: peak,
      biggest: max,
      top: list.slice().sort(function (a, b) { return b.amount_fen - a.amount_fen; }).slice(0, 5),
      expenses: list
    }
  }

  function monthTotals(state) {
    var map = {};
    state.expenses.forEach(function (e) {
      var mk = monthOf(e.date);
      if (!map[mk]) map[mk] = { month: mk, total: 0, count: 0 };
      map[mk].total += e.amount_fen;
      map[mk].count += 1;
    });
    return Object.keys(map).sort().reverse().map(function (k) { return map[k]; });
  }

  function availableMonths(state) {
    var set = {}; set[monthOf(state.businessDate)] = true;
    state.expenses.forEach(function (e) { set[monthOf(e.date)] = true; });
    return Object.keys(set).sort().reverse();
  }

  // 环比：与上月比较，返回 {fen, pct, dir}
  function comparePrev(state, mk) {
    var cur = sum(monthExpenses(state, mk));
    var prevMk = addMonths(mk, -1);
    var prev = sum(monthExpenses(state, prevMk));
    if (!prev) return { hasPrev: false, cur: cur, prev: prev, fen: cur - prev, pct: 0, dir: cur > 0 ? 'up' : 'flat' };
    var diff = cur - prev;
    var pct = Math.round(Math.abs(diff) * 1000 / prev) / 10;
    return { hasPrev: true, cur: cur, prev: prev, fen: diff, pct: pct, dir: diff > 0 ? 'up' : diff < 0 ? 'down' : 'flat' };
  }

  function matches(e, q) {
    if (!q) return true;
    var s = q.toLowerCase();
    var hay = [e.note, e.member, e.category, e.date, fmtFen(e.amount_fen), fenToText(e.amount_fen), String(e.amount_fen),
      fmtCNDate(e.date), fmtCNDateShort(e.date), weekday(e.date)].join(' ').toLowerCase();
    return hay.indexOf(s) >= 0;
  }

  function filterExpenses(state, f) {
    f = f || {};
    var out = state.expenses.filter(function (e) {
      if (f.month && monthOf(e.date) !== f.month) return false;
      if (f.member && e.member !== f.member) return false;
      if (f.category && e.category !== f.category) return false;
      if (f.q && !matches(e, f.q)) return false;
      return true;
    });
    return out.sort(function (a, b) { return a.date < b.date ? 1 : a.date > b.date ? -1 : (b.seq || 0) - (a.seq || 0); });
  }

  function groupByDay(list) {
    var out = [], map = {};
    list.forEach(function (e) {
      if (!map[e.date]) { map[e.date] = { date: e.date, items: [], total: 0 }; out.push(map[e.date]); }
      map[e.date].items.push(e);
      map[e.date].total += e.amount_fen;
    });
    return out;
  }

  function sortAll(state) {
    state.expenses.sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : (a.seq || 0) - (b.seq || 0); });
  }

  function nextId(state) {
    var n = 1;
    state.expenses.forEach(function (e) {
      var m = /^[A-Za-z]*0*(\d+)$/.exec(String(e.id));
      if (m && +m[1] >= n) n = +m[1] + 1;
    });
    return 'E' + String(n) + Date.now().toString(36).slice(-3);
  }

  function todayISO() {
    var d = new Date();
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
  }

  root.LedgerCore = {
    MAX_AMOUNT_FEN: MAX_AMOUNT_FEN, NOTE_MAX: NOTE_MAX, PALETTE: PALETTE,
    categoryIcon: categoryIcon, esc: esc,
    parseAmount: parseAmount, fmtFen: fmtFen, fenToText: fenToText,
    isValidYMD: isValidYMD, monthOf: monthOf, dayOf: dayOf, daysInMonth: daysInMonth,
    addMonths: addMonths, shiftDay: shiftDay, weekday: weekday,
    fmtCNDate: fmtCNDate, fmtCNDateShort: fmtCNDateShort, fmtCNMonth: fmtCNMonth,
    normalizeSeed: normalizeSeed, normalizeList: normalizeList, findIn: findIn,
    validateExpense: validateExpense, validateName: validateName,
    sum: sum, allocatePct: allocatePct, monthExpenses: monthExpenses, breakdown: breakdown,
    monthStats: monthStats, monthTotals: monthTotals, availableMonths: availableMonths,
    comparePrev: comparePrev, matches: matches, filterExpenses: filterExpenses,
    groupByDay: groupByDay, sortAll: sortAll, nextId: nextId, todayISO: todayISO
  };
})(typeof window !== 'undefined' ? window : this);
