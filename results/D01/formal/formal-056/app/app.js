'use strict';

var STORAGE_KEY = 'home-ledger-v1';

var FALLBACK_FIXTURE = {
  business_date: '2026-11-28',
  members: ['林岚', '陈宇', '小禾'],
  categories: ['餐饮', '日用', '交通', '教育', '健康', '居住'],
  expenses: [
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
  ]
};

var CATEGORY_COLORS = {
  '餐饮': '#f97316',
  '日用': '#0ea5e9',
  '交通': '#8b5cf6',
  '教育': '#22c55e',
  '健康': '#ef4444',
  '居住': '#f59e0b'
};
var EXTRA_COLORS = ['#14b8a6', '#ec4899', '#84cc16', '#6366f1', '#a855f7', '#f43f5e'];
var MEMBER_COLORS = ['#0f766e', '#7c3aed', '#db2777', '#2563eb', '#ca8a04'];

var state = {
  businessDate: '2026-11-28',
  members: [],
  categories: [],
  expenses: [],
  tab: 'overview',
  overviewMonth: '',
  filters: { month: 'all', member: 'all', category: 'all', q: '' },
  editingId: null,
  draft: { amount: '', date: '', member: '', category: '', note: '' }
};

/* ---------- 工具 ---------- */

function esc(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
    return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
  });
}

function fmtFen(fen) {
  var neg = fen < 0;
  var s = (Math.abs(fen) / 100).toFixed(2);
  var parts = s.split('.');
  parts[0] = parts[0].replace(/\B(?=(\d{3})+$)/g, ',');
  return (neg ? '-' : '') + '\u00a5' + parts.join('.');
}

function parseAmountToFen(str) {
  var t = String(str || '').trim();
  if (!/^\d+(\.\d{1,2})?$/.test(t)) return null;
  var fen = Math.round(parseFloat(t) * 100);
  if (!(fen > 0) || fen > 100000000000) return null;
  return fen;
}

function monthOf(dateStr) { return dateStr.slice(0, 7); }

function monthLabel(m) {
  var p = m.split('-');
  return p[0] + '年' + parseInt(p[1], 10) + '月';
}

function shiftMonth(m, delta) {
  var p = m.split('-');
  var y = parseInt(p[0], 10);
  var mm = parseInt(p[1], 10) + delta;
  while (mm < 1) { mm += 12; y--; }
  while (mm > 12) { mm -= 12; y++; }
  return y + '-' + String(mm).padStart(2, '0');
}

function daysInMonth(m) {
  var p = m.split('-');
  return new Date(parseInt(p[0], 10), parseInt(p[1], 10), 0).getDate();
}

function dayLabel(dateStr) {
  var p = dateStr.split('-');
  var wd = '日一二三四五六'[new Date(dateStr + 'T00:00:00').getDay()];
  return parseInt(p[1], 10) + '月' + parseInt(p[2], 10) + '日 · 周' + wd;
}

function catColor(cat) {
  if (CATEGORY_COLORS[cat]) return CATEGORY_COLORS[cat];
  var i = state.categories.indexOf(cat);
  return EXTRA_COLORS[(i < 0 ? 0 : i) % EXTRA_COLORS.length];
}

function memberColor(name) {
  var i = state.members.indexOf(name);
  return MEMBER_COLORS[(i < 0 ? 0 : i) % MEMBER_COLORS.length];
}

function genId() {
  return 'E' + Date.now().toString(36).toUpperCase() + Math.random().toString(36).slice(2, 6).toUpperCase();
}

function sortedExpenses(list) {
  return list.slice().sort(function (a, b) {
    if (a.date !== b.date) return a.date < b.date ? 1 : -1;
    return a.id < b.id ? 1 : -1;
  });
}

function sumFen(list) {
  return list.reduce(function (acc, e) { return acc + e.amount_fen; }, 0);
}

/* ---------- 存储 ---------- */

function save() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({
      businessDate: state.businessDate,
      members: state.members,
      categories: state.categories,
      expenses: state.expenses
    }));
  } catch (e) { /* 存储不可用时仅提示一次 */ }
}

function readStorage() {
  try {
    var raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    var d = JSON.parse(raw);
    if (d && Array.isArray(d.expenses) && Array.isArray(d.members) && Array.isArray(d.categories)) return d;
  } catch (e) { /* ignore */ }
  return null;
}

