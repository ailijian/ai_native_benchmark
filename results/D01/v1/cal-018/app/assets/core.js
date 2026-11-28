(function (global) {
  'use strict';

  var STORAGE_KEY = 'family-ledger.v1';
  var CORRUPT_KEY = 'family-ledger.v1.corrupt';
  var BUSINESS_DATE = '2026-11-28';
  var MEMBERS = ['林岚', '陈宇', '小禾'];
  var CATEGORIES = ['餐饮', '日用', '交通', '教育', '健康', '居住'];

  var SEED_EXPENSES = [
    { id: 'E001', date: '2026-10-02', member: '林岚', category: '餐饮', amount_fen: 3250, note: '早餐' },
    { id: 'E002', date: '2026-10-04', member: '陈宇', category: '日用', amount_fen: 8620, note: '家庭日用品' },
    { id: 'E003', date: '2026-10-05', member: '小禾', category: '交通', amount_fen: 1200, note: '公交充值' },
    { id: 'E004', date: '2026-10-08', member: '小禾', category: '教育', amount_fen: 18900, note: '绘画课程' },
    { id: 'E005', date: '2026-10-11', member: '林岚', category: '健康', amount_fen: 6850, note: '门诊' },
    { id: 'E006', date: '2026-10-12', member: '陈宇', category: '居住', amount_fen: 21680, note: '水电费' },
    { id: 'E007', date: '2026-10-15', member: '陈宇', category: '餐饮', amount_fen: 14650, note: '周末聚餐' },
    { id: 'E008', date: '2026-10-18', member: '林岚', category: '日用', amount_fen: 4399, note: '清洁用品' },
    { id: 'E009', date: '2026-10-21', member: '陈宇', category: '交通', amount_fen: 5600, note: '加油' },
    { id: 'E010', date: '2026-10-24', member: '小禾', category: '教育', amount_fen: 3580, note: '练习册' },
    { id: 'E011', date: '2026-10-26', member: '林岚', category: '餐饮', amount_fen: 9735, note: '蔬菜采购' },
    { id: 'E012', date: '2026-10-30', member: '陈宇', category: '居住', amount_fen: 12000, note: '网络费' },
    { id: 'E013', date: '2026-11-01', member: '林岚', category: '日用', amount_fen: 5680, note: '纸巾补货' },
    { id: 'E014', date: '2026-11-03', member: '陈宇', category: '餐饮', amount_fen: 4835, note: '周二晚餐' },
    { id: 'E015', date: '2026-11-04', member: '小禾', category: '交通', amount_fen: 1800, note: '交通卡' },
    { id: 'E016', date: '2026-11-06', member: '林岚', category: '健康', amount_fen: 9750, note: '配药' },
    { id: 'E017', date: '2026-11-07', member: '小禾', category: '教育', amount_fen: 26800, note: '游泳课' },
    { id: 'E018', date: '2026-11-10', member: '陈宇', category: '居住', amount_fen: 23860, note: '水电费' },
    { id: 'E019', date: '2026-11-12', member: '林岚', category: '餐饮', amount_fen: 12345, note: '家庭买菜' },
    { id: 'E020', date: '2026-11-15', member: '陈宇', category: '交通', amount_fen: 8800, note: '加油' },
    { id: 'E021', date: '2026-11-18', member: '小禾', category: '教育', amount_fen: 6580, note: '故事书' },
    { id: 'E022', date: '2026-11-20', member: '林岚', category: '日用', amount_fen: 7450, note: '厨具' },
    { id: 'E023', date: '2026-11-23', member: '陈宇', category: '餐饮', amount_fen: 17590, note: '家庭聚餐' },
    { id: 'E024', date: '2026-11-26', member: '林岚', category: '居住', amount_fen: 9900, note: '物业维修' }
  ];

  var MAX_AMOUNT_FEN = 100000000;

  function isValidDateString(s) {
    if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
    var y = +s.slice(0, 4), m = +s.slice(5, 7), d = +s.slice(8, 10);
    if (m < 1 || m > 12) return false;
    var days = [31, (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0 ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
    return d >= 1 && d <= days[m - 1];
  }

  function parseAmountInput(input) {
    if (typeof input === 'number') input = String(input);
    if (typeof input !== 'string') return { ok: false, error: '请填写金额' };
    var s = input.replace(/[\s,，]/g, '');
    if (s === '') return { ok: false, error: '请填写金额' };
    if (!/^\d+(\.\d{1,2})?$/.test(s)) return { ok: false, error: '金额格式不正确，请输入数字，最多两位小数' };
    var fen = Math.round(parseFloat(s) * 100);
    if (!(fen > 0)) return { ok: false, error: '金额需要大于 0' };
    if (fen > MAX_AMOUNT_FEN) return { ok: false, error: '金额过大，请检查输入' };
    return { ok: true, fen: fen };
  }

  function formatFen(fen) {
    if (!isFinite(fen)) fen = 0;
    var neg = fen < 0;
    var intPart = Math.floor(Math.abs(fen) / 100);
    var frac = String(Math.abs(fen) % 100);
    if (frac.length === 1) frac = '0' + frac;
    var grouped = String(intPart).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    return (neg ? '-¥' : '¥') + grouped + '.' + frac;
  }

  function validateExpenseInput(input, opts) {
    var errors = [];
    var members = opts.members || MEMBERS;
    var categories = opts.categories || CATEGORIES;
    var value = {
      date: typeof input.date === 'string' ? input.date : '',
      member: typeof input.member === 'string' ? input.member : '',
      category: typeof input.category === 'string' ? input.category : '',
      note: typeof input.note === 'string' ? input.note.trim() : '',
      amountFen: null
    };
    if (!isValidDateString(value.date)) errors.push('请选择有效日期（格式 2026-11-28）');
    if (members.indexOf(value.member) === -1) errors.push('请选择家庭成员');
    if (categories.indexOf(value.category) === -1) errors.push('请选择支出类别');
    var amountResult;
    if (typeof input.amountFen === 'number') {
      amountResult = (input.amountFen > 0 && Number.isInteger(input.amountFen) && input.amountFen <= MAX_AMOUNT_FEN)
        ? { ok: true, fen: input.amountFen }
        : { ok: false, error: '金额需要是大于 0 的整数分' };
    } else {
      amountResult = parseAmountInput(input.amount);
    }
    if (!amountResult.ok) errors.push(amountResult.error);
    else value.amountFen = amountResult.fen;
    if (value.note.length > 30) errors.push('备注不超过 30 个字');
    if (errors.length) return { ok: false, errors: errors };
    return { ok: true, value: value };
  }

  function normalizeSeedExpense(raw) {
    if (!raw || typeof raw !== 'object') return null;
    var amount = raw.amount_fen;
    if (!Number.isInteger(amount) || amount <= 0) return null;
    if (!isValidDateString(raw.date)) return null;
    if (MEMBERS.indexOf(raw.member) === -1 || CATEGORIES.indexOf(raw.category) === -1) return null;
    if (typeof raw.id !== 'string' || !/^E\d{3,}$/.test(raw.id)) return null;
    return {
      id: raw.id,
      date: raw.date,
      member: raw.member,
      category: raw.category,
      amountFen: amount,
      note: typeof raw.note === 'string' ? raw.note : ''
    };
  }

  function nextId(expenses) {
    var max = 0;
    for (var i = 0; i < expenses.length; i++) {
      var n = parseInt(expenses[i].id.slice(1), 10);
      if (n > max) max = n;
    }
    var s = String(max + 1);
    while (s.length < 3) s = '0' + s;
    return 'E' + s;
  }

  function monthKey(date) { return date.slice(0, 7); }

  function createCore(opts) {
    var storage = opts.storage;
    if (!storage || typeof storage.getItem !== 'function' || typeof storage.setItem !== 'function') {
      throw new Error('createCore 需要 storage 接口');
    }
    var seedExpenses = opts.seedExpenses || SEED_EXPENSES;
    var expenses = null;

    function persist() {
      var raw = expenses.map(function (e) {
        return { id: e.id, date: e.date, member: e.member, category: e.category, amount_fen: e.amountFen, note: e.note };
      });
      storage.setItem(STORAGE_KEY, JSON.stringify({ version: 1, expenses: raw }));
    }

    function seed() {
      var out = [];
      for (var i = 0; i < seedExpenses.length; i++) {
        var e = normalizeSeedExpense(seedExpenses[i]);
        if (e) out.push(e);
      }
      expenses = out;
      persist();
    }

    function load() {
      if (expenses) return;
      var text = storage.getItem(STORAGE_KEY);
      if (text === null || text === undefined) { seed(); return; }
      var parsed = null;
      try { parsed = JSON.parse(text); } catch (err) { parsed = null; }
      if (!parsed || parsed.version !== 1 || Object.prototype.toString.call(parsed.expenses) !== '[object Array]') {
        storage.setItem(CORRUPT_KEY, text);
        seed();
        return;
      }
      var out = [], seen = {};
      for (var i = 0; i < parsed.expenses.length; i++) {
        var e = normalizeSeedExpense(parsed.expenses[i]);
        if (e && !seen[e.id]) { seen[e.id] = true; out.push(e); }
      }
      expenses = out;
    }

    function list() {
      load();
      return expenses.slice().sort(function (a, b) {
        if (a.date !== b.date) return a.date < b.date ? 1 : -1;
        return a.id < b.id ? 1 : -1;
      });
    }

    function add(input) {
      load();
      var v = validateExpenseInput(input, { members: MEMBERS, categories: CATEGORIES });
      if (!v.ok) return v;
      var expense = {
        id: nextId(expenses),
        date: v.value.date,
        member: v.value.member,
        category: v.value.category,
        amountFen: v.value.amountFen,
        note: v.value.note
      };
      expenses.push(expense);
      persist();
      return { ok: true, expense: expense };
    }

    function update(id, input) {
      load();
      var idx = -1;
      for (var i = 0; i < expenses.length; i++) if (expenses[i].id === id) { idx = i; break; }
      if (idx === -1) return { ok: false, errors: ['未找到该账单'] };
      var v = validateExpenseInput(input, { members: MEMBERS, categories: CATEGORIES });
      if (!v.ok) return v;
      expenses[idx] = { id: id, date: v.value.date, member: v.value.member, category: v.value.category, amountFen: v.value.amountFen, note: v.value.note };
      persist();
      return { ok: true, expense: expenses[idx] };
    }

    function remove(id) {
      load();
      var idx = -1;
      for (var i = 0; i < expenses.length; i++) if (expenses[i].id === id) { idx = i; break; }
      if (idx === -1) return { ok: false, errors: ['未找到该账单'] };
      expenses.splice(idx, 1);
      persist();
      return { ok: true };
    }

    function find(id) {
      load();
      for (var i = 0; i < expenses.length; i++) if (expenses[i].id === id) return expenses[i];
      return null;
    }

    function monthsWithExpenses() {
      load();
      var seen = {};
      for (var i = 0; i < expenses.length; i++) seen[monthKey(expenses[i].date)] = true;
      var months = Object.keys(seen);
      if (!seen[monthKey(BUSINESS_DATE)]) months.push(monthKey(BUSINESS_DATE));
      return months.sort().reverse();
    }

    function monthSummary(month) {
      load();
      var total = 0, count = 0;
      var byCat = {}, byMem = {};
      for (var i = 0; i < expenses.length; i++) {
        var e = expenses[i];
        if (monthKey(e.date) !== month) continue;
        count++;
        total += e.amountFen;
        byCat[e.category] = (byCat[e.category] || 0) + e.amountFen;
        byMem[e.member] = (byMem[e.member] || 0) + e.amountFen;
      }
      function toSorted(map) {
        var arr = [];
        for (var k in map) if (Object.prototype.hasOwnProperty.call(map, k)) {
          arr.push({ name: k, fen: map[k], percent: total > 0 ? Math.round(map[k] * 1000 / total) / 10 : 0 });
        }
        return arr.sort(function (a, b) { return b.fen - a.fen; });
      }
      return { month: month, totalFen: total, count: count, byCategory: toSorted(byCat), byMember: toSorted(byMem) };
    }

    function filter(filters) {
      load();
      filters = filters || {};
      var kw = typeof filters.keyword === 'string' ? filters.keyword.trim().toLowerCase() : '';
      var out = [];
      for (var i = 0; i < expenses.length; i++) {
        var e = expenses[i];
        if (filters.month && monthKey(e.date) !== filters.month) continue;
        if (filters.member && e.member !== filters.member) continue;
        if (filters.category && e.category !== filters.category) continue;
        if (kw) {
          var hay = (e.note + ' ' + e.member + ' ' + e.category).toLowerCase();
          if (hay.indexOf(kw) === -1) continue;
        }
        out.push(e);
      }
      out.sort(function (a, b) {
        if (a.date !== b.date) return a.date < b.date ? 1 : -1;
        return a.id < b.id ? 1 : -1;
      });
      var total = 0;
      for (var j = 0; j < out.length; j++) total += out[j].amountFen;
      return { count: out.length, totalFen: total, items: out };
    }

    return {
      list: list,
      add: add,
      update: update,
      remove: remove,
      find: find,
      monthsWithExpenses: monthsWithExpenses,
      monthSummary: monthSummary,
      filter: filter,
      seed: seed,
      _expenses: function () { load(); return expenses; }
    };
  }

  global.FamilyLedgerCore = {
    STORAGE_KEY: STORAGE_KEY,
    CORRUPT_KEY: CORRUPT_KEY,
    BUSINESS_DATE: BUSINESS_DATE,
    MEMBERS: MEMBERS,
    CATEGORIES: CATEGORIES,
    SEED_EXPENSES: SEED_EXPENSES,
    parseAmountInput: parseAmountInput,
    formatFen: formatFen,
    isValidDateString: isValidDateString,
    validateExpenseInput: validateExpenseInput,
    normalizeSeedExpense: normalizeSeedExpense,
    createCore: createCore
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
