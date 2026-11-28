/* ==========================================================================
   store.js —— 账本的数据层
   金额全程以“分”为单位（整数）计算，避免小数误差。
   负责：读写浏览器本地存储、增删改查、校验、统计、导入导出。
   ========================================================================== */
(function (global) {
  'use strict';

  var STORAGE_KEY = 'familyLedger.v1';
  var MAX_FEN = 999999900;          // 单笔上限 ¥9,999,999
  var MIN_DATE = '2015-01-01';

  var PALETTE = [
    '#e07b39', '#2f9e9b', '#4c7fe0', '#8e5fcb',
    '#d4556b', '#2f9e6b', '#b0810e', '#5f6f8f',
    '#a0563a', '#3f8fc4', '#7a8f3f', '#b25f9e'
  ];

  /* ---------------- 基础工具 ---------------- */

  function pad2(n) { return (n < 10 ? '0' : '') + n; }

  // '2026-11-28' -> {y:2026,m:11,d:28} ；非法返回 null
  function splitDate(str) {
    if (typeof str !== 'string') return null;
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(str);
    if (!m) return null;
    var y = +m[1], mo = +m[2], d = +m[3];
    if (mo < 1 || mo > 12) return null;
    if (d < 1 || d > daysInMonth(y + '-' + pad2(mo))) return null;
    return { y: y, m: mo, d: d };
  }

  function daysInMonth(monthKey) {
    var m = /^(\d{4})-(\d{2})$/.exec(monthKey);
    if (!m) return 30;
    var y = +m[1], mo = +m[2];
    return [31, (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0 ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][mo - 1];
  }

  function monthOf(dateStr) {
    var p = splitDate(dateStr);
    return p ? p.y + '-' + pad2(p.m) : '';
  }

  function shiftMonth(monthKey, delta) {
    var m = /^(\d{4})-(\d{2})$/.exec(monthKey);
    if (!m) return monthKey;
    var idx = (+m[1]) * 12 + (+m[2] - 1) + delta;
    return Math.floor(idx / 12) + '-' + pad2((idx % 12 + 12) % 12 + 1);
  }

  var CN_NUM = ['零', '一', '二', '三', '四', '五', '六', '七', '八', '九', '十', '十一', '十二'];
  var WEEKDAYS = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];

  function monthLabel(key) {
    var m = /^(\d{4})-(\d{2})$/.exec(key);
    if (!m) return key;
    return m[1] + '年' + (+m[2]) + '月';
  }

  function monthShort(key) {
    var m = /^(\d{4})-(\d{2})$/.exec(key);
    return m ? (+m[2]) + '月' : key;
  }

  function weekdayOf(dateStr) {
    var p = splitDate(dateStr);
    if (!p) return '';
    return WEEKDAYS[new Date(p.y, p.m - 1, p.d).getDay()];
  }

  function dayLabel(dateStr, todayStr) {
    var p = splitDate(dateStr);
    if (!p) return dateStr;
    var head = (+p.m) + '月' + (+p.d) + '日 ' + weekdayOf(dateStr);
    if (dateStr === todayStr) return '今天 · ' + head;
    if (dateStr === shiftDay(todayStr, -1)) return '昨天 · ' + head;
    if (dateStr === shiftDay(todayStr, -2)) return '前天 · ' + head;
    return head;
  }

  function shiftDay(dateStr, delta) {
    var p = splitDate(dateStr);
    if (!p) return dateStr;
    var dt = new Date(p.y, p.m - 1, p.d + delta);
    return dt.getFullYear() + '-' + pad2(dt.getMonth() + 1) + '-' + pad2(dt.getDate());
  }

  // '1234.5' -> '1,234.50' ；入参为分
  function formatFen(fen) {
    var neg = fen < 0;
    var abs = Math.abs(Math.round(fen));
    var yuan = Math.floor(abs / 100);
    var cents = abs % 100;
    var s = String(yuan).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    return (neg ? '-' : '') + s + '.' + pad2(cents);
  }

  function formatYuan(fen) { return '¥' + formatFen(fen); }

  // 图表标签用的简写：整元 / 万元
  function formatCompact(fen) {
    var abs = Math.abs(fen);
    if (abs >= 10000000) return Math.round(fen / 10000) / 100 + '万';
    if (abs < 10000) return formatFen(fen);
    return String(Math.round(fen / 100)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  }

  /* ---------------- 金额输入解析（键盘状态是字符串） ---------------- */

  // 返回 { ok, fen, msg }
  function parseAmountText(text) {
    var t = String(text == null ? '' : text).trim().replace(/\s/g, '');
    if (t === '' ) return { ok: false, msg: '请先输入金额' };
    if (t === '.' || t === '0' || t === '0.') return { ok: false, msg: '金额要大于 0 元' };
    if (!/^\d+(\.\d{1,2})?$/.test(t)) {
      if (/^\d+\.\d{3,}$/.test(t)) return { ok: false, msg: '金额最多保留两位小数（到分）' };
      return { ok: false, msg: '金额只能输入数字和小数点' };
    }
    var parts = t.split('.');
    var fen = parseInt(parts[0], 10) * 100 + (parts[1] ? parseInt(parts[1] + '00'.slice(parts[1].length), 10) : 0);
    if (!isFinite(fen) || isNaN(fen)) return { ok: false, msg: '金额格式不正确' };
    if (fen <= 0) return { ok: false, msg: '金额要大于 0 元' };
    if (fen > MAX_FEN) return { ok: false, msg: '单笔金额不能超过 ¥' + formatFen(MAX_FEN) };
    return { ok: true, fen: fen };
  }

  /* ---------------- 状态与持久化 ---------------- */

  var state = null;

  function blankSeed() {
    var src = global.SEED_DATA || { businessDate: '2026-01-01', currency: 'CNY', members: ['我'], categories: ['餐饮'], expenses: [] };
    return {
      version: src.version || 1,
      businessDate: src.businessDate,
      currency: src.currency || 'CNY',
      members: src.members.slice(),
      categories: src.categories.slice(),
      expenses: src.expenses.map(function (e) {
        return { id: e.id, date: e.date, member: e.member, category: e.category, amountFen: e.amount_fen, note: e.note || '' };
      }),
      settings: { theme: 'auto' },
      seededAt: Date.now()
    };
  }

  function normalize(data) {
    if (!data || !Array.isArray(data.expenses) || !Array.isArray(data.members) || !Array.isArray(data.categories)) return null;
    var seen = Object.create(null);
    data.expenses = data.expenses.filter(function (e) {
      return e && typeof e.id === 'string' && splitDate(e.date) && Number.isInteger(e.amountFen) && e.amountFen > 0;
    }).map(function (e) {
      seen[e.id] = true;
      return {
        id: e.id,
        date: e.date,
        member: String(e.member || ''),
        category: String(e.category || ''),
        amountFen: e.amountFen,
        note: String(e.note || '')
      };
    });
    if (!data.members.length) data.members = ['我'];
    if (!data.categories.length) data.categories = ['其他'];
    if (!data.settings || typeof data.settings !== 'object') data.settings = { theme: 'auto' };
    if (!data.settings.theme) data.settings.theme = 'auto';
    if (!data.businessDate || !splitDate(data.businessDate)) data.businessDate = global.SEED_DATA ? global.SEED_DATA.businessDate : '2026-01-01';
    return data;
  }

  function readStorage() {
    try {
      var raw = global.localStorage.getItem(STORAGE_KEY);
      if (!raw) return null;
      return normalize(JSON.parse(raw));
    } catch (err) {
      return null;
    }
  }

  function writeStorage() {
    try {
      global.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
      return { ok: true };
    } catch (err) {
      return { ok: false, msg: '保存失败：浏览器存储空间不足或被禁用' };
    }
  }

  function init() {
    var stored = readStorage();
    var firstRun = !stored;
    state = stored || blankSeed();
    if (firstRun) writeStorage();
    return { state: state, firstRun: firstRun };
  }

  function getState() { return state; }
  function businessDate() { return state.businessDate; }

  /* ---------------- 颜色（按顺序稳定取色，新增项自动接着排） ---------------- */

  function colorFor(list, name) {
    var i = list.indexOf(name);
    if (i < 0) i = Math.abs(hash(String(name))) % list.length;
    return PALETTE[i % PALETTE.length];
  }

  function hash(str) {
    var h = 0;
    for (var i = 0; i < str.length; i++) h = (h * 31 + str.charCodeAt(i)) % 100000;
    return h;
  }

  function categoryColor(name) { return colorFor(state.categories, name); }
  function memberColor(name) { return colorFor(state.members, name); }

  function initial(name) {
    var s = String(name || '').trim();
    return s ? s.charAt(0) : '?';
  }

  /* ---------------- 校验 ---------------- */

  function validateName(name, list, kind) {
    var n = String(name == null ? '' : name).trim();
    if (!n) return { ok: false, msg: '请输入' + kind + '名称' };
    if (n.length > 8) return { ok: false, msg: kind + '名称请控制在 8 个字以内' };
    if (/[<>"'{}\\[\\]|]/.test(n)) return { ok: false, msg: kind + '名称不能包含 < > " 等特殊符号' };
    if (list.indexOf(n) >= 0) return { ok: false, msg: '已经有一个“' + n + '”' + kind + '了' };
    return { ok: true, name: n };
  }

  // 校验一条（新增或修改的）账单草稿 -> { ok, errors, value }
  function validateExpense(draft) {
    var errors = {};
    var amount = parseAmountText(draft.amountText);
    if (!amount.ok) errors.amount = amount.msg;

    var date = String(draft.date || '').trim();
    if (!splitDate(date)) {
      errors.date = '请选择正确的日期（例：2026-11-28）';
    } else if (date > state.businessDate) {
      errors.date = '记账日期不能晚于今天（' + state.businessDate + '）';
    } else if (date < MIN_DATE) {
      errors.date = '日期太早了，请填写 ' + MIN_DATE + ' 之后的日期';
    }

    var category = String(draft.category || '').trim();
    if (!category) errors.category = '请选择一个支出类别';
    else if (state.categories.indexOf(category) < 0) errors.category = '类别“' + category + '”不存在，请重新选择';

    var member = String(draft.member || '').trim();
    if (!member) errors.member = '请选择是为哪位家人记的';
    else if (state.members.indexOf(member) < 0) errors.member = '家庭成员“' + member + '”不存在，请重新选择';

    var note = String(draft.note == null ? '' : draft.note).trim();
    if (note.length > 24) errors.note = '备注最多 24 个字';

    if (!amount.ok || errors.date || errors.category || errors.member || errors.note) {
      return { ok: false, errors: errors };
    }
    return {
      ok: true,
      errors: {},
      value: { date: date, member: member, category: category, amountFen: amount.fen, note: note }
    };
  }

  /* ---------------- 增删改 ---------------- */

  function nextId() {
    var used = Object.create(null);
    state.expenses.forEach(function (e) { used[e.id] = true; });
    var n = state.expenses.length + 1;
    while (used['E' + padId(n)]) n++;
    return 'E' + padId(n);
  }

  function padId(n) {
    var s = String(n);
    while (s.length < 3) s = '0' + s;
    return s;
  }

  function addExpense(draft) {
    var v = validateExpense(draft);
    if (!v.ok) return v;
    var record = { id: nextId(), date: v.value.date, member: v.value.member, category: v.value.category, amountFen: v.value.amountFen, note: v.value.note };
    state.expenses.push(record);
    var saved = writeStorage();
    if (!saved.ok) { state.expenses.pop(); return { ok: false, errors: {}, storageError: saved.msg }; }
    return { ok: true, expense: record };
  }

  function findIndex(id) {
    for (var i = 0; i < state.expenses.length; i++) if (state.expenses[i].id === id) return i;
    return -1;
  }

  function updateExpense(id, draft) {
    var i = findIndex(id);
    if (i < 0) return { ok: false, errors: {}, msg: '找不到这笔账单，可能已被删除' };
    var v = validateExpense(draft);
    if (!v.ok) return v;
    var before = Object.assign({}, state.expenses[i]);
    state.expenses[i] = { id: id, date: v.value.date, member: v.value.member, category: v.value.category, amountFen: v.value.amountFen, note: v.value.note };
    var saved = writeStorage();
    if (!saved.ok) { state.expenses[i] = before; return { ok: false, errors: {}, storageError: saved.msg }; }
    return { ok: true, expense: state.expenses[i], before: before };
  }

  function deleteExpense(id) {
    var i = findIndex(id);
    if (i < 0) return { ok: false, msg: '找不到这笔账单' };
    var removed = state.expenses.splice(i, 1)[0];
    var saved = writeStorage();
    if (!saved.ok) { state.expenses.splice(i, 0, removed); return { ok: false, msg: saved.storageError || saved.msg }; }
    return { ok: true, expense: removed, index: i };
  }

  function restoreExpense(expense, index) {
    if (!expense) return { ok: false, msg: '无法恢复' };
    var at = (typeof index === 'number' && index >= 0 && index <= state.expenses.length) ? index : state.expenses.length;
    state.expenses.splice(at, 0, expense);
    return writeStorage();
  }

  function addMember(name) {
    var v = validateName(name, state.members, '家庭成员');
    if (!v.ok) return v;
    state.members.push(v.name);
    var saved = writeStorage();
    if (!saved.ok) { state.members.pop(); return { ok: false, msg: saved.msg }; }
    return { ok: true, name: v.name };
  }

  function addCategory(name) {
    var v = validateName(name, state.categories, '支出类别');
    if (!v.ok) return v;
    state.categories.push(v.name);
    var saved = writeStorage();
    if (!saved.ok) { state.categories.pop(); return { ok: false, msg: saved.msg }; }
    return { ok: true, name: v.name };
  }

  function usageCount(kind, name) {
    var key = kind === 'member' ? 'member' : 'category';
    return state.expenses.filter(function (e) { return e[key] === name; }).length;
  }

  function removeItem(kind, name) {
    var list = kind === 'member' ? state.members : state.categories;
    var i = list.indexOf(name);
    if (i < 0) return { ok: false, msg: '找不到该项' };
    var used = usageCount(kind, name);
    if (used > 0) return { ok: false, msg: '还有 ' + used + ' 笔账单在用“' + name + '”，请先修改或删除这些账单' };
    if (list.length <= 1) return { ok: false, msg: '至少保留一个' + (kind === 'member' ? '家庭成员' : '支出类别') };
    var backup = list.slice();
    list.splice(i, 1);
    var saved = writeStorage();
    if (!saved.ok) { if (kind === 'member') state.members = backup; else state.categories = backup; return { ok: false, msg: saved.msg }; }
    return { ok: true };
  }

  function setTheme(theme) {
    state.settings.theme = theme;
    writeStorage();
  }

  /* ---------------- 查询与统计 ---------------- */

  function sortedExpenses() {
    return state.expenses.slice().sort(function (a, b) {
      if (a.date !== b.date) return a.date < b.date ? 1 : -1;
      return a.id < b.id ? 1 : -1;
    });
  }

  // 所有出现过的月份（含业务日期当月），从新到旧
  function monthKeys() {
    var set = Object.create(null);
    set[state.businessDate.slice(0, 7)] = true;
    state.expenses.forEach(function (e) { set[e.date.slice(0, 7)] = true; });
    return Object.keys(set).sort().reverse();
  }

  function expensesOfMonth(key) {
    return sortedExpenses().filter(function (e) { return e.date.slice(0, 7) === key; });
  }

  function groupSum(list, keyName, refList, colorFn) {
    var map = Object.create(null);
    var total = 0;
    list.forEach(function (e) {
      var k = e[keyName] || '未分类';
      if (!map[k]) map[k] = { name: k, fen: 0, count: 0 };
      map[k].fen += e.amountFen;
      map[k].count += 1;
      total += e.amountFen;
    });
    return Object.keys(map).map(function (k) {
      var row = map[k];
      row.pct = total > 0 ? Math.round(row.fen / total * 1000) / 10 : 0;
      row.color = colorFn(row.name, refList);
      return row;
    }).sort(function (a, b) { return b.fen - a.fen; });
  }

  function monthSummary(key) {
    var list = expensesOfMonth(key);
    var total = list.reduce(function (s, e) { return s + e.amountFen; }, 0);
    var days = daysInMonth(key);
    var today = state.businessDate;
    var elapsed = key === today.slice(0, 7)
      ? Math.max(1, +today.slice(8, 10))
      : (key < today.slice(0, 7) ? days : 0);

    var byDay = [];
    for (var d = 1; d <= days; d++) byDay.push({ day: d, fen: 0, count: 0 });
    var dayIndex = Object.create(null);
    list.forEach(function (e) {
      var d = +e.date.slice(8, 10);
      if (!dayIndex[d]) dayIndex[d] = { fen: 0, count: 0 };
      dayIndex[d].fen += e.amountFen;
      dayIndex[d].count += 1;
    });
    byDay.forEach(function (row) {
      var hit = dayIndex[row.day];
      if (hit) { row.fen = hit.fen; row.count = hit.count; }
    });

    var prevKey = shiftMonth(key, -1);
    var prevTotal = expensesOfMonth(prevKey).reduce(function (s, e) { return s + e.amountFen; }, 0);
    var change = prevTotal > 0 ? Math.round((total - prevTotal) / prevTotal * 1000) / 10 : null;

    var biggest = list.reduce(function (m, e) { return (!m || e.amountFen > m.amountFen) ? e : m; }, null);

    return {
      key: key,
      label: monthLabel(key),
      list: list,
      totalFen: total,
      count: list.length,
      days: days,
      elapsedDays: elapsed,
      avgPerDay: elapsed > 0 ? Math.round(total / elapsed) : 0,
      byCategory: groupSum(list, 'category', state.categories, function (n) { return categoryColor(n); }),
      byMember: groupSum(list, 'member', state.members, function (n) { return memberColor(n); }),
      byDay: byDay,
      maxDayFen: byDay.reduce(function (m, r) { return r.fen > m ? r.fen : m; }, 0),
      busiestDay: byDay.reduce(function (m, r) { return (!m || r.fen > m.fen) ? r : m; }, null),
      prevKey: prevKey,
      prevTotalFen: prevTotal,
      changePct: change,
      biggest: biggest,
      daysLeft: elapsed > 0 && elapsed < days ? days - elapsed : 0,
      forecastFen: elapsed > 0 && elapsed < days ? Math.round(total / elapsed * days) : 0
    };
  }

  // 账单页筛选：关键词 / 月份 / 成员 / 类别 / 金额区间 / 排序
  function filterExpenses(f) {
    var q = String(f.q || '').trim().toLowerCase();
    var min = f.minText ? parseAmountText(f.minText) : null;
    var max = f.maxText ? parseAmountText(f.maxText) : null;
    var list = state.expenses.filter(function (e) {
      if (f.month && e.date.slice(0, 7) !== f.month) return false;
      if (f.member && e.member !== f.member) return false;
      if (f.category && e.category !== f.category) return false;
      if (min && min.ok && e.amountFen < min.fen) return false;
      if (max && max.ok && e.amountFen > max.fen) return false;
      if (q) {
        var hay = (e.note + ' ' + e.category + ' ' + e.member + ' ' + e.date + ' ' + formatFen(e.amountFen)).toLowerCase();
        if (hay.indexOf(q) < 0) return false;
      }
      return true;
    });
    list.sort(function (a, b) {
      if (f.sort === 'amount-asc') return a.amountFen - b.amountFen || (a.date < b.date ? -1 : 1);
      if (f.sort === 'amount-desc') return b.amountFen - a.amountFen || (a.date < b.date ? -1 : 1);
      if (f.sort === 'date-asc') return (a.date < b.date ? -1 : a.date > b.date ? 1 : (a.id < b.id ? -1 : 1));
      return (a.date < b.date ? 1 : a.date > b.date ? -1 : (a.id > b.id ? 1 : -1));
    });
    return {
      list: list,
      totalFen: list.reduce(function (s, e) { return s + e.amountFen; }, 0),
      invalidAmount: (min && !min.ok ? '最小金额：' + min.msg : '') + (max && !max.ok ? (min && !min.ok ? '；' : '') + '最大金额：' + max.msg : '')
    };
  }

  function overall() {
    var total = state.expenses.reduce(function (s, e) { return s + e.amountFen; }, 0);
    var dates = state.expenses.map(function (e) { return e.date; }).sort();
    return {
      totalFen: total,
      count: state.expenses.length,
      months: monthKeys().length,
      firstDate: dates[0] || '',
      lastDate: dates[dates.length - 1] || ''
    };
  }

  /* ---------------- 导入导出 / 重置 ---------------- */

  function exportText() {
    return JSON.stringify({
      exportedAt: new Date().toISOString(),
      businessDate: state.businessDate,
      currency: state.currency,
      members: state.members,
      categories: state.categories,
      expenses: state.expenses.map(function (e) {
        return { id: e.id, date: e.date, member: e.member, category: e.category, amount_fen: e.amountFen, note: e.note };
      })
    }, null, 2);
  }

  function importText(text) {
    var data;
    try { data = JSON.parse(text); }
    catch (err) { return { ok: false, msg: '内容不是有效的 JSON，请检查后重试' }; }
    var src = data && Array.isArray(data.expenses) ? data : (data && data.data && Array.isArray(data.data.expenses) ? data.data : null);
    if (!src) return { ok: false, msg: '没找到账单数据，请使用本账本导出的文件' };
    var incoming = {
      version: 1,
      businessDate: splitDate(src.businessDate) ? src.businessDate : state.businessDate,
      currency: src.currency || 'CNY',
      members: Array.isArray(src.members) ? src.members.filter(function (n) { return typeof n === 'string' && n.trim(); }) : [],
      categories: Array.isArray(src.categories) ? src.categories.filter(function (n) { return typeof n === 'string' && n.trim(); }) : [],
      expenses: src.expenses.map(function (e) {
        return {
          id: String((e && e.id) || ''),
          date: e && e.date,
          member: e && String(e.member || ''),
          category: e && String(e.category || ''),
          amountFen: e && (Number.isInteger(e.amount_fen) ? e.amount_fen : e.amountFen),
          note: e ? String(e.note || '') : ''
        };
      }),
      settings: { theme: state.settings.theme },
      seededAt: state.seededAt
    };
    if (!incoming.members.length) incoming.members = state.members.slice();
    if (!incoming.categories.length) incoming.categories = state.categories.slice();
    var clean = normalize(incoming);
    if (!clean || !clean.expenses.length) return { ok: false, msg: '导入内容里没有可用的账单（需要日期、金额等字段）' };
    var ids = Object.create(null);
    clean.expenses.forEach(function (e) { ids[e.id] = true; });
    var dup = Object.keys(ids).length !== clean.expenses.length;
    if (dup) {
      var n = 0;
      clean.expenses.forEach(function (e) { n++; if (!e.id || ids[e.id]) e.id = 'I' + padId(n); });
    }
    var prev = state;
    state = clean;
    var saved = writeStorage();
    if (!saved.ok) { state = prev; return { ok: false, msg: saved.msg }; }
    return { ok: true, count: state.expenses.length };
  }

  function resetSample() {
    var prev = state;
    state = blankSeed();
    var saved = writeStorage();
    if (!saved.ok) { state = prev; return { ok: false, msg: saved.msg }; }
    return { ok: true };
  }

  global.Store = {
    STORAGE_KEY: STORAGE_KEY,
    MAX_FEN: MAX_FEN,
    PALETTE: PALETTE,
    init: init,
    getState: getState,
    save: writeStorage,
    businessDate: businessDate,
    parseAmountText: parseAmountText,
    validateExpense: validateExpense,
    validateName: validateName,
    formatFen: formatFen,
    formatYuan: formatYuan,
    formatCompact: formatCompact,
    splitDate: splitDate,
    daysInMonth: daysInMonth,
    monthOf: monthOf,
    shiftMonth: shiftMonth,
    shiftDay: shiftDay,
    monthLabel: monthLabel,
    monthShort: monthShort,
    weekdayOf: weekdayOf,
    dayLabel: dayLabel,
    pad2: pad2,
    addExpense: addExpense,
    updateExpense: updateExpense,
    deleteExpense: deleteExpense,
    restoreExpense: restoreExpense,
    addMember: addMember,
    addCategory: addCategory,
    removeItem: removeItem,
    usageCount: usageCount,
    setTheme: setTheme,
    sortedExpenses: sortedExpenses,
    monthKeys: monthKeys,
    expensesOfMonth: expensesOfMonth,
    monthSummary: monthSummary,
    filterExpenses: filterExpenses,
    overall: overall,
    categoryColor: categoryColor,
    memberColor: memberColor,
    initial: initial,
    exportText: exportText,
    importText: importText,
    resetSample: resetSample
  };
})(window);