function fetchFixture() {
  try {
    return fetch('fixture.json')
      .then(function (r) { return r.ok ? r.json() : FALLBACK_FIXTURE; })
      .catch(function () { return FALLBACK_FIXTURE; });
  } catch (e) {
    return Promise.resolve(FALLBACK_FIXTURE);
  }
}

/* ---------- 总览页 ---------- */

function donutSvg(parts) {
  var total = parts.reduce(function (a, p) { return a + p.value; }, 0);
  var R = 54, C = 2 * Math.PI * R, acc = 0;
  var segs;
  if (!total) {
    segs = '<circle r="' + R + '" cx="70" cy="70" fill="none" stroke="#e5e7eb" stroke-width="20"></circle>';
  } else {
    segs = parts.map(function (p) {
      var len = p.value / total * C;
      var seg = '<circle r="' + R + '" cx="70" cy="70" fill="none" stroke="' + p.color +
        '" stroke-width="20" stroke-dasharray="' + Math.max(len - 1, 0.01) + ' ' + (C - Math.max(len - 1, 0.01)) +
        '" stroke-dashoffset="' + (-acc) + '" transform="rotate(-90 70 70)"></circle>';
      acc += len;
      return seg;
    }).join('');
  }
  return '<svg class="donut" viewBox="0 0 140 140" role="img" aria-label="分类占比环形图">' + segs + '</svg>';
}

function groupStats(items, keyFn) {
  var map = {};
  items.forEach(function (e) {
    var k = keyFn(e);
    if (!map[k]) map[k] = { key: k, total: 0, count: 0 };
    map[k].total += e.amount_fen;
    map[k].count += 1;
  });
  return Object.keys(map).map(function (k) { return map[k]; })
    .sort(function (a, b) { return b.total - a.total; });
}

function overviewHTML() {
  var m = state.overviewMonth;
  var items = state.expenses.filter(function (e) { return monthOf(e.date) === m; });
  var total = sumFen(items);
  var prevTotal = sumFen(state.expenses.filter(function (e) { return monthOf(e.date) === shiftMonth(m, -1); }));
  var catStats = groupStats(items, function (e) { return e.category; });
  var memStats = groupStats(items, function (e) { return e.member; });
  var atLatest = m >= monthOf(state.businessDate);

  var days = atLatest
    ? Math.max(parseInt(state.businessDate.slice(8, 10), 10), 1)
    : daysInMonth(m);
  var perDay = items.length ? Math.round(total / days) : 0;

  var momHTML;
  if (!prevTotal && !total) {
    momHTML = '<span class="mom">本月和上月都还没有记录</span>';
  } else if (!prevTotal) {
    momHTML = '<span class="mom">上月没有支出记录</span>';
  } else {
    var pct = Math.round((total - prevTotal) / prevTotal * 1000) / 10;
    var cls = pct > 0 ? 'up' : (pct < 0 ? 'down' : '');
    var txt = pct > 0 ? '较上月 +' + pct + '%' : (pct < 0 ? '较上月 ' + pct + '%' : '与上月持平');
    momHTML = '<span class="mom ' + cls + '">' + txt + '</span>';
  }

  var donutParts = catStats.map(function (s) { return { value: s.total, color: catColor(s.key) }; });

  var catRows = catStats.map(function (s) {
    var pct = total ? s.total / total * 100 : 0;
    return '<div class="stat-row">' +
      '<span class="dot" style="background:' + catColor(s.key) + '"></span>' +
      '<span class="stat-name">' + esc(s.key) + '</span>' +
      '<div class="stat-bar"><div style="width:' + pct.toFixed(1) + '%;background:' + catColor(s.key) + '"></div></div>' +
      '<span class="stat-amount">' + fmtFen(s.total) + '</span>' +
      '<span class="stat-pct">' + pct.toFixed(1) + '%</span>' +
      '</div>';
  }).join('');

  var memRows = memStats.map(function (s) {
    var pct = total ? s.total / total * 100 : 0;
    return '<div class="stat-row">' +
      '<span class="avatar" style="background:' + memberColor(s.key) + '">' + esc(s.key.slice(0, 1)) + '</span>' +
      '<div class="stat-bar"><div style="width:' + pct.toFixed(1) + '%;background:' + memberColor(s.key) + '"></div></div>' +
      '<span class="stat-amount">' + esc(s.key) + ' ' + fmtFen(s.total) + '</span>' +
      '<span class="stat-pct">' + pct.toFixed(1) + '%</span>' +
      '</div>';
  }).join('');

  var body;
  if (!items.length) {
    body = '<div class="card"><div class="empty-hint">' + esc(monthLabel(m)) + '还没有支出记录' +
      '<br><button type="button" class="btn primary small" id="go-add" style="margin-top:14px">去记一笔</button></div></div>';
  } else {
    body =
      '<div class="card summary-card">' +
        '<div class="summary-left">' +
          '<div class="summary-label">' + esc(monthLabel(m)) + '总支出</div>' +
          '<div class="summary-total">' + fmtFen(total) + '</div>' +
          '<div class="summary-sub">共 ' + items.length + ' 笔 · 日均 ' + fmtFen(perDay) + '</div>' +
          momHTML +
        '</div>' +
        '<div class="donut-wrap">' + donutSvg(donutParts) +
          '<div class="donut-center"><span class="dc-label">支出构成</span><span class="dc-value">' + catStats.length + ' 个分类</span></div>' +
        '</div>' +
      '</div>' +
      '<div class="two-col">' +
        '<div class="card"><h2>分类明细</h2>' + catRows + '</div>' +
        '<div class="card"><h2>成员支出</h2>' + memRows + '</div>' +
      '</div>';
  }

  return '<section class="page">' +
    '<div class="month-nav">' +
      '<button type="button" id="prev-month" aria-label="上个月">‹</button>' +
      '<div class="month-label">' + esc(monthLabel(m)) + '</div>' +
      '<button type="button" id="next-month" aria-label="下个月"' + (atLatest ? ' disabled' : '') + '>›</button>' +
    '</div>' + body + '</section>';
}

