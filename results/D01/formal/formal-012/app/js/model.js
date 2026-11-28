/* 暖暖账本 · 数据与纯逻辑（浏览器与 Node 通用） */
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) { module.exports = api; }
  root.FLModel = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var STORAGE_KEY = 'warm-family-ledger.v1';
  var BUSINESS_DATE = '2026-11-28';
  var MAX_FEN = 999999999; // ¥9,999,999.99

  var CATEGORIES = [
    { name: '餐饮', icon: '🍜', color: '#F0742E' },
    { name: '日用', icon: '🧺', color: '#3D8BFD' },
    { name: '交通', icon: '🚗', color: '#1FA97C' },
    { name: '教育', icon: '📚', color: '#8E5BD9' },
    { name: '健康', icon: '💊', color: '#E2574C' },
    { name: '居住', icon: '🏠', color: '#E39A1F' }
  ];
  var MEMBERS = ['林岚', '陈宇', '小禾'];
  var MEMBER_PALETTE = ['#5B8DEF', '#1FA97C', '#E8A33D', '#8E5BD9', '#E2574C', '#3D8BFD'];

  var FIXTURE_EXPENSES = [
    ['E001','2026-10-02','林岚','餐饮',3250,'早餐'],
    ['E002','2026-10-04','陈宇','日用',8620,'家庭日用品'],
    ['E003','2026-10-05','小禾','交通',1200,'公交充值'],
    ['E004','2026-10-08','小禾','教育',18900,'绘画课程'],
    ['E005','2026-10-11','林岚','健康',6850,'门诊'],
    ['E006','2026-10-12','陈宇','居住',21680,'水电费'],
    ['E007','2026-10-15','陈宇','餐饮',14650,'周末聚餐'],
    ['E008','2026-10-18','林岚','日用',4399,'清洁用品'],
    ['E009','2026-10-21','陈宇','交通',5600,'加油'],
    ['E010','2026-10-24','小禾','教育',3580,'练习册'],
    ['E011','2026-10-26','林岚','餐饮',9735,'蔬菜采购'],
    ['E012','2026-10-30','陈宇','居住',12000,'网络费'],
    ['E013','2026-11-01','林岚','日用',5680,'纸巾补货'],
    ['E014','2026-11-03','陈宇','餐饮',4835,'周二晚餐'],
    ['E015','2026-11-04','小禾','交通',1800,'交通卡'],
    ['E016','2026-11-06','林岚','健康',9750,'配药'],
    ['E017','2026-11-07','小禾','教育',26800,'游泳课'],
    ['E018','2026-11-10','陈宇','居住',23860,'水电费'],
    ['E019','2026-11-12','林岚','餐饮',12345,'家庭买菜'],
    ['E020','2026-11-15','陈宇','交通',8800,'加油'],
    ['E021','2026-11-18','小禾','教育',6580,'故事书'],
    ['E022','2026-11-20','林岚','日用',7450,'厨具'],
    ['E023','2026-11-23','陈宇','餐饮',17590,'家庭聚餐'],
    ['E024','2026-11-26','林岚','居住',9900,'物业维修']
  ];

  function seedExpenses() {
    return FIXTURE_EXPENSES.map(function (r) {
      return { id: r[0], date: r[1], member: r[2], category: r[3], amount_fen: r[4], note: r[5], source: 'fixture' };
    });
  }

  var DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

  function isRealDate(s) {
    if (!DATE_RE.test(s)) return false;
    var d = new Date(s + 'T00:00:00');
    if (isNaN(d.getTime())) return false;
    return d.toISOString().slice(0, 10) === s || isoLocal(d) === s;
  }
  function isoLocal(d) {
    var m = String(d.getMonth() + 1); if (m.length < 2) m = '0' + m;
    var day = String(d.getDate()); if (day.length < 2) day = '0' + day;
    return d.getFullYear() + '-' + m + '-' + day;
  }

  function normalizeExpense(e) {
    if (!e || typeof e !== 'object') return null;
    if (typeof e.id !== 'string' || !e.id) return null;
    if (!isRealDate(e.date)) return null;
    if (typeof e.member !== 'string' || !e.member) return null;
    if (typeof e.category !== 'string' || !e.category) return null;
    if (!Number.isSafeInteger(e.amount_fen) || e.amount_fen <= 0 || e.amount_fen > MAX_FEN) return null;
    return {
      id: e.id, date: e.date, member: e.member, category: e.category,
      amount_fen: e.amount_fen, note: typeof e.note === 'string' ? e.note : '',
      source: e.source || 'manual'
    };
  }

  function readStorage() {
    try {
      if (typeof localStorage === 'undefined') return null;
      return localStorage.getItem(STORAGE_KEY);
    } catch (err) { return null; }
  }

  function load() {
    var raw = readStorage();
    if (raw) {
      try {
        var data = JSON.parse(raw);
        if (data && data.v === 1 && Array.isArray(data.expenses)) {
          var list = data.expenses.map(normalizeExpense).filter(Boolean);
          var today = isRealDate(data.today) ? data.today : BUSINESS_DATE;
          return { expenses: list, today: today };
        }
      } catch (err) { /* 损坏则重新播种 */ }
    }
    var s = { expenses: seedExpenses(), today: BUSINESS_DATE };
    save(s);
    return s;
  }

  function save(state) {
    try {
      if (typeof localStorage === 'undefined') return;
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ v: 1, today: state.today, expenses: state.expenses }));
    } catch (err) { /* 存储不可用时本次会话仍可用 */ }
  }

  function nextId(expenses) {
    var max = 0;
    expenses.forEach(function (e) {
      var m = /^E(\d+)$/.exec(e.id || '');
      if (m) { var n = parseInt(m[1], 10); if (n > max) max = n; }
    });
    var s = String(max + 1);
    while (s.length < 3) s = '0' + s;
    return 'E' + s;
  }

  /* ---------- 金额：一律以“分”为整数单位 ---------- */
  function yuanToFen(str) {
    if (typeof str !== 'string') return null;
    var s = str.trim();
    if (!/^\d+(\.\d{1,2})?$/.test(s)) return null;
    var f = Math.round(parseFloat(s) * 100);
    if (!Number.isSafeInteger(f)) return null;
    return f;
  }
  function fenToYuanStr(fen) {
    var yuan = Math.floor(fen / 100);
    var c = fen % 100;
    return c === 0 ? String(yuan) : (c % 10 === 0 ? yuan + '.' + (c / 10) : yuan + '.' + String(c).padStart(2, '0'));
  }
  function groupDigits(intStr) { return intStr.replace(/\B(?=(\d{3})+(?!\d))/g, ','); }
  function formatMoney(fen) {
    var yuan = Math.floor(fen / 100);
    var cents = String(fen % 100).padStart(2, '0');
    return '¥' + groupDigits(String(yuan)) + '.' + cents;
  }
  function formatYuanOnly(fen) {
    var yuan = Math.floor(fen / 100);
    var cents = String(fen % 100).padStart(2, '0');
    return groupDigits(String(yuan)) + '.' + cents;
  }

  /* ---------- 查询与聚合 ---------- */
  function monthOf(dateStr) { return (dateStr || '').slice(0, 7); }
  function monthLabel(month) {
    var p = month.split('-');
    return p[0] + '年' + parseInt(p[1], 10) + '月';
  }
  function shiftMonth(month, delta) {
    var p = month.split('-');
    var y = parseInt(p[0], 10), m = parseInt(p[1], 10) - 1 + delta;
    y += Math.floor(m / 12); m = ((m % 12) + 12) % 12;
    return y + '-' + String(m + 1).padStart(2, '0');
  }
  function daysInMonth(month) {
    var p = month.split('-');
    return new Date(parseInt(p[0], 10), parseInt(p[1], 10), 0).getDate();
  }
  function sortDesc(list) {
    return list.slice().sort(function (a, b) {
      if (a.date !== b.date) return a.date < b.date ? 1 : -1;
      return a.id < b.id ? 1 : -1;
    });
  }
  function filterExpenses(expenses, opts) {
    opts = opts || {};
    var kw = (opts.keyword || '').trim().toLowerCase();
    return expenses.filter(function (e) {
      if (opts.month && monthOf(e.date) !== opts.month) return false;
      if (opts.category && e.category !== opts.category) return false;
      if (opts.member && e.member !== opts.member) return false;
      if (kw) {
        var hay = [e.note, e.member, e.category, String(e.amount_fen), fenToYuanStr(e.amount_fen), e.date, e.id]
          .join('\n').toLowerCase();
        if (hay.indexOf(kw) === -1) return false;
      }
      return true;
    });
  }
  function summarize(expenses) {
    var total = 0;
    for (var i = 0; i < expenses.length; i++) total += expenses[i].amount_fen;
    return { total_fen: total, count: expenses.length };
  }
  function breakdown(expenses, key) {
    var map = {};
    expenses.forEach(function (e) { map[e[key]] = (map[e[key]] || 0) + e.amount_fen; });
    return Object.keys(map)
      .map(function (k) { return { key: k, value_fen: map[k] }; })
      .sort(function (a, b) { return b.value_fen - a.value_fen; });
  }
  function monthsAvailable(expenses) {
    var set = {};
    expenses.forEach(function (e) { set[monthOf(e.date)] = 1; });
    return Object.keys(set).sort().reverse();
  }

  /* ---------- 元数据 ---------- */
  function catMeta(name) {
    for (var i = 0; i < CATEGORIES.length; i++) {
      if (CATEGORIES[i].name === name) return CATEGORIES[i];
    }
    return { name: name, icon: '💸', color: '#8A867C' };
  }
  function memberColor(name) {
    var idx = MEMBERS.indexOf(name);
    if (idx >= 0) return MEMBER_PALETTE[idx % MEMBER_PALETTE.length];
    var h = 0;
    for (var i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) >>> 0;
    return MEMBER_PALETTE[h % MEMBER_PALETTE.length];
  }

  /* ---------- 变更操作（就地修改 state.expenses 数组） ---------- */
  function addExpense(state, input) {
    var e = {
      id: nextId(state.expenses),
      date: input.date, member: input.member, category: input.category,
      amount_fen: input.amount_fen, note: (input.note || '').trim(),
      source: 'manual'
    };
    state.expenses.push(e);
    return e;
  }
  function updateExpense(state, id, patch) {
    for (var i = 0; i < state.expenses.length; i++) {
      if (state.expenses[i].id === id) {
        var e = state.expenses[i];
        e.date = patch.date; e.member = patch.member; e.category = patch.category;
        e.amount_fen = patch.amount_fen; e.note = (patch.note || '').trim();
        e.updated = true;
        return e;
      }
    }
    return null;
  }
  function deleteExpense(state, id) {
    for (var i = 0; i < state.expenses.length; i++) {
      if (state.expenses[i].id === id) { state.expenses.splice(i, 1); return true; }
    }
    return false;
  }

  /* ---------- 校验（返回中文错误信息或 null） ---------- */
  function validateExpense(input, today) {
    if (input.amount_fen === null || input.amount_fen === undefined) return '请输入正确的金额（数字，最多两位小数）';
    if (!Number.isSafeInteger(input.amount_fen) || input.amount_fen <= 0) return '金额需大于 0';
    if (input.amount_fen > MAX_FEN) return '单笔金额不能超过 ¥9,999,999.99';
    if (!isRealDate(input.date)) return '请选择有效日期';
    if (today && input.date > today) return '记账日期不能晚于今天';
    if (!input.member) return '请选择家庭成员';
    if (!input.category) return '请选择支出类别';
    if ((input.note || '').length > 30) return '备注最多 30 个字';
    return null;
  }

  function escapeHtml(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  return {
    STORAGE_KEY: STORAGE_KEY, BUSINESS_DATE: BUSINESS_DATE, MAX_FEN: MAX_FEN,
    CATEGORIES: CATEGORIES, MEMBERS: MEMBERS, FIXTURE_EXPENSES: FIXTURE_EXPENSES,
    seedExpenses: seedExpenses, isRealDate: isRealDate, normalizeExpense: normalizeExpense,
    load: load, save: save, nextId: nextId,
    yuanToFen: yuanToFen, fenToYuanStr: fenToYuanStr, formatMoney: formatMoney, formatYuanOnly: formatYuanOnly, groupDigits: groupDigits,
    monthOf: monthOf, monthLabel: monthLabel, shiftMonth: shiftMonth, daysInMonth: daysInMonth, sortDesc: sortDesc,
    filterExpenses: filterExpenses, summarize: summarize, breakdown: breakdown, monthsAvailable: monthsAvailable,
    catMeta: catMeta, memberColor: memberColor,
    addExpense: addExpense, updateExpense: updateExpense, deleteExpense: deleteExpense,
    validateExpense: validateExpense, escapeHtml: escapeHtml
  };
});
