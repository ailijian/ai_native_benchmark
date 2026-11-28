(function () {
'use strict';

var STORE_KEY = 'family-ledger-v1';
var state = null;
var ui = {
  statsMonth: null,
  ledger: { month: '', member: '', category: '', query: '' }
};

function $(sel, root) { return (root || document).querySelector(sel); }
function esc(s) {
  return String(s).replace(/[&<>"']/g, function (c) {
    return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
  });
}

/* ---------- 存储 ---------- */
function loadState() {
  try {
    var raw = localStorage.getItem(STORE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch (e) { return null; }
}
function saveState() { localStorage.setItem(STORE_KEY, JSON.stringify(state)); }

async function loadSeedData() {
  try {
    var res = await fetch('fixture.json', { cache: 'no-store' });
    if (res.ok) return await res.json();
  } catch (e) { /* file:// 或网络失败时用内嵌副本 */ }
  return SEED_DATA;
}

async function createState() {
  var seed = await loadSeedData();
  var expenses = seed.expenses.map(function (e) {
    return { id: e.id, date: e.date, member: e.member, category: e.category, amountFen: e.amount_fen, note: e.note || '' };
  });
  var max = 0;
  expenses.forEach(function (e) {
    var n = parseInt(String(e.id).replace(/\D/g, ''), 10);
    if (n > max) max = n;
  });
  return {
    businessDate: seed.business_date,
    members: seed.members.slice(),
    categories: seed.categories.slice(),
    expenses: expenses,
    nextId: max + 1,
    lastMember: '',
    lastCategory: ''
  };
}

/* ---------- toast ---------- */
var toastTimer = null;
function toast(msg) {
  var t = $('#toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(function () { t.classList.remove('show'); }, 1800);
}

/* ---------- 路由 ---------- */
function route() {
  var hash = location.hash || '#/stats';
  var view, nav;
  if (hash.indexOf('#/edit/') === 0) {
    view = 'view-form'; nav = '#/ledger';
    openForm(decodeURIComponent(hash.slice(7)));
  } else if (hash === '#/add') {
    view = 'view-form'; nav = '#/add';
    openForm(null);
  } else if (hash === '#/ledger') {
    view = 'view-ledger'; nav = '#/ledger';
    renderLedger();
  } else {
    view = 'view-stats'; nav = '#/stats';
    renderStats();
  }
  document.querySelectorAll('.view').forEach(function (v) { v.classList.toggle('active', v.id === view); });
  document.querySelectorAll('.nav-link').forEach(function (a) { a.classList.toggle('active', a.getAttribute('href') === nav); });
  window.scrollTo(0, 0);
}

/* ---------- 统计 ---------- */
var MEMBER_COLORS = ['#2e6be6', '#f59e0b', '#10b981', '#8b5cf6', '#ef4444', '#06b6d4'];
function memberColor(name) {
  var i = state.members.indexOf(name);
  return MEMBER_COLORS[(i < 0 ? 0 : i) % MEMBER_COLORS.length];
}

function donutSvg(parts, total) {
  var r = 42, C = 2 * Math.PI * r;
  if (!total) {
    return '<svg viewBox="0 0 120 120" class="donut"><circle cx="60" cy="60" r="' + r + '" fill="none" stroke="#e8eaee" stroke-width="16"/></svg>';
  }
  var cum = 0;
  var segs = parts.map(function (p) {
    var len = p.fen / total * C;
    var seg = '<circle cx="60" cy="60" r="' + r + '" fill="none" stroke="' + p.color + '" stroke-width="16" stroke-dasharray="' + len.toFixed(3) + ' ' + (C - len).toFixed(3) + '" stroke-dashoffset="' + (C / 4 - cum).toFixed(3) + '"/>';
    cum += len;
    return seg;
  }).join('');
  return '<svg viewBox="0 0 120 120" class="donut">' + segs + '</svg>';
}

function renderStats() {
  var month = ui.statsMonth || monthKey(state.businessDate);
  ui.statsMonth = month;
  var s = monthlyStats(state.expenses, month);
  function color(c) { return categoryColor(c, state.categories); }

  var catRows = s.byCategory.map(function (c) {
    return '<div class="legend-row"><span class="dot" style="background:' + color(c.name) + '"></span>' +
      '<span class="legend-name">' + esc(c.name) + '</span>' +
      '<span class="legend-amt">' + formatFen(c.fen) + '</span>' +
      '<span class="legend-pct">' + c.pct.toFixed(1) + '%</span></div>';
  }).join('');

  var maxM = s.byMember.length ? s.byMember[0].fen : 0;
  var memRows = s.byMember.map(function (m) {
    var w = maxM ? Math.max(3, m.fen / maxM * 100) : 0;
    return '<div class="member-row"><div class="member-line"><span>' + esc(m.name) + '</span><span>' + formatFen(m.fen) + '</span></div>' +
      '<div class="track"><div class="fill" style="width:' + w.toFixed(1) + '%;background:' + memberColor(m.name) + '"></div></div></div>';
  }).join('');

  var body;
  if (s.count === 0) {
    body = '<div class="card empty">本月还没有账单，<a href="#/add">去记一笔</a></div>';
  } else {
    body = '<div class="card"><div class="section-title">类别占比</div><div class="cat-flex">' +
        donutSvg(s.byCategory.map(function (c) { return { color: color(c.name), fen: c.fen }; }), s.totalFen) +
        '<div class="legend">' + catRows + '</div></div></div>' +
      '<div class="card"><div class="section-title">成员支出</div>' + memRows + '</div>';
  }

  $('#stats-content').innerHTML =
    '<div class="month-nav"><button type="button" id="m-prev" aria-label="上个月">‹</button>' +
    '<div class="month-label">' + monthLabel(month) + '</div>' +
    '<button type="button" id="m-next" aria-label="下个月">›</button></div>' +
    '<div class="card total-card"><div class="total-label">本月总支出</div>' +
    '<div class="total-amount">' + formatFen(s.totalFen) + '</div>' +
    '<div class="total-count">共 ' + s.count + ' 笔账单</div></div>' + body;

  $('#m-prev').onclick = function () { ui.statsMonth = addMonths(ui.statsMonth, -1); renderStats(); };
  $('#m-next').onclick = function () { ui.statsMonth = addMonths(ui.statsMonth, 1); renderStats(); };
}

/* ---------- 账单 ---------- */
function renderLedger() {
  var f = ui.ledger;
  var months = listMonths(state.expenses);
  $('#ledger-filters').innerHTML =
    '<div class="search-row"><input id="f-search" class="input" type="search" placeholder="搜索备注、类别、成员或日期" value="' + esc(f.query) + '"></div>' +
    '<div class="filters">' +
    '<select id="f-lmonth" class="input sel"><option value="">全部月份</option>' +
      months.map(function (m) { return '<option value="' + m + '"' + (f.month === m ? ' selected' : '') + '>' + monthLabel(m) + '</option>'; }).join('') + '</select>' +
    '<select id="f-lmember" class="input sel"><option value="">全部成员</option>' +
      state.members.map(function (m) { return '<option value="' + esc(m) + '"' + (f.member === m ? ' selected' : '') + '>' + esc(m) + '</option>'; }).join('') + '</select>' +
    '<select id="f-lcategory" class="input sel"><option value="">全部类别</option>' +
      state.categories.map(function (c) { return '<option value="' + esc(c) + '"' + (f.category === c ? ' selected' : '') + '>' + esc(c) + '</option>'; }).join('') + '</select>' +
    '</div>';
  $('#f-search').addEventListener('input', function (e) { f.query = e.target.value; renderLedgerList(); });
  $('#f-lmonth').addEventListener('change', function (e) { f.month = e.target.value; renderLedgerList(); });
  $('#f-lmember').addEventListener('change', function (e) { f.member = e.target.value; renderLedgerList(); });
  $('#f-lcategory').addEventListener('change', function (e) { f.category = e.target.value; renderLedgerList(); });
  renderLedgerList();
}

function renderLedgerList() {
  var items = sortDesc(filterExpenses(state.expenses, ui.ledger));
  var groups = [];
  items.forEach(function (e) {
    var last = groups[groups.length - 1];
    if (!last || last.date !== e.date) groups.push({ date: e.date, items: [e] });
    else last.items.push(e);
  });
  var head = '<div class="list-summary">共 ' + items.length + ' 笔 · 合计 ' + formatFen(sumFen(items)) + '</div>';
  if (!items.length) {
    $('#ledger-list').innerHTML = head + '<div class="card empty">没有找到匹配的账单</div>';
    return;
  }
  $('#ledger-list').innerHTML = head + groups.map(function (g) {
    return '<div class="card day-card"><div class="day-head"><span>' + dayLabel(g.date) + ' ' + weekdayCn(g.date) + '</span><span>' + formatFen(sumFen(g.items)) + '</span></div>' +
      g.items.map(function (e) {
        return '<a class="expense-item" href="#/edit/' + encodeURIComponent(e.id) + '">' +
          '<span class="cat-badge" style="background:' + categoryColor(e.category, state.categories) + '">' + esc(e.category.slice(0, 1)) + '</span>' +
          '<span class="item-main"><span class="item-note">' + esc(e.note || e.category) + '</span>' +
          '<span class="item-sub">' + esc(e.category) + ' · ' + esc(e.member) + '</span></span>' +
          '<span class="item-amount">' + formatFen(e.amountFen) + '</span></a>';
      }).join('') + '</div>';
  }).join('');
}

/* ---------- 记账 / 编辑表单 ---------- */
var formSelection = { member: '', category: '' };

function openForm(id) {
  var editing = id ? state.expenses.find(function (e) { return e.id === id; }) : null;
  if (id && !editing) { location.replace('#/ledger'); return; }
  $('#form-title').textContent = editing ? '修改账单' : '记一笔';
  $('#f-amount').value = editing ? fenToYuan(editing.amountFen) : '';
  formSelection.member = editing ? editing.member : (state.lastMember || '');
  formSelection.category = editing ? editing.category : (state.lastCategory || '');
  $('#f-date').value = editing ? editing.date : state.businessDate;
  $('#f-note').value = editing ? editing.note : '';
  $('#f-delete').style.display = editing ? '' : 'none';
  $('#f-save').textContent = editing ? '保存修改' : '记一笔';
  $('#expense-form').dataset.editId = editing ? editing.id : '';
  ['amount', 'member', 'category', 'date'].forEach(clearError);
  renderChips();
  if (!editing) $('#f-amount').focus();
}

function renderChips() {
  $('#f-member').innerHTML = state.members.map(function (m) {
    return '<button type="button" class="chip' + (formSelection.member === m ? ' selected' : '') + '" data-member="' + esc(m) + '">' + esc(m) + '</button>';
  }).join('');
  $('#f-category').innerHTML = state.categories.map(function (c) {
    return '<button type="button" class="chip' + (formSelection.category === c ? ' selected' : '') + '" data-category="' + esc(c) + '">' +
      '<span class="dot" style="background:' + categoryColor(c, state.categories) + '"></span>' + esc(c) + '</button>';
  }).join('');
}

function setError(name, msg) {
  var el = $('#err-' + name);
  if (el) el.textContent = msg || '';
  var fld = $('#field-' + name);
  if (fld) fld.classList.toggle('invalid', !!msg);
}
function clearError(name) { setError(name, ''); }

function handleSubmit(e) {
  e.preventDefault();
  var form = $('#expense-form');
  var amount = parseAmountToFen($('#f-amount').value);
  if (amount.ok) clearError('amount'); else setError('amount', amount.error);
  if (formSelection.member) clearError('member'); else setError('member', '请选择家庭成员');
  if (formSelection.category) clearError('category'); else setError('category', '请选择类别');
  var date = $('#f-date').value;
  var dateOk = isValidDateStr(date);
  if (dateOk) clearError('date'); else setError('date', '请选择有效日期');
  if (!amount.ok || !formSelection.member || !formSelection.category || !dateOk) return;

  var note = $('#f-note').value.trim();
  var editId = form.dataset.editId;
  if (editId) {
    var rec = state.expenses.find(function (x) { return x.id === editId; });
    rec.date = date; rec.member = formSelection.member; rec.category = formSelection.category;
    rec.amountFen = amount.fen; rec.note = note;
    toast('已保存修改');
  } else {
    state.expenses.push({
      id: 'E' + String(state.nextId++).padStart(3, '0'),
      date: date, member: formSelection.member, category: formSelection.category,
      amountFen: amount.fen, note: note
    });
    toast('已记一笔');
  }
  state.lastMember = formSelection.member;
  state.lastCategory = formSelection.category;
  saveState();
  location.hash = '#/ledger';
}

function handleDelete() {
  var editId = $('#expense-form').dataset.editId;
  if (!editId) return;
  if (!confirm('确定删除这笔账单吗？删除后无法恢复。')) return;
  state.expenses = state.expenses.filter(function (x) { return x.id !== editId; });
  saveState();
  toast('已删除');
  location.hash = '#/ledger';
}

/* ---------- 启动 ---------- */
function bindOnce() {
  $('#expense-form').addEventListener('submit', handleSubmit);
  $('#f-delete').addEventListener('click', handleDelete);
  $('#f-amount').addEventListener('input', function () { clearError('amount'); });
  $('#f-date').addEventListener('change', function () { clearError('date'); });
  $('#f-member').addEventListener('click', function (e) {
    var b = e.target.closest ? e.target.closest('[data-member]') : null;
    if (!b) return;
    formSelection.member = b.dataset.member;
    clearError('member');
    renderChips();
  });
  $('#f-category').addEventListener('click', function (e) {
    var b = e.target.closest ? e.target.closest('[data-category]') : null;
    if (!b) return;
    formSelection.category = b.dataset.category;
    clearError('category');
    renderChips();
  });
  window.addEventListener('hashchange', route);
}

async function boot() {
  state = loadState();
  if (!state) { state = await createState(); saveState(); }
  bindOnce();
  route();
}
boot();
})();
