'use strict';

var LedgerCore = (function () {

  function p2(n) { return String(n).padStart(2, '0'); }

  function parseAmountToFen(input) {
    if (typeof input !== 'string') return { ok: false, error: '请输入金额' };
    var s = input.trim().replace(/[,，¥￥\s]/g, '');
    if (!s) return { ok: false, error: '请输入金额' };
    if (!/^\d+(\.\d{1,2})?$/.test(s)) {
      if (/^\d+\.\d{3,}$/.test(s)) return { ok: false, error: '金额最多支持两位小数' };
      return { ok: false, error: '金额只能是数字,例如 12.50' };
    }
    var parts = s.split('.');
    if (parts[0].length > 7) return { ok: false, error: '金额过大' };
    var fen = parseInt(parts[0], 10) * 100 + (parts[1] ? parseInt((parts[1] + '00').slice(0, 2), 10) : 0);
    if (fen === 0) return { ok: false, error: '金额需要大于 0' };
    return { ok: true, fen: fen };
  }

  function formatFen(fen) {
    var sign = fen < 0 ? '-' : '';
    var abs = Math.abs(fen);
    var yuan = Math.floor(abs / 100);
    var cents = p2(abs % 100);
    var y = String(yuan).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    return sign + '¥' + y + '.' + cents;
  }

  function fenToInput(fen) {
    var abs = Math.abs(fen);
    return Math.floor(abs / 100) + '.' + p2(abs % 100);
  }

  function todayStr(d) {
    d = d || new Date();
    return d.getFullYear() + '-' + p2(d.getMonth() + 1) + '-' + p2(d.getDate());
  }

  function monthKey(dateStr) { return dateStr.slice(0, 7); }

  function monthLabel(month) {
    var p = month.split('-');
    return p[0] + '年' + parseInt(p[1], 10) + '月';
  }

  function isValidDateStr(s) {
    if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
    var p = s.split('-').map(Number);
    var d = new Date(p[0], p[1] - 1, p[2]);
    return d.getFullYear() === p[0] && d.getMonth() === p[1] - 1 && d.getDate() === p[2];
  }

  function validateExpense(e, ctx) {
    var errors = {};
    if (!isValidDateStr(e.date)) errors.date = '请选择有效日期';
    if (ctx.members.indexOf(e.member) === -1) errors.member = '请选择家庭成员';
    if (ctx.categories.indexOf(e.category) === -1) errors.category = '请选择类别';
    if (!Number.isInteger(e.amountFen) || e.amountFen <= 0) errors.amount = '请输入有效金额';
    return errors;
  }

  function listMonths(expenses) {
    var set = {};
    expenses.forEach(function (e) { set[monthKey(e.date)] = true; });
    return Object.keys(set).sort().reverse();
  }

  function filterExpenses(expenses, f) {
    f = f || {};
    var text = (f.text || '').trim().toLowerCase();
    return expenses.filter(function (e) {
      if (f.month && monthKey(e.date) !== f.month) return false;
      if (f.member && e.member !== f.member) return false;
      if (f.category && e.category !== f.category) return false;
      if (text) {
        var hay = ((e.note || '') + ' ' + e.category + ' ' + e.member + ' ' + e.date).toLowerCase();
        if (hay.indexOf(text) === -1) return false;
      }
      return true;
    });
  }

  function groupByMonth(expenses) {
    var sorted = expenses.slice().sort(function (a, b) {
      if (a.date !== b.date) return a.date < b.date ? 1 : -1;
      return 0;
    });
    var groups = [];
    var idx = {};
    sorted.forEach(function (e) {
      var m = monthKey(e.date);
      if (!(m in idx)) { idx[m] = groups.length; groups.push({ month: m, totalFen: 0, items: [] }); }
      var g = groups[idx[m]];
      g.items.push(e);
      g.totalFen += e.amountFen;
    });
    return groups;
  }

  function daysInMonth(month) {
    var p = month.split('-').map(Number);
    return new Date(p[0], p[1], 0).getDate();
  }

  function computeMonthStats(expenses, month, refDateStr) {
    var inMonth = expenses.filter(function (e) { return monthKey(e.date) === month; });
    var totalFen = 0;
    var cat = {}, mem = {};
    inMonth.forEach(function (e) {
      totalFen += e.amountFen;
      cat[e.category] = (cat[e.category] || 0) + e.amountFen;
      mem[e.member] = (mem[e.member] || 0) + e.amountFen;
    });
    function breakdown(obj) {
      return Object.keys(obj).map(function (k) {
        return { name: k, totalFen: obj[k], pct: totalFen ? Math.round(obj[k] / totalFen * 1000) / 10 : 0 };
      }).sort(function (a, b) { return b.totalFen - a.totalFen; });
    }
    var elapsed;
    if (refDateStr && monthKey(refDateStr) === month) {
      elapsed = parseInt(refDateStr.slice(8, 10), 10);
    } else {
      elapsed = daysInMonth(month);
    }
    var dailyAvgFen = elapsed > 0 ? Math.round(totalFen / elapsed) : 0;
    return { totalFen: totalFen, count: inMonth.length, byCategory: breakdown(cat), byMember: breakdown(mem), dailyAvgFen: dailyAvgFen };
  }

  function prevMonth(month) {
    var p = month.split('-').map(Number);
    var d = new Date(p[0], p[1] - 2, 1);
    return d.getFullYear() + '-' + p2(d.getMonth() + 1);
  }

  function normalizeFixture(fx) {
    if (!fx || !Array.isArray(fx.members) || !Array.isArray(fx.categories) || !Array.isArray(fx.expenses)) {
      throw new Error('fixture 结构不正确');
    }
    var expenses = fx.expenses.map(function (e) {
      if (typeof e.id !== 'string' || !isValidDateStr(e.date) || fx.members.indexOf(e.member) === -1 ||
          fx.categories.indexOf(e.category) === -1 || !Number.isInteger(e.amount_fen) || e.amount_fen <= 0) {
        throw new Error('fixture 支出数据不合法: ' + e.id);
      }
      return { id: e.id, date: e.date, member: e.member, category: e.category, amountFen: e.amount_fen, note: typeof e.note === 'string' ? e.note : '' };
    });
    return { members: fx.members.slice(), categories: fx.categories.slice(), expenses: expenses };
  }

  return {
    parseAmountToFen: parseAmountToFen,
    formatFen: formatFen,
    fenToInput: fenToInput,
    todayStr: todayStr,
    monthKey: monthKey,
    monthLabel: monthLabel,
    isValidDateStr: isValidDateStr,
    validateExpense: validateExpense,
    listMonths: listMonths,
    filterExpenses: filterExpenses,
    groupByMonth: groupByMonth,
    computeMonthStats: computeMonthStats,
    daysInMonth: daysInMonth,
    prevMonth: prevMonth,
    normalizeFixture: normalizeFixture
  };
})();

if (typeof module !== 'undefined') module.exports = LedgerCore;
