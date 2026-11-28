/* 家庭记账本 · 纯逻辑层（无 DOM 依赖） */
(function (root) {
  'use strict';

  var STORAGE_KEY = 'jtz.v1';
  var SCHEMA_VERSION = 1;

  // ---------- 金额（单位：分，整数） ----------
  function parseAmountYuan(input) {
    if (input === null || input === undefined) return { ok: false, error: 'empty' };
    var s = String(input).trim();
    if (s === '') return { ok: false, error: 'empty' };
    if (/^[+-]?[\d.,，]+(\.\d*)?$/.test(s) === false || /^-/.test(s)) {
      if (/^-/.test(s)) return { ok: false, error: 'negative' };
      return { ok: false, error: 'invalid' };
    }
    var normalized = s.replace(/[,，]/g, '');
    if (/^\d+(\.\d*)?$/.test(normalized) === false) return { ok: false, error: 'invalid' };
    var parts = normalized.split('.');
    if (parts[1] && parts[1].length > 2) return { ok: false, error: 'precision' };
    var yuanInt = parseInt(parts[0], 10);
    var frac = 0;
    if (parts[1] && parts[1].length > 0) {
      frac = parts[1].length === 1 ? parseInt(parts[1], 10) * 10 : parseInt(parts[1], 10);
    }
    var fen = yuanInt * 100 + frac;
    if (!isFinite(fen)) return { ok: false, error: 'invalid' };
    if (fen === 0) return { ok: false, error: 'zero' };
    if (fen > 99999999999) return { ok: false, error: 'overflow' };
    return { ok: true, fen: fen };
  }

  function formatFen(fen) {
    var neg = fen < 0;
    var abs = Math.abs(fen);
    var yuan = Math.floor(abs / 100);
    var jiaoFen = String(abs % 100);
    if (jiaoFen.length === 1) jiaoFen = '0' + jiaoFen;
    var grouped = String(yuan).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    return (neg ? '-¥' : '¥') + grouped + '.' + jiaoFen;
  }

  function fenToInput(fen) {
    var abs = Math.abs(fen);
    var yuan = Math.floor(abs / 100);
    var jiaoFen = String(abs % 100);
    if (jiaoFen.length === 1) jiaoFen = '0' + jiaoFen;
    return yuan + '.' + jiaoFen;
  }

  // ---------- 日期 ----------
  function isValidDate(str) {
    if (typeof str !== 'string' || /^\d{4}-\d{2}-\d{2}$/.test(str) === false) return false;
    var y = parseInt(str.slice(0, 4), 10);
    var m = parseInt(str.slice(5, 7), 10);
    var d = parseInt(str.slice(8, 10), 10);
    if (y < 2000 || y > 2100 || m < 1 || m > 12) return false;
    var daysInMonth = [31, (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0 ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
    return d >= 1 && d <= daysInMonth[m - 1];
  }

  function monthOf(dateStr) { return String(dateStr).slice(0, 7); }

  function formatMonthLabel(month) {
    return parseInt(month.slice(0, 4), 10) + '年' + parseInt(month.slice(5, 7), 10) + '月';
  }

  function formatDayLabel(dateStr) {
    return parseInt(dateStr.slice(8, 10), 10) + '日';
  }

  // ---------- 状态与种子 ----------
  function buildSeedState(seed) {
    var expenses = seed.expenses.map(function (e) {
      return {
        id: e.id,
        date: e.date,
        member: e.member,
        category: e.category,
        amountFen: e.amount_fen,
        note: e.note || ''
      };
    });
    return {
      version: SCHEMA_VERSION,
      businessDate: seed.business_date,
      currency: seed.currency,
      members: seed.members.slice(),
      categories: seed.categories.slice(),
      expenses: expenses,
      seeded: true
    };
  }

  function isValidState(state) {
    if (!state || typeof state !== 'object') return false;
    if (state.version !== SCHEMA_VERSION) return false;
    if (!Array.isArray(state.members) || !Array.isArray(state.categories) || !Array.isArray(state.expenses)) return false;
    for (var i = 0; i < state.expenses.length; i++) {
      var e = state.expenses[i];
      if (!e || typeof e.id !== 'string' || !isValidDate(e.date)) return false;
      if (typeof e.amountFen !== 'number' || !isFinite(e.amountFen) || e.amountFen <= 0 || Math.floor(e.amountFen) !== e.amountFen) return false;
      if (typeof e.member !== 'string' || typeof e.category !== 'string') return false;
    }
    return true;
  }

  function loadState(storage, seed) {
    var raw = null;
    try { raw = storage.getItem(STORAGE_KEY); } catch (err) { raw = null; }
    if (raw) {
      try {
        var parsed = JSON.parse(raw);
        if (isValidState(parsed)) return parsed;
      } catch (err) { /* 损坏则回退种子 */ }
    }
    var fresh = buildSeedState(seed);
    saveState(storage, fresh);
    return fresh;
  }

  function saveState(storage, state) {
    storage.setItem(STORAGE_KEY, JSON.stringify(state));
  }

  function clearState(storage) { storage.removeItem(STORAGE_KEY); }

  function nextExpenseId(expenses) {
    var max = 0;
    expenses.forEach(function (e) {
      var m = /^E(\d+)$/.exec(e.id);
      if (m) max = Math.max(max, parseInt(m[1], 10));
    });
    var n = String(max + 1);
    while (n.length < 3) n = '0' + n;
    return 'E' + n;
  }

  // ---------- 校验与增删改 ----------
  function validateExpense(state, input) {
    var errors = {};
    var amount = parseAmountYuan(input.amountText);
    if (!amount.ok) {
      errors.amount = ({
        empty: '请输入金额',
        invalid: '金额格式不正确，请使用数字',
        negative: '金额不能为负数',
        zero: '金额必须大于 0',
        precision: '金额最多保留两位小数',
        overflow: '金额过大，请检查输入'
      })[amount.error];
    }
    if (!input.member) errors.member = '请选择成员';
    else if (state.members.indexOf(input.member) === -1) errors.member = '成员不存在';
    if (!input.category) errors.category = '请选择类别';
    else if (state.categories.indexOf(input.category) === -1) errors.category = '类别不存在';
    if (!input.date) errors.date = '请选择日期';
    else if (!isValidDate(input.date)) errors.date = '日期无效，格式应为 2026-11-28';
    var note = input.note === undefined || input.note === null ? '' : String(input.note).trim();
    if (note.length > 50) errors.note = '备注不超过 50 字';
    return { ok: Object.keys(errors).length === 0, errors: errors, amountFen: amount.ok ? amount.fen : null, note: note };
  }

  function addExpense(state, input) {
    var v = validateExpense(state, input);
    if (!v.ok) return { ok: false, errors: v.errors };
    var expense = {
      id: nextExpenseId(state.expenses),
      date: input.date,
      member: input.member,
      category: input.category,
      amountFen: v.amountFen,
      note: v.note
    };
    state.expenses.push(expense);
    return { ok: true, expense: expense };
  }

  function findExpense(state, id) {
    for (var i = 0; i < state.expenses.length; i++) if (state.expenses[i].id === id) return state.expenses[i];
    return null;
  }

  function updateExpense(state, id, input) {
    var target = findExpense(state, id);
    if (!target) return { ok: false, errors: { id: '账单不存在' } };
    var v = validateExpense(state, input);
    if (!v.ok) return { ok: false, errors: v.errors };
    target.date = input.date;
    target.member = input.member;
    target.category = input.category;
    target.amountFen = v.amountFen;
    target.note = v.note;
    return { ok: true, expense: target };
  }

  function deleteExpense(state, id) {
    var idx = -1;
    for (var i = 0; i < state.expenses.length; i++) if (state.expenses[i].id === id) { idx = i; break; }
    if (idx === -1) return false;
    state.expenses.splice(idx, 1);
    return true;
  }

  // ---------- 查询与统计 ----------
  function listMonths(state) {
    var seen = {};
    state.expenses.forEach(function (e) { seen[monthOf(e.date)] = true; });
    return Object.keys(seen).sort().reverse();
  }

  function sortExpenses(list) {
    return list.slice().sort(function (a, b) {
      if (a.date !== b.date) return a.date < b.date ? 1 : -1;
      return a.id < b.id ? 1 : -1;
    });
  }

  function filterExpenses(state, opts) {
    opts = opts || {};
    var keyword = opts.keyword ? String(opts.keyword).trim() : '';
    var out = state.expenses.filter(function (e) {
      if (opts.month && monthOf(e.date) !== opts.month) return false;
      if (opts.member && e.member !== opts.member) return false;
      if (opts.category && e.category !== opts.category) return false;
      if (keyword) {
        var hay = (e.note || '') + ' ' + e.member + ' ' + e.category + ' ' + e.id;
        if (hay.indexOf(keyword) === -1) return false;
      }
      return true;
    });
    return sortExpenses(out);
  }

  function groupByDay(list) {
    var groups = [];
    var map = {};
    list.forEach(function (e) {
      if (!map[e.date]) {
        map[e.date] = { date: e.date, items: [], totalFen: 0 };
        groups.push(map[e.date]);
      }
      map[e.date].items.push(e);
      map[e.date].totalFen += e.amountFen;
    });
    return groups;
  }

  function monthSummary(state, month) {
    var items = filterExpenses(state, { month: month });
    var totalFen = 0;
    var catMap = {};
    var memMap = {};
    items.forEach(function (e) {
      totalFen += e.amountFen;
      catMap[e.category] = (catMap[e.category] || 0) + e.amountFen;
      memMap[e.member] = (memMap[e.member] || 0) + e.amountFen;
    });
    function toSorted(map) {
      return Object.keys(map).map(function (k) {
        return { name: k, fen: map[k], percent: totalFen > 0 ? Math.round(map[k] * 1000 / totalFen) / 10 : 0 };
      }).sort(function (a, b) { return b.fen - a.fen; });
    }
    return {
      month: month,
      totalFen: totalFen,
      count: items.length,
      byCategory: toSorted(catMap),
      byMember: toSorted(memMap),
      items: items
    };
  }

  function monthlyTotals(state, limit) {
    var map = {};
    state.expenses.forEach(function (e) {
      var m = monthOf(e.date);
      map[m] = (map[m] || 0) + e.amountFen;
    });
    var months = Object.keys(map).sort();
    if (limit && months.length > limit) months = months.slice(months.length - limit);
    return months.map(function (m) { return { month: m, fen: map[m] }; });
  }

  // ---------- 成员与类别管理 ----------
  function addNamed(state, field, name) {
    var trimmed = name === null || name === undefined ? '' : String(name).trim();
    if (trimmed === '') return { ok: false, error: '名称不能为空' };
    if (trimmed.length > 10) return { ok: false, error: '名称不超过 10 字' };
    if (state[field].indexOf(trimmed) !== -1) return { ok: false, error: '已存在同名项' };
    state[field].push(trimmed);
    return { ok: true, name: trimmed };
  }

  function addMember(state, name) { return addNamed(state, 'members', name); }
  function addCategory(state, name) { return addNamed(state, 'categories', name); }

  root.FinanceCore = {
    STORAGE_KEY: STORAGE_KEY,
    parseAmountYuan: parseAmountYuan,
    formatFen: formatFen,
    fenToInput: fenToInput,
    isValidDate: isValidDate,
    monthOf: monthOf,
    formatMonthLabel: formatMonthLabel,
    formatDayLabel: formatDayLabel,
    buildSeedState: buildSeedState,
    loadState: loadState,
    saveState: saveState,
    clearState: clearState,
    validateExpense: validateExpense,
    addExpense: addExpense,
    updateExpense: updateExpense,
    deleteExpense: deleteExpense,
    findExpense: findExpense,
    nextExpenseId: nextExpenseId,
    listMonths: listMonths,
    filterExpenses: filterExpenses,
    groupByDay: groupByDay,
    monthSummary: monthSummary,
    monthlyTotals: monthlyTotals,
    addMember: addMember,
    addCategory: addCategory
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
