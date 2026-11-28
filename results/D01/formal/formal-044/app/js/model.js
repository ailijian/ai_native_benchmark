// 家庭记账本核心数据逻辑：金额一律以“分”(整数)存储与计算；存储适配器可注入。
var FLModel = (function () {
  'use strict';

  var STORAGE_KEY = 'familyLedger.v1';

  function pad2(n) { return (n < 10 ? '0' : '') + n; }

  function monthOf(dateStr) { return dateStr.slice(0, 7); }

  function isValidCalendarDate(s) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
    var y = +s.slice(0, 4), m = +s.slice(5, 7), d = +s.slice(8, 10);
    if (m < 1 || m > 12 || d < 1) return false;
    var days = [31, (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0 ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
    return d <= days[m - 1];
  }

  function daysInMonth(monthKey) {
    var y = +monthKey.slice(0, 4), m = +monthKey.slice(5, 7);
    var days = [31, (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0 ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
    return days[m - 1];
  }

  // 金额输入（元字符串）→ 分整数；非法返回 null
  function parseAmountToFen(input) {
    var s = String(input == null ? '' : input).trim();
    var m = /^(\d{1,7})(?:\.(\d{1,2}))?$/.exec(s);
    if (!m) return null;
    var fen = parseInt(m[1], 10) * 100 + (m[2] ? parseInt((m[2] + '00').slice(0, 2), 10) : 0);
    if (fen <= 0) return null;
    return fen;
  }

  function formatFen(fen) {
    var neg = fen < 0; if (neg) fen = -fen;
    var yuan = Math.floor(fen / 100), rest = fen % 100;
    var ys = String(yuan), out = '';
    while (ys.length > 3) { out = ',' + ys.slice(-3) + out; ys = ys.slice(0, -3); }
    return (neg ? '-' : '') + '¥' + ys + out + '.' + pad2(rest);
  }

  function create(options) {
    var storage = options.storage; // {getItem,setItem} 或 null（内存模式）
    var seed = options.seed;
    var state = { expenses: [], meta: { lastMember: null, lastCategory: null } };

    function persist() {
      if (!storage) return;
      try { storage.setItem(STORAGE_KEY, JSON.stringify(state)); } catch (e) { /* 存储不可用时保持内存态 */ }
    }

    function load() {
      if (storage) {
        var raw = null;
        try { raw = storage.getItem(STORAGE_KEY); } catch (e) { raw = null; }
        if (raw) {
          try {
            var data = JSON.parse(raw);
            if (data && Array.isArray(data.expenses)) {
              state.expenses = data.expenses.filter(function (x) {
                return x && typeof x.id === 'string' && isValidCalendarDate(x.date) &&
                  typeof x.amountFen === 'number' && x.amountFen > 0;
              });
              if (data.meta) state.meta = data.meta;
              return;
            }
          } catch (e) { /* 损坏则重新播种 */ }
        }
      }
      state.expenses = seed.expenses.map(function (e) {
        return { id: e.id, date: e.date, member: e.member, category: e.category, amountFen: e.amountFen, note: e.note };
      });
      persist();
    }

    function nextId() {
      var max = 0;
      state.expenses.forEach(function (e) {
        var m = /^E(\d+)$/.exec(e.id);
        if (m) max = Math.max(max, parseInt(m[1], 10));
      });
      var n = String(max + 1);
      while (n.length < 3) n = '0' + n;
      return 'E' + n;
    }

    function validate(input) {
      var errors = {};
      var fen = parseAmountToFen(input.amount);
      if (fen === null) errors.amount = '请输入正确的金额（大于 0，最多两位小数）';
      if (seed.members.indexOf(input.member) === -1) errors.member = '请选择成员';
      if (seed.categories.indexOf(input.category) === -1) errors.category = '请选择类别';
      if (!isValidCalendarDate(input.date)) errors.date = '请选择正确的日期';
      else if (input.date > seed.businessDate) errors.date = '日期不能晚于今天（' + seed.businessDate + '）';
      var note = String(input.note == null ? '' : input.note).trim();
      if (note.length > 30) errors.note = '备注最多 30 个字';
      return { errors: errors, fen: fen, note: note };
    }

    function add(input) {
      var v = validate(input);
      if (Object.keys(v.errors).length) return { ok: false, errors: v.errors };
      var item = { id: nextId(), date: input.date, member: input.member, category: input.category, amountFen: v.fen, note: v.note };
      state.expenses.push(item);
      state.meta.lastMember = item.member;
      state.meta.lastCategory = item.category;
      persist();
      return { ok: true, item: item };
    }

    function update(id, input) {
      var idx = -1;
      for (var i = 0; i < state.expenses.length; i++) if (state.expenses[i].id === id) { idx = i; break; }
      if (idx === -1) return { ok: false, errors: { id: '账单不存在' } };
      var v = validate(input);
      if (Object.keys(v.errors).length) return { ok: false, errors: v.errors };
      state.expenses[idx] = { id: id, date: input.date, member: input.member, category: input.category, amountFen: v.fen, note: v.note };
      persist();
      return { ok: true, item: state.expenses[idx] };
    }

    function remove(id) {
      var before = state.expenses.length;
      state.expenses = state.expenses.filter(function (e) { return e.id !== id; });
      if (state.expenses.length === before) return false;
      persist();
      return true;
    }

    function get(id) {
      for (var i = 0; i < state.expenses.length; i++) if (state.expenses[i].id === id) return state.expenses[i];
      return null;
    }

    function sorted(list) {
      return list.slice().sort(function (a, b) {
        if (a.date !== b.date) return a.date < b.date ? 1 : -1;
        return a.id < b.id ? 1 : -1;
      });
    }

    function all() { return sorted(state.expenses); }

    function monthKeys() {
      var seen = {};
      state.expenses.forEach(function (e) { seen[monthOf(e.date)] = true; });
      return Object.keys(seen).sort().reverse();
    }

    function search(filter) {
      filter = filter || {};
      var kw = filter.keyword ? String(filter.keyword).trim().toLowerCase() : '';
      return sorted(state.expenses.filter(function (e) {
        if (filter.month && monthOf(e.date) !== filter.month) return false;
        if (filter.member && e.member !== filter.member) return false;
        if (filter.category && e.category !== filter.category) return false;
        if (kw) {
          var hay = (e.note + ' ' + e.member + ' ' + e.category + ' ' + formatFen(e.amountFen)).toLowerCase();
          if (hay.indexOf(kw) === -1) return false;
        }
        return true;
      }));
    }

    function monthStats(month) {
      var list = search({ month: month });
      var total = 0;
      var byCat = {}, byMem = {};
      list.forEach(function (e) {
        total += e.amountFen;
        byCat[e.category] = (byCat[e.category] || 0) + e.amountFen;
        byMem[e.member] = (byMem[e.member] || 0) + e.amountFen;
      });
      function toRows(map) {
        return Object.keys(map).map(function (k) {
          return { name: k, fen: map[k], pct: total ? Math.round(map[k] * 1000 / total) / 10 : 0 };
        }).sort(function (a, b) { return b.fen - a.fen; });
      }
      var dayCount = (month === monthOf(seed.businessDate)) ? +seed.businessDate.slice(8, 10) : daysInMonth(month);
      if (dayCount < 1) dayCount = 1;
      return {
        month: month, total: total, count: list.length,
        dailyAvg: Math.round(total / dayCount),
        byCategory: toRows(byCat), byMember: toRows(byMem)
      };
    }

    load();

    return {
      members: seed.members, categories: seed.categories, businessDate: seed.businessDate,
      today: function () { return seed.businessDate; },
      all: all, get: get, add: add, update: update, remove: remove,
      monthKeys: monthKeys, search: search, monthStats: monthStats, meta: function () { return state.meta; }
    };
  }

  return {
    STORAGE_KEY: STORAGE_KEY,
    create: create,
    parseAmountToFen: parseAmountToFen,
    formatFen: formatFen,
    isValidCalendarDate: isValidCalendarDate,
    monthOf: monthOf
  };
})();
