var Core = (function () {
  'use strict';

  var MAX_FEN = 100000000; // 100 万元

  function parseAmountToFen(input) {
    var s = String(input == null ? '' : input).replace(/[,\uff0c\s]/g, '');
    if (s === '') return { ok: false, error: '\u8bf7\u8f93\u5165\u91d1\u989d' };
    if (!/^\d+(\.\d+)?$/.test(s)) {
      return { ok: false, error: '\u91d1\u989d\u683c\u5f0f\u4e0d\u6b63\u786e\uff0c\u8bf7\u8f93\u5165\u5927\u4e8e 0 \u7684\u6570\u5b57' };
    }
    var parts = s.split('.');
    if (parts[1] && parts[1].length > 2) {
      return { ok: false, error: '\u91d1\u989d\u6700\u591a\u4fdd\u7559\u4e24\u4f4d\u5c0f\u6570' };
    }
    var yuan = parseInt(parts[0], 10);
    var fen = yuan * 100 + (parts[1] ? Math.round(parseFloat('0.' + parts[1]) * 100) : 0);
    if (fen === 0) return { ok: false, error: '\u91d1\u989d\u9700\u5927\u4e8e 0' };
    if (fen > MAX_FEN) return { ok: false, error: '\u91d1\u989d\u8fc7\u5927\uff0c\u8bf7\u68c0\u67e5\u8f93\u5165' };
    return { ok: true, fen: fen };
  }

  function formatFen(fen) {
    var neg = fen < 0;
    fen = Math.abs(fen);
    var yuan = Math.floor(fen / 100);
    var cents = fen % 100;
    var s = String(yuan).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    return (neg ? '-' : '') + s + '.' + (cents < 10 ? '0' + cents : String(cents));
  }

  function fenToInputValue(fen) {
    var s = (fen / 100).toFixed(2);
    return s.replace(/(\.\d*?)0+$/, '$1').replace(/\.$/, '');
  }

  function monthKeyOf(dateStr) {
    return String(dateStr).slice(0, 7);
  }

  function monthLabel(monthKey) {
    var p = monthKey.split('-');
    return p[0] + '\u5e74' + parseInt(p[1], 10) + '\u6708';
  }

  function addMonths(monthKey, delta) {
    var p = monthKey.split('-');
    var y = parseInt(p[0], 10);
    var m = parseInt(p[1], 10) - 1 + delta;
    y += Math.floor(m / 12);
    m = ((m % 12) + 12) % 12;
    return y + '-' + (m + 1 < 10 ? '0' + (m + 1) : String(m + 1));
  }

  var WEEK_CHARS = '\u65e5\u4e00\u4e8c\u4e09\u56db\u4e94\u516d';

  function isValidDate(dateStr) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(dateStr))) return false;
    var p = String(dateStr).split('-');
    var y = +p[0], m = +p[1], d = +p[2];
    if (m < 1 || m > 12 || d < 1) return false;
    var dim = new Date(y, m, 0).getDate();
    return d <= dim;
  }

  function formatDateCn(dateStr, withYear) {
    var p = dateStr.split('-');
    var prefix = withYear ? p[0] + '\u5e74' : '';
    return prefix + parseInt(p[1], 10) + '\u6708' + parseInt(p[2], 10) + '\u65e5';
  }

  function weekdayCn(dateStr) {
    var d = new Date(dateStr + 'T00:00:00');
    return '\u5468' + WEEK_CHARS.charAt(d.getDay());
  }

  function computeMonthStats(expenses, monthKey) {
    var totalFen = 0, count = 0, byCategory = {}, byMember = {};
    for (var i = 0; i < expenses.length; i++) {
      var e = expenses[i];
      if (monthKeyOf(e.date) !== monthKey) continue;
      totalFen += e.amountFen;
      count++;
      byCategory[e.category] = (byCategory[e.category] || 0) + e.amountFen;
      byMember[e.member] = (byMember[e.member] || 0) + e.amountFen;
    }
    return { totalFen: totalFen, count: count, byCategory: byCategory, byMember: byMember };
  }

  function sortedEntries(obj) {
    var arr = [];
    for (var k in obj) {
      if (Object.prototype.hasOwnProperty.call(obj, k)) arr.push({ name: k, fen: obj[k] });
    }
    arr.sort(function (a, b) { return b.fen - a.fen || (a.name < b.name ? -1 : 1); });
    return arr;
  }

  function percentOf(fen, totalFen) {
    if (!totalFen) return 0;
    return Math.round((fen / totalFen) * 1000) / 10;
  }

  function filterByQuery(expenses, query) {
    var q = String(query || '').trim().toLowerCase();
    if (!q) return expenses.slice();
    return expenses.filter(function (e) {
      return (e.note || '').toLowerCase().indexOf(q) !== -1 ||
        e.member.toLowerCase().indexOf(q) !== -1 ||
        e.category.toLowerCase().indexOf(q) !== -1 ||
        e.date.indexOf(q) !== -1 ||
        formatFen(e.amountFen).replace(/,/g, '').indexOf(q) !== -1 ||
        fenToInputValue(e.amountFen).indexOf(q) !== -1;
    });
  }

  function groupByDateDesc(expenses) {
    var sorted = expenses.slice().sort(function (a, b) {
      if (a.date !== b.date) return a.date < b.date ? 1 : -1;
      return a.id < b.id ? 1 : a.id > b.id ? -1 : 0;
    });
    var groups = [];
    var index = {};
    sorted.forEach(function (e) {
      if (!(e.date in index)) {
        index[e.date] = groups.length;
        groups.push({ date: e.date, items: [], totalFen: 0 });
      }
      var g = groups[index[e.date]];
      g.items.push(e);
      g.totalFen += e.amountFen;
    });
    return groups;
  }

  function normalizeExpense(raw) {
    return {
      id: String(raw.id),
      date: String(raw.date),
      member: String(raw.member),
      category: String(raw.category),
      amountFen: Math.round(Number(raw.amount_fen != null ? raw.amount_fen : raw.amountFen)),
      note: raw.note == null ? '' : String(raw.note)
    };
  }

  function newId(expenses) {
    var taken = {};
    expenses.forEach(function (e) { taken[e.id] = true; });
    var id;
    do {
      id = 'E' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    } while (taken[id]);
    return id;
  }

  return {
    parseAmountToFen: parseAmountToFen,
    formatFen: formatFen,
    fenToInputValue: fenToInputValue,
    monthKeyOf: monthKeyOf,
    monthLabel: monthLabel,
    addMonths: addMonths,
    isValidDate: isValidDate,
    formatDateCn: formatDateCn,
    weekdayCn: weekdayCn,
    computeMonthStats: computeMonthStats,
    sortedEntries: sortedEntries,
    percentOf: percentOf,
    filterByQuery: filterByQuery,
    groupByDateDesc: groupByDateDesc,
    normalizeExpense: normalizeExpense,
    newId: newId
  };
})();

if (typeof module !== 'undefined' && module.exports) module.exports = Core;