function bindOverview() {
  var prev = document.getElementById('prev-month');
  var next = document.getElementById('next-month');
  if (prev) prev.addEventListener('click', function () {
    state.overviewMonth = shiftMonth(state.overviewMonth, -1);
    render();
  });
  if (next) next.addEventListener('click', function () {
    if (state.overviewMonth < monthOf(state.businessDate)) {
      state.overviewMonth = shiftMonth(state.overviewMonth, 1);
      render();
    }
  });
  var goAdd = document.getElementById('go-add');
  if (goAdd) goAdd.addEventListener('click', function () { setTab('add'); });
}

/* ---------- 记一笔 / 编辑页 ---------- */

function addHTML() {
  var d = state.draft;
  var editing = state.editingId != null;

  var memberChips = state.members.map(function (name) {
    return '<button type="button" class="chip' + (d.member === name ? ' selected' : '') +
      '" data-member="' + esc(name) + '">' + esc(name) + '</button>';
  }).join('');

  var catChips = state.categories.map(function (cat) {
    return '<button type="button" class="chip' + (d.category === cat ? ' selected' : '') +
      '" data-category="' + esc(cat) + '">' +
      '<span class="dot" style="background:' + catColor(cat) + '"></span>' + esc(cat) + '</button>';
  }).join('');

  return '<section class="page narrow"><div class="card">' +
    '<h2>' + (editing ? '修改账单' : '记一笔') + '</h2>' +
    (editing ? '<div class="editing-hint">正在修改一笔账单，保存后立即生效</div>' : '') +
    '<form id="entry-form" novalidate>' +
      '<div class="field" id="field-amount">' +
        '<label for="f-amount">金额（元）</label>' +
        '<div class="amount-prefix"><span>\u00a5</span>' +
        '<input class="amount-input" id="f-amount" type="text" inputmode="decimal" autocomplete="off" placeholder="0.00" value="' + esc(d.amount) + '"></div>' +
        '<p class="err" id="err-amount"></p>' +
      '</div>' +
      '<div class="field" id="field-date">' +
        '<label for="f-date">日期</label>' +
        '<input id="f-date" type="date" value="' + esc(d.date) + '">' +
        '<p class="err" id="err-date"></p>' +
      '</div>' +
      '<div class="field" id="field-member">' +
        '<label>成员</label>' +
        '<div class="chips" id="member-chips">' + memberChips + '</div>' +
        '<p class="err" id="err-member"></p>' +
      '</div>' +
      '<div class="field" id="field-category">' +
        '<label>类别</label>' +
        '<div class="chips" id="category-chips">' + catChips + '</div>' +
        '<p class="err" id="err-category"></p>' +
      '</div>' +
      '<div class="field">' +
        '<label for="f-note">备注（可选）</label>' +
        '<input id="f-note" type="text" maxlength="50" autocomplete="off" placeholder="例如：周末采购" value="' + esc(d.note) + '">' +
      '</div>' +
      '<div class="form-actions">' +
        '<button type="submit" class="btn primary">' + (editing ? '保存修改' : '保存这笔支出') + '</button>' +
        (editing ? '<button type="button" class="btn ghost" id="cancel-edit">取消</button>' : '') +
      '</div>' +
    '</form>' +
  '</div></section>';
}

