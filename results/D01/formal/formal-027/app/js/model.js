'use strict';
var Model = (function () {
  var STORAGE_KEY = 'family-ledger.v1';

  var DEFAULT_CATEGORIES = [
    { name: '餐饮', icon: '🍚', color: '#F27059' },
    { name: '日用', icon: '🧺', color: '#2FA39A' },
    { name: '交通', icon: '🚇', color: '#538ED6' },
    { name: '教育', icon: '📚', color: '#9C6ADE' },
    { name: '健康', icon: '💊', color: '#E8A33D' },
    { name: '居住', icon: '🏠', color: '#6C8E7F' }
  ];
  var EXTRA_COLORS = ['#D96BA0', '#5FBDB3', '#7C8AE0', '#C98A4B', '#4FA97E', '#B56AE0', '#D98E4A', '#5A9BD5'];
  var MEMBER_COLORS = ['#538ED6', '#E8A33D', '#9C6ADE', '#2FA39A', '#D96BA0', '#6C8E7F'];

  function pad3(n) { n = String(n); while (n.length < 3) n = '0' + n; return n; }

  function parseAmountText(text) {
    if (typeof text !== 'string') return { ok: false, reason: 'empty' };
    var t = text.trim();
    if (!t) return { ok: false, reason: 'empty' };
    if (!(/^(\d+(\.\d{1,2})?|\.\d{1,2})$/.test(t))) return { ok: false, reason: 'format' };
    var parts = t.split('.');
    var yuan = parts[0] ? parseInt(parts[0], 10) : 0;
    var frac = ((parts[1] || '') + '00').slice(0, 2);
    var fen = yuan * 100 + parseInt(frac, 10);
    if (!isFinite(fen) || fen <= 0) return { ok: false, reason: 'zero' };
    if (yuan > 999999999) return { ok: false, reason: 'tooBig' };
    return { ok: true, fen: fen };
  }

  function fmtYuan(fen) {
    fen = Math.abs(Math.round(fen));
    var yuan = Math.floor(fen / 100);
    var frac = fen % 100;
    var s = String(yuan).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    return s + '.' + (frac < 10 ? '0' : '') + frac;
  }

  var WEEKDAYS = ['日', '一', '二', '三', '四', '五', '六'];
  function weekdayCN(dateStr) {
    var p = dateStr.split('-');
    var d = new Date(parseInt(p[0], 10), parseInt(p[1], 10) - 1, parseInt(p[2], 10));
    return '周' + WEEKDAYS[d.getDay()];
  }
  function isValidDateStr(s) {
    if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
    var y = +s.slice(0, 4), m = +s.slice(5, 7), d = +s.slice(8, 10);
    if (y < 2000 || y > 2099 || m < 1 || m > 12) return false;
    var dt = new Date(y, m - 1, d);
    return dt.getFullYear() === y && dt.getMonth() === m - 1 && dt.getDate() === d;
  }
  function daysInMonth(month) { return new Date(+month.slice(0, 4), +month.slice(5, 7), 0).getDate(); }
  function monthKey(dateStr) { return dateStr.slice(0, 7); }
  function fmtMonthCN(month) { return month.slice(0, 4) + '年' + (+month.slice(5, 7)) + '月'; }
  function shiftMonth(month, delta) {
    var y = +month.slice(0, 4), m = +month.slice(5, 7) + delta;
    while (m > 12) { m -= 12; y += 1; }
    while (m < 1) { m += 12; y -= 1; }
    return y + '-' + (m < 10 ? '0' : '') + m;
  }

  function defaultCategoryMeta(name) {
    for (var i = 0; i < DEFAULT_CATEGORIES.length; i++) {
      if (DEFAULT_CATEGORIES[i].name === name) return { name: name, icon: DEFAULT_CATEGORIES[i].icon, color: DEFAULT_CATEGORIES[i].color };
    }
    return null;
  }

  function seedFromFixture(fixture) {
    var expenses = fixture.expenses.map(function (e) {
      return { id: e.id, date: e.date, member: e.member, category: e.category, amountFen: e.amount_fen, note: e.note || '' };
    });
    var maxSeq = 0;
    expenses.forEach(function (e) {
      var m = /^E0*(\d+)$/.exec(e.id);
      if (m && +m[1] > maxSeq) maxSeq = +m[1];
    });
    var categories = fixture.categories.map(function (name) {
      return defaultCategoryMeta(name) || { name: name, icon: '🏷️', color: EXTRA_COLORS[0] };
    });
    var members = fixture.members.map(function (name, i) {
      return { name: name, color: MEMBER_COLORS[i % MEMBER_COLORS.length] };
    });
    return {
      version: 1,
      referenceDate: fixture.business_date,
      seq: maxSeq,
      members: members,
      categories: categories,
      expenses: expenses
    };
  }

  function load(storage, fixture) {
    var raw = null;
    try { raw = storage.getItem(STORAGE_KEY); } catch (e) { raw = null; }
    if (raw) {
      try {
        var s = JSON.parse(raw);
        if (s && s.version === 1 && Array.isArray(s.expenses) && Array.isArray(s.members) && Array.isArray(s.categories)) {
          syncReferenceLists(s);
          return s;
        }
      } catch (e) { /* 数据损坏：重新播种 */ }
    }
    return seedFromFixture(fixture);
  }

  function save(storage, state) {
    try { storage.setItem(STORAGE_KEY, JSON.stringify(state)); return true; } catch (e) { return false; }
  }

  function syncReferenceLists(state) {
    var i, j, e;
    for (i = 0; i < state.expenses.length; i++) {
      e = state.expenses[i];
      var hasM = false, hasC = false;
      for (j = 0; j < state.members.length; j++) if (state.members[j].name === e.member) hasM = true;
      for (j = 0; j < state.categories.length; j++) if (state.categories[j].name === e.category) hasC = true;
      if (!hasM) state.members.push({ name: e.member, color: MEMBER_COLORS[state.members.length % MEMBER_COLORS.length] });
      if (!hasC) state.categories.push(defaultCategoryMeta(e.category) || { name: e.category, icon: '🏷️', color: EXTRA_COLORS[state.categories.length % EXTRA_COLORS.length] });
    }
  }

  function categoryMeta(state, name) {
    for (var i = 0; i < state.categories.length; i++) if (state.categories[i].name === name) return state.categories[i];
    return { name: name, icon: '🏷️', color: '#8A867D' };
  }
  function memberMeta(state, name) {
    for (var i = 0; i < state.members.length; i++) if (state.members[i].name === name) return state.members[i];
    return { name: name, color: '#8A867D' };
  }

  function refMonth(state) { return monthKey(state.referenceDate); }

  function expensesInMonth(state, month) {
    var out = state.expenses.filter(function (e) { return monthKey(e.date) === month; });
    out.sort(function (a, b) { return a.date < b.date ? 1 : a.date > b.date ? -1 : 0; });
    return out;
  }

  function groupByDay(list) {
    var groups = [], byDate = {};
    for (var i = 0; i < list.length; i++) {
      var e = list[i];
      if (!byDate[e.date]) { byDate[e.date] = { date: e.date, items: [], dayTotalFen: 0 }; groups.push(byDate[e.date]); }
      byDate[e.date].items.push(e);
      byDate[e.date].dayTotalFen += e.amountFen;
    }
    return groups;
  }

  function monthStats(state, month) {
    var list = expensesInMonth(state, month);
    var total = 0, count = list.length, maxItem = null;
    var catMap = {}, memMap = {};
    list.forEach(function (e) {
      total += e.amountFen;
      catMap[e.category] = (catMap[e.category] || 0) + e.amountFen;
      memMap[e.member] = (memMap[e.member] || 0) + e.amountFen;
      if (!maxItem || e.amountFen > maxItem.amountFen) maxItem = e;
    });
    function toArr(map) {
      return Object.keys(map).map(function (k) {
        return { name: k, totalFen: map[k], share: total > 0 ? map[k] / total : 0 };
      }).sort(function (a, b) { return b.totalFen - a.totalFen; });
    }
    var top = list.slice().sort(function (a, b) { return b.amountFen - a.amountFen; }).slice(0, 3);
    return {
      month: month, totalFen: total, count: count, maxItem: maxItem,
      byCategory: toArr(catMap), byMember: toArr(memMap), topExpenses: top
    };
  }

  function overviewMonths(state, refM, back) {
    var months = [];
    var sums = {};
    state.expenses.forEach(function (e) { var k = monthKey(e.date); sums[k] = (sums[k] || 0) + e.amountFen; });
    for (var i = back - 1; i >= 0; i--) {
      var m = shiftMonth(refM, -i);
      months.push({ month: m, totalFen: sums[m] || 0 });
    }
    return months;
  }

  function validateExpenseInput(state, input) {
    var errors = {};
    var amt = parseAmountText(input.amountText);
    if (!amt.ok) errors.amount = amt.reason === 'format' ? '金额格式不对，最多两位小数' : amt.reason === 'tooBig' ? '金额太大了' : '请输入大于 0 的金额';
    if (!input.member) errors.member = '请选择成员';
    if (!input.category) errors.category = '请选择类别';
    if (!isValidDateStr(input.date)) errors.date = '请选择有效日期';
    return { ok: !Object.keys(errors).length, errors: errors, fen: amt.ok ? amt.fen : 0 };
  }

  function addExpense(state, input) {
    state.seq += 1;
    var item = {
      id: 'E' + pad3(state.seq), date: input.date, member: input.member,
      category: input.category, amountFen: input.fen, note: (input.note || '').slice(0, 30)
    };
    state.expenses.unshift(item);
    syncReferenceLists(state);
    return item;
  }

  function findExpense(state, id) {
    for (var i = 0; i < state.expenses.length; i++) if (state.expenses[i].id === id) return state.expenses[i];
    return null;
  }

  function updateExpense(state, id, patch) {
    var e = findExpense(state, id);
    if (!e) return null;
    if (patch.date !== undefined) e.date = patch.date;
    if (patch.member !== undefined) e.member = patch.member;
    if (patch.category !== undefined) e.category = patch.category;
    if (patch.amountFen !== undefined) e.amountFen = patch.amountFen;
    if (patch.note !== undefined) e.note = String(patch.note).slice(0, 30);
    syncReferenceLists(state);
    return e;
  }

  function deleteExpense(state, id) {
    for (var i = 0; i < state.expenses.length; i++) {
      if (state.expenses[i].id === id) { state.expenses.splice(i, 1); return true; }
    }
    return false;
  }

  function addMember(state, name) {
    name = String(name || '').trim();
    if (!name) return { ok: false, reason: '请输入成员名称' };
    if (name.length > 8) return { ok: false, reason: '名称太长（最多 8 个字）' };
    for (var i = 0; i < state.members.length; i++) if (state.members[i].name === name) return { ok: false, reason: '已有成员「' + name + '」' };
    state.members.push({ name: name, color: MEMBER_COLORS[state.members.length % MEMBER_COLORS.length] });
    return { ok: true, member: state.members[state.members.length - 1] };
  }

  function addCategory(state, name, icon) {
    name = String(name || '').trim();
    if (!name) return { ok: false, reason: '请输入类别名称' };
    if (name.length > 6) return { ok: false, reason: '名称太长（最多 6 个字）' };
    for (var i = 0; i < state.categories.length; i++) if (state.categories[i].name === name) return { ok: false, reason: '已有类别「' + name + '」' };
    var meta = defaultCategoryMeta(name);
    var cat = meta || {
      name: name,
      icon: icon || '🏷️',
      color: EXTRA_COLORS[state.categories.length % EXTRA_COLORS.length]
    };
    state.categories.push(cat);
    return { ok: true, category: cat };
  }

  function amountToText(fen) {
    var yuan = Math.floor(fen / 100), frac = fen % 100;
    if (frac === 0) return String(yuan);
    if (frac % 10 === 0) return yuan + '.' + (frac / 10);
    return yuan + '.' + (frac < 10 ? '0' : '') + frac;
  }

  return {
    STORAGE_KEY: STORAGE_KEY,
    parseAmountText: parseAmountText, fmtYuan: fmtYuan, amountToText: amountToText,
    weekdayCN: weekdayCN, isValidDateStr: isValidDateStr, daysInMonth: daysInMonth,
    monthKey: monthKey, fmtMonthCN: fmtMonthCN, shiftMonth: shiftMonth,
    seedFromFixture: seedFromFixture, load: load, save: save, syncReferenceLists: syncReferenceLists,
    categoryMeta: categoryMeta, memberMeta: memberMeta, refMonth: refMonth,
    expensesInMonth: expensesInMonth, groupByDay: groupByDay, monthStats: monthStats,
    overviewMonths: overviewMonths, validateExpenseInput: validateExpenseInput,
    addExpense: addExpense, findExpense: findExpense, updateExpense: updateExpense,
    deleteExpense: deleteExpense, addMember: addMember, addCategory: addCategory
  };
})();
