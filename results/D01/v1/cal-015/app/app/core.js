(function (root, factory) {
  if (typeof module !== 'undefined' && module.exports) { module.exports = factory(); }
  else { root.LedgerCore = factory(); }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var AMOUNT_RE = /^\d{1,9}(\.\d{1,2})?$/;
  var DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

  function parseAmountToFen(str) {
    if (typeof str !== 'string') { return { ok: false, error: '\u8bf7\u8f93\u5165\u91d1\u989d' }; }
    var s = str.trim().replace(/[,\uff0c\uffe5\u00a5\s]/g, '');
    if (!s) { return { ok: false, error: '\u8bf7\u8f93\u5165\u91d1\u989d' }; }
    if (!AMOUNT_RE.test(s)) {
      return { ok: false, error: '\u91d1\u989d\u683c\u5f0f\u4e0d\u6b63\u786e\uff1a\u8bf7\u8f93\u5165\u6b63\u6570\uff0c\u6700\u591a\u4e24\u4f4d\u5c0f\u6570' };
    }
    var parts = s.split('.');
    var yuan = parseInt(parts[0], 10);
    var jiaoFen = parts[1] ? parseInt((parts[1] + '00').slice(0, 2), 10) : 0;
    var fen = yuan * 100 + jiaoFen;
    if (fen <= 0) { return { ok: false, error: '\u91d1\u989d\u5fc5\u987b\u5927\u4e8e 0' }; }
    return { ok: true, fen: fen };
  }

  function withCommas(n) { return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ','); }

  function formatFen(fen) {
    var sign = fen < 0 ? '-' : '';
    var abs = Math.abs(fen);
    return sign + '\u00a5' + withCommas(Math.floor(abs / 100)) + '.' + String(abs % 100).padStart(2, '0');
  }

  function formatFenShort(fen) {
    if (Math.abs(fen) % 100 === 0) {
      return (fen < 0 ? '-' : '') + '\u00a5' + withCommas(Math.floor(Math.abs(fen) / 100));
    }
    return formatFen(fen);
  }

  function monthOf(dateStr) { return dateStr.slice(0, 7); }

  function sumFen(list) {
    var t = 0;
    for (var i = 0; i < list.length; i++) { t += list[i].amount_fen; }
    return t;
  }

  function filterExpenses(expenses, opts) {
    var o = opts || {};
    var kw = (o.keyword || '').trim().toLowerCase();
    return expenses.filter(function (e) {
      if (o.month && monthOf(e.date) !== o.month) { return false; }
      if (o.member && e.member !== o.member) { return false; }
      if (o.category && e.category !== o.category) { return false; }
      if (kw) {
        var hay = (e.note + ' ' + e.member + ' ' + e.category).toLowerCase();
        if (hay.indexOf(kw) === -1) { return false; }
      }
      return true;
    });
  }

  function aggregateBy(list, key) {
    var map = {};
    list.forEach(function (e) {
      var k = e[key];
      if (!map[k]) { map[k] = { name: k, total: 0, count: 0 }; }
      map[k].total += e.amount_fen;
      map[k].count += 1;
    });
    return Object.keys(map).map(function (k) { return map[k]; })
      .sort(function (a, b) { return b.total - a.total; });
  }

  function availableMonths(expenses) {
    var set = {};
    expenses.forEach(function (e) { set[monthOf(e.date)] = true; });
    return Object.keys(set).sort().reverse();
  }

  function groupByDate(list) {
    var sorted = list.slice().sort(function (a, b) {
      if (a.date !== b.date) { return a.date < b.date ? 1 : -1; }
      return a.id < b.id ? 1 : -1;
    });
    var groups = [];
    var index = {};
    sorted.forEach(function (e) {
      if (!(e.date in index)) {
        index[e.date] = { date: e.date, items: [], subtotal: 0 };
        groups.push(index[e.date]);
      }
      index[e.date].items.push(e);
      index[e.date].subtotal += e.amount_fen;
    });
    return groups;
  }

  function validateExpense(draft, ctx) {
    var errors = {};
    var amt = parseAmountToFen(draft.amount);
    if (!amt.ok) { errors.amount = amt.error; }
    if (!draft.date || !DATE_RE.test(draft.date)) { errors.date = '\u8bf7\u9009\u62e9\u65e5\u671f'; }
    else if (draft.date > ctx.businessDate) { errors.date = '\u65e5\u671f\u4e0d\u80fd\u665a\u4e8e\u4eca\u5929\uff08' + ctx.businessDate + '\uff09'; }
    if (!draft.member || ctx.members.indexOf(draft.member) === -1) { errors.member = '\u8bf7\u9009\u62e9\u5bb6\u5ead\u6210\u5458'; }
    if (!draft.category || ctx.categories.indexOf(draft.category) === -1) { errors.category = '\u8bf7\u9009\u62e9\u7c7b\u522b'; }
    if (draft.note && draft.note.length > 50) { errors.note = '\u5907\u6ce8\u6700\u591a 50 \u4e2a\u5b57'; }
    return { valid: Object.keys(errors).length === 0, errors: errors, fen: amt.ok ? amt.fen : null };
  }

  function nextId(expenses) {
    var max = 0;
    expenses.forEach(function (e) {
      var m = /^E(\d+)$/.exec(e.id);
      if (m) { max = Math.max(max, parseInt(m[1], 10)); }
    });
    return 'E' + String(max + 1).padStart(3, '0');
  }

  function formatDateCN(dateStr) {
    var p = dateStr.split('-');
    var d = new Date(dateStr + 'T00:00:00');
    var week = ['\u5468\u65e5', '\u5468\u4e00', '\u5468\u4e8c', '\u5468\u4e09', '\u5468\u56db', '\u5468\u4e94', '\u5468\u516d'][d.getDay()];
    return parseInt(p[1], 10) + '\u6708' + parseInt(p[2], 10) + '\u65e5 ' + week;
  }

  function formatMonthCN(monthStr) {
    var p = monthStr.split('-');
    return p[0] + '\u5e74' + parseInt(p[1], 10) + '\u6708';
  }

  return {
    parseAmountToFen: parseAmountToFen,
    formatFen: formatFen,
    formatFenShort: formatFenShort,
    monthOf: monthOf,
    sumFen: sumFen,
    filterExpenses: filterExpenses,
    aggregateBy: aggregateBy,
    availableMonths: availableMonths,
    groupByDate: groupByDate,
    validateExpense: validateExpense,
    nextId: nextId,
    formatDateCN: formatDateCN,
    formatMonthCN: formatMonthCN
  };
});