function bindAdd() {
  var amount = document.getElementById('f-amount');
  var date = document.getElementById('f-date');
  var note = document.getElementById('f-note');

  amount.addEventListener('input', function () { state.draft.amount = amount.value; });
  date.addEventListener('input', function () { state.draft.date = date.value; });
  note.addEventListener('input', function () { state.draft.note = note.value; });

  document.getElementById('member-chips').addEventListener('click', function (ev) {
    var btn = ev.target.closest('[data-member]');
    if (!btn) return;
    state.draft.member = btn.dataset.member;
    selectChip('member-chips', 'member', btn.dataset.member);
    setFieldError('field-member', 'err-member', '');
  });
  document.getElementById('category-chips').addEventListener('click', function (ev) {
    var btn = ev.target.closest('[data-category]');
    if (!btn) return;
    state.draft.category = btn.dataset.category;
    selectChip('category-chips', 'category', btn.dataset.category);
    setFieldError('field-category', 'err-category', '');
  });

  var cancel = document.getElementById('cancel-edit');
  if (cancel) cancel.addEventListener('click', function () {
    state.editingId = null;
    resetDraft();
    setTab('list');
  });

  document.getElementById('entry-form').addEventListener('submit', function (ev) {
    ev.preventDefault();
    submitEntry();
  });

  if (!state.editingId && !state.draft.amount) amount.focus();
}

function resetDraft() {
  state.draft = { amount: '', date: state.businessDate, member: '', category: '', note: '' };
}

function selectChip(containerId, dataKey, value) {
  var box = document.getElementById(containerId);
  if (!box) return;
  box.querySelectorAll('.chip').forEach(function (c) {
    c.classList.toggle('selected', c.dataset[dataKey] === value);
  });
}

function setFieldError(fieldId, errId, msg) {
  var field = document.getElementById(fieldId);
  var err = document.getElementById(errId);
  if (msg) {
    field.classList.add('invalid');
    err.textContent = msg;
  } else {
    field.classList.remove('invalid');
    err.textContent = '';
  }
  return !msg;
}

function submitEntry() {
  var d = state.draft;
  var ok = true;
  var fen = null;

  var rawAmount = String(d.amount || '').trim();
  if (!rawAmount) {
    ok = setFieldError('field-amount', 'err-amount', '请输入金额') && ok;
  } else {
    fen = parseAmountToFen(rawAmount);
    if (fen == null) {
      ok = setFieldError('field-amount', 'err-amount', '金额格式不正确：请输入大于 0 的数字，最多两位小数') && ok;
    } else {
      ok = setFieldError('field-amount', 'err-amount', '') && ok;
    }
  }

  var validDate = /^\d{4}-\d{2}-\d{2}$/.test(d.date || '') && !isNaN(new Date(d.date + 'T00:00:00').getTime());
  ok = setFieldError('field-date', 'err-date', validDate ? '' : '请选择有效日期') && ok;
  ok = setFieldError('field-member', 'err-member', d.member ? '' : '请选择记账成员') && ok;
  ok = setFieldError('field-category', 'err-category', d.category ? '' : '请选择支出类别') && ok;

  if (!ok) return;

  if (state.editingId != null) {
    var entry = state.expenses.find(function (e) { return e.id === state.editingId; });
    if (entry) {
      entry.date = d.date;
      entry.member = d.member;
      entry.category = d.category;
      entry.amount_fen = fen;
      entry.note = String(d.note || '').trim();
    }
    var editedMonth = monthOf(d.date);
    state.editingId = null;
    resetDraft();
    save();
    state.filters.month = editedMonth;
    setTab('list');
    showToast('修改已保存');
  } else {
    state.expenses.push({
      id: genId(),
      date: d.date,
      member: d.member,
      category: d.category,
      amount_fen: fen,
      note: String(d.note || '').trim()
    });
    var msg = '已记录：' + d.member + ' · ' + d.category + ' ' + fmtFen(fen);
    resetDraft();
    save();
    render();
    showToast(msg);
    document.getElementById('f-amount').focus();
  }
}

