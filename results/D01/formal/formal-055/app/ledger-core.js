/* 家庭记账本领域内核：金额一律以整数分计算，统计均为账单的派生结果。 */
(function (root) {
  'use strict';

  var STORAGE_KEY = 'family-ledger:v1';
  var STATE_VERSION = 1;
  var MAX_FEN = 9999999999; // ¥99,999,999.99
  var MAX_NOTE = 40;

  function isIntegerFen(v) {
    return typeof v === 'number' && isFinite(v) && Math.floor(v) === v && v >= 0;
  }

  // "32.5" -> 3250；只做十进制字符串解析，不经浮点
  function parseAmountToFen(input) {
    if (typeof input !== 'string') {
      if (typeof input === 'number' && isFinite(input)) input = String(input);
      else return { ok: false, error: '请输入金额' };
    }
    var text = input.trim();
    if (!text) return { ok: false, error: '请输入金额' };
    if (!/^\d+(\.\d*)?$|^\.\d+$/.test(text)) return { ok: false, error: '金额只能是数字，例如 32.50' };
    var parts = text.split('.');
    var intPart = parts[0] === '' ? '0' : parts[0];
    var fracPart = parts.length > 1 ? parts[1] : '';
    if (fracPart.length > 2) return { ok: false, error: '金额最多保留两位小数' };
    while (fracPart.length < 2) fracPart += '0';
    if (intPart.replace(/^0+/, '').length > 8) return { ok: false, error: '金额过大，请检查是否多输了数字' };
    var fen = parseInt(intPart, 10) * 100 + parseInt(fracPart || '0', 10);
    if (!isFinite(fen)) return { ok: false, error: '金额只能是数字，例如 32.50' };
    if (fen === 0) return { ok: false, error: '金额需大于 0 元' };
    if (fen > MAX_FEN) return { ok: false, error: '金额过大，请检查是否多输了数字' };
    return { ok: true, fen: fen };
  }

  function pad2(n) { return (n < 10 ? '0' : '') + n; }

  function groupDigits(intText) {
    return intText.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  }

  // 123456 -> "¥1,234.56"
  function formatFen(fen) {
    if (!isIntegerFen(fen)) return '¥0.00';
    var yuan = Math.floor(fen / 100);
    return '¥' + groupDigits(String(yuan)) + '.' + pad2(fen % 100);
  }

  // 大字号场景：金额与符号分离
  function splitFen(fen) {
    if (!isIntegerFen(fen)) fen = 0;
    var yuan = Math.floor(fen / 100);
    return { symbol: '¥', int: groupDigits(String(yuan)), dec: pad2(fen % 100) };
  }

  function isValidDateString(value) {
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
    var p = value.split('-');
    var y = +p[0], m = +p[1], d = +p[2];
    if (m < 1 || m > 12 || d < 1) return false;
    var days = [31, (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0 ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
    return d <= days[m - 1];
  }

  function monthKeyOf(dateStr) {
    return typeof dateStr === 'string' && dateStr.length >= 7 ? dateStr.slice(0, 7) : '';
  }

  function shiftMonth(month, delta) {
    var p = month.split('-');
    var y = +p[0], m = +p[1] - 1 + delta;
    y += Math.floor(m / 12);
    m = ((m % 12) + 12) % 12;
    return y + '-' + pad2(m + 1);
  }

  function daysInMonth(month) {
    var p = month.split('-');
    var y = +p[0], m = +p[1];
    return new Date(Date.UTC(y, m, 0)).getUTCDate();
  }

  function formatMonth(month) {
    var p = month.split('-');
    return p[0] + '年' + (+p[1]) + '月';
  }

  function normalizeExpense(raw) {
    if (!raw || typeof raw !== 'object') return null;
    var fen = typeof raw.amountFen === 'number' ? raw.amountFen
      : (typeof raw.amount_fen === 'number' ? raw.amount_fen : NaN);
    if (!isIntegerFen(fen)) return null;
    var date = typeof raw.date === 'string' ? raw.date : '';
    if (!isValidDateString(date)) return null;
    var member = typeof raw.member === 'string' ? raw.member.trim() : '';
    var category = typeof raw.category === 'string' ? raw.category.trim() : '';
    if (!member || !category) return null;
    var note = typeof raw.note === 'string' ? raw.note.trim() : '';
    return {
      id: typeof raw.id === 'string' && raw.id ? raw.id : null,
      date: date,
      member: member,
      category: category,
      amountFen: fen,
      note: note.slice(0, MAX_NOTE)
    };
  }

  function validateDraft(draft, ctx) {
    var errors = {};
    var amount = parseAmountToFen(draft && draft.amount);
    if (!amount.ok) errors.amount = amount.error;
    var date = draft && typeof draft.date === 'string' ? draft.date.trim() : '';
    if (!date) errors.date = '请选择日期';
    else if (!isValidDateString(date)) errors.date = '日期格式不正确，请重新选择';
    var member = draft && typeof draft.member === 'string' ? draft.member.trim() : '';
    if (!member) errors.member = '请选择家庭成员';
    else if (ctx.members.indexOf(member) === -1) errors.member = '家庭成员不在清单中';
    var category = draft && typeof draft.category === 'string' ? draft.category.trim() : '';
    if (!category) errors.category = '请选择类别';
    else if (ctx.categories.indexOf(category) === -1) errors.category = '类别不在清单中';
    var note = draft && typeof draft.note === 'string' ? draft.note.trim() : '';
    if (note.length > MAX_NOTE) errors.note = '备注最多 ' + MAX_NOTE + ' 个字';
    return { valid: Object.keys(errors).length === 0, errors: errors, fen: amount.ok ? amount.fen : null };
  }

  function nextId(expenses) {
    var max = 0;
    for (var i = 0; i < expenses.length; i++) {
      var m = /^E(\d+)$/.exec(expenses[i].id || '');
      if (m && +m[1] > max) max = +m[1];
    }
    var n = max + 1;
    return 'E' + (n < 100 ? (n < 10 ? '00' : '0') : '') + n;
  }

  function createExpense(draft, ctx) {
    var result = validateDraft(draft, ctx);
    if (!result.valid) return { ok: false, errors: result.errors };
    return {
      ok: true,
      expense: {
        id: nextId(ctx.expenses),
        date: draft.date.trim(),
        member: draft.member.trim(),
        category: draft.category.trim(),
        amountFen: result.fen,
        note: (draft.note || '').trim()
      }
    };
  }

  function sortExpenses(list) {
    return list.slice().sort(function (a, b) {
      if (a.date !== b.date) return a.date < b.date ? 1 : -1;
      return a.id < b.id ? 1 : (a.id > b.id ? -1 : 0);
    });
  }

  // 占比按 0.1% 精度用最大余数法分配，保证合计恰为 100.0%
  function allocateShares(fens, totalFen) {
    var n = fens.length;
    var shares = new Array(n);
    if (!totalFen) { for (var z = 0; z < n; z++) shares[z] = 0; return shares; }
    var raw = [], floors = [], sum = 0;
    for (var i = 0; i < n; i++) {
      var v = fens[i] * 1000 / totalFen;
      var f = Math.floor(v);
      raw.push(v); floors.push(f); sum += f;
    }
    var rest = 1000 - sum;
    var order = fens.map(function (_, idx) { return idx; }).sort(function (a, b) {
      return (raw[b] - floors[b]) - (raw[a] - floors[a]);
    });
    for (var k = 0; k < rest; k++) floors[order[k % n]] += 1;
    for (var j = 0; j < n; j++) shares[j] = floors[j] / 10;
    return shares;
  }

  function breakdown(expenses, keyName, order) {
    var map = {};
    var total = 0;
    for (var i = 0; i < expenses.length; i++) {
      var e = expenses[i];
      var k = e[keyName];
      if (!map[k]) map[k] = { name: k, fen: 0, count: 0 };
      map[k].fen += e.amountFen;
      map[k].count += 1;
      total += e.amountFen;
    }
    var items = Object.keys(map).map(function (k) { return map[k]; });
    items.sort(function (a, b) {
      if (b.fen !== a.fen) return b.fen - a.fen;
      var ai = order ? order.indexOf(a.name) : -1;
      var bi = order ? order.indexOf(b.name) : -1;
      if (ai !== bi) return (ai === -1 ? 999 : ai) - (bi === -1 ? 999 : bi);
      return a.name < b.name ? -1 : 1;
    });
    var shares = allocateShares(items.map(function (it) { return it.fen; }), total);
    for (var s = 0; s < items.length; s++) items[s].share = shares[s];
    return { total: total, items: items };
  }

  function monthStats(expenses, month, ctx) {
    var inMonth = expenses.filter(function (e) { return monthKeyOf(e.date) === month; });
    var total = inMonth.reduce(function (sum, e) { return sum + e.amountFen; }, 0);
    var max = null;
    for (var i = 0; i < inMonth.length; i++) {
      if (!max || inMonth[i].amountFen > max.amountFen) max = inMonth[i];
    }
    var dim = daysInMonth(month);
    var today = ctx && ctx.today ? ctx.today : null;
    var elapsed = monthKeyOf(today) === month ? Math.min(dim, +today.slice(8, 10)) : dim;
    if (elapsed < 1) elapsed = 1;
    return {
      month: month,
      count: inMonth.length,
      totalFen: total,
      dailyAverageFen: inMonth.length ? Math.round(total / elapsed) : 0,
      elapsedDays: elapsed,
      daysInMonth: dim,
      maxExpense: max,
      byCategory: breakdown(inMonth, 'category', ctx ? ctx.categories : null),
      byMember: breakdown(inMonth, 'member', ctx ? ctx.members : null),
      expenses: sortExpenses(inMonth)
    };
  }

  function listMonths(expenses) {
    var seen = {};
    for (var i = 0; i < expenses.length; i++) {
      var m = monthKeyOf(expenses[i].date);
      if (m) seen[m] = true;
    }
    return Object.keys(seen).sort();
  }

  function trendSeries(expenses, endMonth, count) {
    var months = [];
    for (var i = count - 1; i >= 0; i--) months.push(shiftMonth(endMonth, -i));
    return months.map(function (m) {
      var fen = 0, n = 0;
      for (var j = 0; j < expenses.length; j++) {
        if (monthKeyOf(expenses[j].date) === m) { fen += expenses[j].amountFen; n++; }
      }
      return { month: m, fen: fen, count: n };
    });
  }

  function filterExpenses(expenses, query) {
    var q = query || {};
    var keyword = (q.keyword || '').trim().toLowerCase();
    return sortExpenses(expenses.filter(function (e) {
      if (q.member && e.member !== q.member) return false;
      if (q.category && e.category !== q.category) return false;
      if (q.from && e.date < q.from) return false;
      if (q.to && e.date > q.to) return false;
      if (q.month && monthKeyOf(e.date) !== q.month) return false;
      if (keyword) {
        var hay = (e.note + ' ' + e.category + ' ' + e.member + ' ' + e.date).toLowerCase();
        if (hay.indexOf(keyword) === -1) return false;
      }
      return true;
    }));
  }

  function groupByDate(expenses) {
    var groups = [];
    var index = {};
    sortExpenses(expenses).forEach(function (e) {
      if (!(e.date in index)) {
        index[e.date] = { date: e.date, fen: 0, items: [] };
        groups.push(index[e.date]);
      }
      index[e.date].fen += e.amountFen;
      index[e.date].items.push(e);
    });
    return groups;
  }

  function seedState(seed) {
    var expenses = [];
    var raw = (seed && seed.expenses) || [];
    for (var i = 0; i < raw.length; i++) {
      var e = normalizeExpense(raw[i]);
      if (e) { if (!e.id) e.id = nextId(expenses); expenses.push(e); }
    }
    return {
      version: STATE_VERSION,
      businessDate: (seed && seed.business_date) || null,
      currency: (seed && seed.currency) || 'CNY',
      members: ((seed && seed.members) || []).slice(),
      categories: ((seed && seed.categories) || []).slice(),
      expenses: sortExpenses(expenses)
    };
  }

  function normalizeState(raw) {
    if (!raw || typeof raw !== 'object' || !Array.isArray(raw.expenses)) return null;
    var expenses = [];
    for (var i = 0; i < raw.expenses.length; i++) {
      var e = normalizeExpense(raw.expenses[i]);
      if (e) { if (!e.id) e.id = nextId(expenses); expenses.push(e); }
    }
    // 有账单却全部无法解析 = 存储结构损坏，交由调用方回退到种子；
    // 空数组是用户删完的合法结果，必须保留。
    if (raw.expenses.length > 0 && expenses.length === 0) return null;
    return {
      version: STATE_VERSION,
      businessDate: typeof raw.businessDate === 'string' ? raw.businessDate : null,
      currency: typeof raw.currency === 'string' ? raw.currency : 'CNY',
      members: Array.isArray(raw.members) ? raw.members.slice() : [],
      categories: Array.isArray(raw.categories) ? raw.categories.slice() : [],
      expenses: sortExpenses(expenses)
    };
  }

  // 已有用户数据一律优先，种子只在首次（或存储损坏）时使用，绝不覆盖用户账单
  function loadState(storage, seed) {
    var rawText = null;
    try { rawText = storage.getItem(STORAGE_KEY); } catch (err) { rawText = null; }
    if (rawText) {
      try {
        var parsed = normalizeState(JSON.parse(rawText));
        if (parsed) return parsed;
      } catch (err) { /* 损坏的存储按首次打开处理 */ }
    }
    return seedState(seed);
  }

  function saveState(storage, state) {
    try {
      storage.setItem(STORAGE_KEY, JSON.stringify(state));
      return true;
    } catch (err) {
      return false;
    }
  }

  root.LedgerCore = {
    STORAGE_KEY: STORAGE_KEY,
    MAX_NOTE: MAX_NOTE,
    parseAmountToFen: parseAmountToFen,
    formatFen: formatFen,
    splitFen: splitFen,
    isValidDateString: isValidDateString,
    monthKeyOf: monthKeyOf,
    shiftMonth: shiftMonth,
    daysInMonth: daysInMonth,
    formatMonth: formatMonth,
    allocateShares: allocateShares,
    breakdown: breakdown,
    monthStats: monthStats,
    listMonths: listMonths,
    trendSeries: trendSeries,
    filterExpenses: filterExpenses,
    groupByDate: groupByDate,
    validateDraft: validateDraft,
    createExpense: createExpense,
    sortExpenses: sortExpenses,
    normalizeExpense: normalizeExpense,
    seedState: seedState,
    loadState: loadState,
    saveState: saveState
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
