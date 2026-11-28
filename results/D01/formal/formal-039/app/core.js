// 纯逻辑层：金额、校验、筛选与统计。不涉及 DOM，可在 Node 中测试。
(function (root) {
  var MAX_FEN = 99999999; // 999,999.99 元

  function isInt(v) { return typeof v === 'number' && Number.isFinite(v) && Math.floor(v) === v; }

  function parseAmountToFen(text) {
    var s = String(text == null ? '' : text).trim().replace(/[,，\s￥¥]/g, '');
    if (!s) return { ok: false, error: '请输入金额' };
    if (!/^\d+(\.\d{1,2})?$/.test(s)) {
      return { ok: false, error: /^-/.test(s) ? '金额不能为负数' : '金额格式不对，例如 32.5 或 32.50' };
    }
    var parts = s.split('.');
    var fen = Number(parts[0]) * 100 + (parts[1] ? Number((parts[1] + '00').slice(0, 2)) : 0);
    if (fen <= 0) return { ok: false, error: '金额需要大于 0' };
    if (fen > MAX_FEN) return { ok: false, error: '金额过大，请检查是否多输了数字' };
    return { ok: true, fen: fen };
  }

  function formatFen(fen) {
    var neg = fen < 0;
    var n = Math.abs(Math.round(fen));
    var yuan = Math.floor(n / 100);
    var cent = String(n % 100).padStart(2, '0');
    return (neg ? '-' : '') + yuan.toLocaleString('zh-CN') + '.' + cent;
  }

  function formatMoney(fen) { return '¥' + formatFen(fen); }

  function isValidDateStr(s) {
    if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
    var p = s.split('-').map(Number);
    var d = new Date(Date.UTC(p[0], p[1] - 1, p[2]));
    return d.getUTCFullYear() === p[0] && d.getUTCMonth() === p[1] - 1 && d.getUTCDate() === p[2];
  }

  function monthKey(dateStr) { return String(dateStr).slice(0, 7); }

  function monthLabel(key) {
    var p = key.split('-');
    return p[0] + '年' + Number(p[1]) + '月';
  }

  function shiftMonth(key, delta) {
    var p = key.split('-').map(Number);
    var idx = p[0] * 12 + (p[1] - 1) + delta;
    var y = Math.floor(idx / 12);
    var m = (idx % 12) + 1;
    return y + '-' + String(m).padStart(2, '0');
  }

  function listMonths(expenses, currentKey) {
    var set = {};
    expenses.forEach(function (e) { set[monthKey(e.date)] = true; });
    set[currentKey] = true;
    return Object.keys(set).sort().reverse();
  }

  function validate(entry, ctx) {
    var errors = {};
    var amount = parseAmountToFen(entry.amountText != null ? entry.amountText : entry.amount_fen);
    if (!amount.ok) errors.amount = amount.error;
    if (!isValidDateStr(entry.date)) errors.date = '请选择有效的日期';
    if (!entry.member || ctx.members.indexOf(entry.member) === -1) errors.member = '请选择一位家庭成员';
    if (!entry.category || ctx.categories.indexOf(entry.category) === -1) errors.category = '请选择一个类别';
    if (entry.note != null && String(entry.note).length > 40) errors.note = '备注最多 40 个字';
    return { ok: Object.keys(errors).length === 0, errors: errors, fen: amount.ok ? amount.fen : null };
  }

  function matchesQuery(e, q) {
    if (!q) return true;
    var s = q.trim().toLowerCase();
    if (!s) return true;
    return [e.note, e.category, e.member, e.date, formatFen(e.amount_fen)]
      .some(function (v) { return String(v || '').toLowerCase().indexOf(s) !== -1; });
  }

  function filterExpenses(expenses, f) {
    f = f || {};
    return expenses.filter(function (e) {
      if (f.month && monthKey(e.date) !== f.month) return false;
      if (f.member && e.member !== f.member) return false;
      if (f.category && e.category !== f.category) return false;
      if (!matchesQuery(e, f.query)) return false;
      return true;
    }).sort(function (a, b) {
      if (a.date !== b.date) return a.date < b.date ? 1 : -1;
      if (a.id !== b.id) return a.id < b.id ? -1 : 1;
      return 0;
    });
  }

  function groupByDate(list) {
    var out = [];
    var index = {};
    list.forEach(function (e) {
      if (!index[e.date]) {
        index[e.date] = { date: e.date, items: [], total: 0 };
        out.push(index[e.date]);
      }
      index[e.date].items.push(e);
      index[e.date].total += e.amount_fen;
    });
    return out;
  }

  function breakdown(list, key, order) {
    var map = {};
    list.forEach(function (e) { map[e[key]] = (map[e[key]] || 0) + e.amount_fen; });
    var total = list.reduce(function (s, e) { return s + e.amount_fen; }, 0);
    var rank = function (n) { var i = order ? order.indexOf(n) : -1; return i < 0 ? order ? order.length : 0 : i; };
    return Object.keys(map).sort(function (a, b) {
      return map[b] - map[a] || rank(a) - rank(b) || (a < b ? -1 : 1);
    }).map(function (n) {
      return { name: n, amount: map[n], share: total ? map[n] / total : 0 };
    });
  }

  function daysInMonth(key) {
    var p = key.split('-').map(Number);
    return new Date(Date.UTC(p[0], p[1], 0)).getUTCDate();
  }

  function summarize(expenses, key, todayStr, ctx) {
    var inMonth = expenses.filter(function (e) { return monthKey(e.date) === key; });
    var total = inMonth.reduce(function (s, e) { return s + e.amount_fen; }, 0);
    var prevKey = shiftMonth(key, -1);
    var prev = expenses.filter(function (e) { return monthKey(e.date) === prevKey; });
    var prevTotal = prev.reduce(function (s, e) { return s + e.amount_fen; }, 0);
    var isCurrent = todayStr && key === monthKey(todayStr);
    var dayCount = isCurrent ? Number(todayStr.slice(8, 10)) : daysInMonth(key);
    var byDate = {};
    inMonth.forEach(function (e) { byDate[e.date] = (byDate[e.date] || 0) + e.amount_fen; });
    return {
      month: key,
      total: total,
      count: inMonth.length,
      prevTotal: prevTotal,
      delta: prevTotal ? (total - prevTotal) / prevTotal : null,
      dailyAvg: dayCount ? Math.round(total / dayCount) : 0,
      activeDays: Object.keys(byDate).length,
      maxSingle: inMonth.reduce(function (m, e) { return Math.max(m, e.amount_fen); }, 0),
      byCategory: breakdown(inMonth, 'category', ctx && ctx.categories),
      byMember: breakdown(inMonth, 'member', ctx && ctx.members),
      top: inMonth.slice().sort(function (a, b) { return b.amount_fen - a.amount_fen; })[0] || null
    };
  }

  function trend(expenses, endKey, n) {
    var out = [];
    for (var i = n - 1; i >= 0; i--) {
      var key = shiftMonth(endKey, -i);
      var total = expenses.reduce(function (s, e) {
        return monthKey(e.date) === key ? s + e.amount_fen : s;
      }, 0);
      out.push({ month: key, label: Number(key.split('-')[1]) + '月', total: total });
    }
    return out;
  }

  function nextId(expenses) {
    var max = 0;
    expenses.forEach(function (e) {
      var m = /^(?:E)?(\d+)$/.exec(String(e.id));
      if (m) max = Math.max(max, Number(m[1]));
    });
    return 'E' + String(max + 1).padStart(3, '0');
  }

  var Core = {
    MAX_FEN: MAX_FEN,
    parseAmountToFen: parseAmountToFen,
    formatFen: formatFen,
    formatMoney: formatMoney,
    isValidDateStr: isValidDateStr,
    monthKey: monthKey,
    monthLabel: monthLabel,
    shiftMonth: shiftMonth,
    listMonths: listMonths,
    validate: validate,
    matchesQuery: matchesQuery,
    filterExpenses: filterExpenses,
    groupByDate: groupByDate,
    breakdown: breakdown,
    summarize: summarize,
    trend: trend,
    nextId: nextId,
    daysInMonth: daysInMonth,
    isInt: isInt
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = Core;
  root.Core = Core;
})(typeof window !== 'undefined' ? window : globalThis);