/* ---------- 账单页 ---------- */

function allMonths() {
  var set = {};
  set[monthOf(state.businessDate)] = true;
  state.expenses.forEach(function (e) { set[monthOf(e.date)] = true; });
  return Object.keys(set).sort().reverse();
}

function filteredExpenses() {
  var f = state.filters;
  var q = f.q.trim().toLowerCase();
  return sortedExpenses(state.expenses.filter(function (e) {
    if (f.month !== 'all' && monthOf(e.date) !== f.month) return false;
    if (f.member !== 'all' && e.member !== f.member) return false;
    if (f.category !== 'all' && e.category !== f.category) return false;
    if (q) {
      var hay = (e.note + ' ' + e.member + ' ' + e.category).toLowerCase();
      if (hay.indexOf(q) === -1) return false;
    }
    return true;
  }));
}

function listHTML() {
  var monthOpts = ['<option value="all">全部月份</option>'].concat(
    allMonths().map(function (m) {
      return '<option value="' + m + '"' + (state.filters.month === m ? ' selected' : '') + '>' + esc(monthLabel(m)) + '</option>';
    })
  ).join('');
  var memberOpts = ['<option value="all">全部成员</option>'].concat(
    state.members.map(function (name) {
      return '<option value="' + esc(name) + '"' + (state.filters.member === name ? ' selected' : '') + '>' + esc(name) + '</option>';
    })
  ).join('');
  var catOpts = ['<option value="all">全部类别</option>'].concat(
    state.categories.map(function (cat) {
      return '<option value="' + esc(cat) + '"' + (state.filters.category === cat ? ' selected' : '') + '>' + esc(cat) + '</option>';
    })
  ).join('');

  return '<section class="page">' +
    '<div class="card toolbar">' +
      '<input type="search" id="f-search" placeholder="搜索备注、成员或类别…" value="' + esc(state.filters.q) + '">' +
      '<div class="filter-row">' +
        '<select id="sel-month" aria-label="按月份筛选">' + monthOpts + '</select>' +
        '<select id="sel-member" aria-label="按成员筛选">' + memberOpts + '</select>' +
        '<select id="sel-category" aria-label="按类别筛选">' + catOpts + '</select>' +
      '</div>' +
    '</div>' +
    '<div id="list-results"></div>' +
  '</section>';
}

function listResultsHTML() {
  var items = filteredExpenses();
  if (!items.length) {
    return '<div class="card"><div class="empty-hint">没有找到匹配的账单<br>试试调整筛选条件或搜索词</div></div>';
  }
  var html = '<div class="list-summary"><span>共 <strong>' + items.length + '</strong> 笔</span><span>合计 <strong>' + fmtFen(sumFen(items)) + '</strong></span></div>';

  var groups = [];
  var lastDate = null;
  items.forEach(function (e) {
    if (e.date !== lastDate) {
      groups.push({ date: e.date, items: [] });
      lastDate = e.date;
    }
    groups[groups.length - 1].items.push(e);
  });

  groups.forEach(function (g) {
    html += '<div class="day-head"><span>' + esc(dayLabel(g.date)) + '</span><span class="day-total">' + fmtFen(sumFen(g.items)) + '</span></div>';
    html += '<div class="card entries-card">';
    g.items.forEach(function (e) {
      html += '<div class="entry-row" data-id="' + esc(e.id) + '" role="button" tabindex="0" aria-label="点击修改这笔账单">' +
        '<span class="entry-dot" style="background:' + catColor(e.category) + '"></span>' +
        '<div class="entry-main">' +
          '<div class="entry-note">' + esc(e.note || e.category) + '</div>' +
          '<div class="entry-meta"><span>' + esc(e.category) + '</span><span>' + esc(e.member) + '</span></div>' +
        '</div>' +
        '<div class="entry-amount">' + fmtFen(e.amount_fen) + '</div>' +
        '<button type="button" class="entry-del" data-del="' + esc(e.id) + '" aria-label="删除">✕</button>' +
      '</div>';
    });
    html += '</div>';
  });
  return html;
}

function renderListResults() {
  var box = document.getElementById('list-results');
  if (box) box.innerHTML = listResultsHTML();
}

function bindList() {
  var search = document.getElementById('f-search');
  search.addEventListener('input', function () {
    state.filters.q = search.value;
    renderListResults();
  });
  ['month', 'member', 'category'].forEach(function (key) {
    var sel = document.getElementById('sel-' + key);
    sel.addEventListener('change', function () {
      state.filters[key] = sel.value;
      renderListResults();
    });
  });

  var results = document.getElementById('list-results');
  results.addEventListener('click', function (ev) {
    var del = ev.target.closest('[data-del]');
    if (del) {
      ev.stopPropagation();
      deleteEntry(del.dataset.del);
      return;
    }
    var row = ev.target.closest('.entry-row');
    if (row) editEntry(row.dataset.id);
  });
  results.addEventListener('keydown', function (ev) {
    if (ev.key !== 'Enter' && ev.key !== ' ') return;
    var row = ev.target.closest('.entry-row');
    if (row && ev.target === row) {
      ev.preventDefault();
      editEntry(row.dataset.id);
    }
  });
  renderListResults();
}

function editEntry(id) {
  var e = state.expenses.find(function (x) { return x.id === id; });
  if (!e) return;
  state.editingId = id;
  state.draft = {
    amount: (e.amount_fen / 100).toFixed(2),
    date: e.date,
    member: e.member,
    category: e.category,
    note: e.note || ''
  };
  setTab('add');
}

function deleteEntry(id) {
  var e = state.expenses.find(function (x) { return x.id === id; });
  if (!e) return;
  var label = (e.note || e.category) + ' ' + fmtFen(e.amount_fen);
  if (!window.confirm('确定删除这笔账单吗？\n' + label)) return;
  state.expenses = state.expenses.filter(function (x) { return x.id !== id; });
  if (state.editingId === id) {
    state.editingId = null;
    resetDraft();
  }
  save();
  renderListResults();
  showToast('已删除：' + label);
}

/* ---------- 导航 / Toast / 渲染 ---------- */

function setTab(tab) {
  state.tab = tab;
  render();
}

function render() {
  document.querySelectorAll('.tab').forEach(function (b) {
    b.classList.toggle('active', b.dataset.tab === state.tab);
  });
  var main = document.getElementById('main');
  if (state.tab === 'overview') {
    main.innerHTML = overviewHTML();
    bindOverview();
  } else if (state.tab === 'add') {
    main.innerHTML = addHTML();
    bindAdd();
  } else {
    main.innerHTML = listHTML();
    bindList();
  }
  window.scrollTo(0, 0);
}

var toastTimer = null;
function showToast(msg) {
  var t = document.getElementById('toast');
  t.textContent = msg;
  t.hidden = false;
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(function () { t.hidden = true; }, 2200);
}

/* ---------- 启动 ---------- */

function init() {
  var saved = readStorage();
  if (saved) {
    state.businessDate = saved.businessDate || FALLBACK_FIXTURE.business_date;
    state.members = saved.members;
    state.categories = saved.categories;
    state.expenses = saved.expenses;
    start();
  } else {
    fetchFixture().then(function (fx) {
      state.businessDate = fx.business_date || FALLBACK_FIXTURE.business_date;
      state.members = (fx.members || []).slice();
      state.categories = (fx.categories || []).slice();
      state.expenses = (fx.expenses || []).map(function (e) {
        return {
          id: e.id, date: e.date, member: e.member, category: e.category,
          amount_fen: e.amount_fen, note: e.note || ''
        };
      });
      save();
      start();
    });
  }
}

function start() {
  state.overviewMonth = monthOf(state.businessDate);
  resetDraft();

  document.getElementById('nav').addEventListener('click', function (ev) {
    var btn = ev.target.closest('.tab');
    if (!btn) return;
    if (btn.dataset.tab !== 'add') {
      if (state.editingId != null) resetDraft();
      state.editingId = null;
    } else if (state.editingId == null && !state.draft.date) {
      resetDraft();
    }
    setTab(btn.dataset.tab);
  });

  render();
}

if (typeof document !== 'undefined') {
  document.addEventListener('DOMContentLoaded', init);
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { fmtFen: fmtFen, parseAmountToFen: parseAmountToFen, shiftMonth: shiftMonth, monthOf: monthOf, daysInMonth: daysInMonth, groupStats: groupStats, FALLBACK_FIXTURE: FALLBACK_FIXTURE };
}
