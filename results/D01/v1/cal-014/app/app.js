'use strict';

/* ---------- 初始数据（首次打开时载入） ---------- */
var BUSINESS_DATE = '2026-11-28';
var SEED = {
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

var CAT_COLORS = {
  '餐饮': '#f4795b', '日用': '#4fa3a5', '交通': '#5b84c4',
  '教育': '#9a6fc0', '健康': '#5aa469', '居住': '#e0a13e', '其他': '#90a4ae'
};
var CAT_ICONS = {
  '餐饮': '🍚', '日用': '🧺', '交通': '🚌', '教育': '📚',
  '健康': '💊', '居住': '🏠', '其他': '📌'
};
var MEMBER_COLORS = ['#c2607f', '#4a6fb5', '#3d8f7a', '#b57e4a', '#7a5fb5'];

/* ---------- 纯函数工具 ---------- */
function fmtFen(fen) {
  var neg = fen < 0; fen = Math.abs(fen);
  var yuan = Math.floor(fen / 100);
  var cent = String(fen % 100).padStart(2, '0');
  return (neg ? '-' : '') + '¥' + yuan.toLocaleString('zh-CN') + '.' + cent;
}

function parseAmount(str) {
  str = String(str || '').trim().replace(/^¥/, '');
  if (!str) return { error: '请输入金额' };
  if (!/^\d+(\.\d+)?$/.test(str)) return { error: '请输入有效金额，例如 12.50' };
  var parts = str.split('.');
  if (parts[1] && parts[1].length > 2) return { error: '金额最多保留两位小数' };
  var fen = Math.round(parseFloat(str) * 100);
  if (!isFinite(fen) || fen <= 0) return { error: '金额需大于 0' };
  if (fen > 100000000000) return { error: '金额过大，请检查输入' };
  return { fen: fen };
}

function parseDate(str) {
  if (!str) return { error: '请选择日期' };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(str)) return { error: '日期格式不正确' };
  var d = new Date(str + 'T00:00:00');
  if (isNaN(d.getTime())) return { error: '日期格式不正确' };
  return { date: str };
}

function monthKey(dateStr) { return dateStr.slice(0, 7); }
function monthLabel(mk) {
  var p = mk.split('-');
  return p[0] + '年' + parseInt(p[1], 10) + '月';
}
function dateLabel(dateStr) {
  var p = dateStr.split('-');
  var wk = ['日', '一', '二', '三', '四', '五', '六'][new Date(dateStr + 'T00:00:00').getDay()];
  return parseInt(p[1], 10) + '月' + parseInt(p[2], 10) + '日 · 周' + wk;
}
function catColor(c) { return CAT_COLORS[c] || CAT_COLORS['其他']; }
function catIcon(c) { return CAT_ICONS[c] || CAT_ICONS['其他']; }
function esc(s) {
  return String(s).replace(/[&<>"']/g, function (ch) {
    return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch];
  });
}
function genId() {
  return 'E' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
}

/* ---------- 数据存取 ---------- */
var LS_KEY = 'family-ledger-v1';
var state = { expenses: [], members: [], categories: [] };

function loadState() {
  try {
    var raw = localStorage.getItem(LS_KEY);
    if (raw) {
      var d = JSON.parse(raw);
      if (Array.isArray(d)) {
        state.expenses = d;
        state.members = SEED.members.slice();
        state.categories = SEED.categories.slice();
        syncTaxonomies();
        return;
      }
    }
  } catch (e) { /* 存储不可用时仅用内存 */ }
  state.expenses = SEED.expenses.map(function (e) {
    return { id: e.id, date: e.date, member: e.member, category: e.category, amountFen: e.amount_fen, note: e.note || '' };
  });
  state.members = SEED.members.slice();
  state.categories = SEED.categories.slice();
  saveState();
}
function syncTaxonomies() {
  state.expenses.forEach(function (e) {
    if (e.member && state.members.indexOf(e.member) < 0) state.members.push(e.member);
    if (e.category && state.categories.indexOf(e.category) < 0) state.categories.push(e.category);
  });
}
function saveState() {
  try { localStorage.setItem(LS_KEY, JSON.stringify(state.expenses)); }
  catch (e) { /* 忽略 */ }
}
function persist() { syncTaxonomies(); saveState(); }

function monthList() {
  var set = {};
  state.expenses.forEach(function (e) { set[monthKey(e.date)] = true; });
  set[monthKey(BUSINESS_DATE)] = true;
  return Object.keys(set).sort();
}
function memberColor(name) {
  var i = state.members.indexOf(name);
  return MEMBER_COLORS[(i < 0 ? 0 : i) % MEMBER_COLORS.length];
}
function sumFen(list) { return list.reduce(function (s, e) { return s + e.amountFen; }, 0); }
function expensesOfMonth(mk) {
  return state.expenses.filter(function (e) { return monthKey(e.date) === mk; });
}
function groupSum(list, key) {
  var m = {};
  list.forEach(function (e) { m[e[key]] = (m[e[key]] || 0) + e.amountFen; });
  return m;
}

/* ---------- UI 状态 ---------- */
var ui = {
  tab: 'summary',
  summaryMonth: monthKey(BUSINESS_DATE),
  filter: { month: 'all', member: 'all', category: 'all', q: '' },
  addSel: { member: SEED.members[0], category: SEED.categories[0] },
  editSel: { member: '', category: '' }
};

function $(id) { return document.getElementById(id); }

/* ---------- 通用 chips ---------- */
function renderChips(container, options, selected, onPick) {
  container.innerHTML = '';
  options.forEach(function (opt) {
    var b = document.createElement('button');
    b.type = 'button';
    b.className = 'chip' + (opt === selected ? ' active' : '');
    b.textContent = opt;
    b.addEventListener('click', function () { onPick(opt); });
    container.appendChild(b);
  });
}

/* ---------- 顶部 & Tab ---------- */
function switchTab(tab) {
  ui.tab = tab;
  ['summary', 'ledger', 'add'].forEach(function (t) {
    $('view-' + t).hidden = (t !== tab);
  });
  document.querySelectorAll('.tab').forEach(function (b) {
    b.classList.toggle('active', b.dataset.tab === tab);
  });
  if (tab === 'summary') renderSummary();
  if (tab === 'ledger') renderLedger();
  window.scrollTo(0, 0);
}

/* ---------- 汇总视图 ---------- */
function renderSummary() {
  var months = monthList();
  if (months.indexOf(ui.summaryMonth) < 0) ui.summaryMonth = months[months.length - 1];
  var mk = ui.summaryMonth;
  var idx = months.indexOf(mk);

  $('monthLabel').textContent = monthLabel(mk);
  $('prevMonth').disabled = idx <= 0;
  $('nextMonth').disabled = idx >= months.length - 1;

  var list = expensesOfMonth(mk);
  var total = sumFen(list);
  $('monthTotal').textContent = fmtFen(total);

  var sub = list.length ? '共 ' + list.length + ' 笔记录' : '本月还没有记录';
  var prevIdx = idx - 1;
  if (list.length && prevIdx >= 0) {
    var prevTotal = sumFen(expensesOfMonth(months[prevIdx]));
    if (prevTotal > 0) {
      var diff = total - prevTotal;
      var pct = Math.round(Math.abs(diff) / prevTotal * 100);
      sub += ' · 比' + monthLabel(months[prevIdx]) + (diff > 0 ? '多 ' : diff < 0 ? '少 ' : '持平 ') +
        (diff !== 0 ? fmtFen(Math.abs(diff)) + '（' + pct + '%）' : '');
    }
  }
  $('monthSub').textContent = sub;

  var byCat = groupSum(list, 'category');
  var catEntries = Object.keys(byCat).map(function (k) { return [k, byCat[k]]; })
    .sort(function (a, b) { return b[1] - a[1]; });
  var maxCat = catEntries.length ? catEntries[0][1] : 0;
  $('catBreakdown').innerHTML = catEntries.length ? catEntries.map(function (en) {
    var pct = total ? Math.round(en[1] / total * 100) : 0;
    var w = maxCat ? Math.max(3, Math.round(en[1] / maxCat * 100)) : 0;
    return '<div class="cat-row">' +
      '<span class="cat-name"><span class="cat-dot" style="background:' + catColor(en[0]) + '"></span>' + esc(en[0]) + '</span>' +
      '<span class="cat-bar-track"><span class="cat-bar" style="width:' + w + '%;background:' + catColor(en[0]) + '"></span></span>' +
      '<span class="cat-amount">' + fmtFen(en[1]) + '<span class="cat-pct">' + pct + '%</span></span>' +
      '</div>';
  }).join('') : '<p class="empty" style="padding:16px 0">本月暂无支出</p>';

  var byMem = groupSum(list, 'member');
  var memEntries = Object.keys(byMem).map(function (k) { return [k, byMem[k]]; })
    .sort(function (a, b) { return b[1] - a[1]; });
  var maxMem = memEntries.length ? memEntries[0][1] : 0;
  $('memberBreakdown').innerHTML = memEntries.length ? memEntries.map(function (en) {
    var pct = total ? Math.round(en[1] / total * 100) : 0;
    var w = maxMem ? Math.max(3, Math.round(en[1] / maxMem * 100)) : 0;
    var color = memberColor(en[0]);
    return '<div class="member-row">' +
      '<span class="avatar" style="background:' + color + '">' + esc(en[0].slice(0, 1)) + '</span>' +
      '<span class="member-info"><span class="member-name">' + esc(en[0]) + '</span>' +
      '<span class="member-bar-track"><span class="member-bar" style="width:' + w + '%;background:' + color + '"></span></span></span>' +
      '<span class="member-amount">' + fmtFen(en[1]) + '<span class="member-pct">' + pct + '%</span></span>' +
      '</div>';
  }).join('') : '<p class="empty" style="padding:16px 0">本月暂无支出</p>';
}

/* ---------- 账单视图 ---------- */
function filteredExpenses() {
  var f = ui.filter;
  var q = f.q.trim().toLowerCase();
  return state.expenses.filter(function (e) {
    if (f.month !== 'all' && monthKey(e.date) !== f.month) return false;
    if (f.member !== 'all' && e.member !== f.member) return false;
    if (f.category !== 'all' && e.category !== f.category) return false;
    if (q) {
      var hay = (e.note + ' ' + e.member + ' ' + e.category + ' ' + fmtFen(e.amountFen) + ' ' + (e.amountFen / 100).toFixed(2) + ' ' + e.date).toLowerCase();
      if (hay.indexOf(q) < 0) return false;
    }
    return true;
  }).sort(function (a, b) {
    return a.date < b.date ? 1 : a.date > b.date ? -1 : 0;
  });
}

function renderLedger() {
  var months = monthList();
  var fM = $('fMonth');
  fM.innerHTML = '<option value="all">全部月份</option>' + months.slice().reverse().map(function (mk) {
    return '<option value="' + mk + '">' + monthLabel(mk) + '</option>';
  }).join('');
  fM.value = months.indexOf(ui.filter.month) < 0 ? (ui.filter.month === 'all' ? 'all' : 'all') : ui.filter.month;
  ui.filter.month = fM.value;

  var fC = $('fCategory');
  fC.innerHTML = '<option value="all">全部类别</option>' + state.categories.map(function (c) {
    return '<option value="' + esc(c) + '">' + esc(c) + '</option>';
  }).join('');
  fC.value = state.categories.indexOf(ui.filter.category) < 0 ? 'all' : ui.filter.category;
  ui.filter.category = fC.value;

  renderChips($('fMemberChips'), ['全部'].concat(state.members),
    ui.filter.member === 'all' ? '全部' : ui.filter.member,
    function (opt) { ui.filter.member = opt === '全部' ? 'all' : opt; renderLedger(); });

  var list = filteredExpenses();
  $('ledgerEmpty').hidden = list.length > 0;

  var groups = [];
  var lastDate = null;
  list.forEach(function (e) {
    if (e.date !== lastDate) { groups.push({ date: e.date, items: [] }); lastDate = e.date; }
    groups[groups.length - 1].items.push(e);
  });

  $('ledgerList').innerHTML = groups.map(function (g) {
    var dayTotal = sumFen(g.items);
    return '<div class="day-group">' +
      '<div class="day-head"><span>' + dateLabel(g.date) + '</span><span class="day-total">' + fmtFen(dayTotal) + '</span></div>' +
      '<div class="expense-list">' + g.items.map(function (e) {
        return '<button type="button" class="expense-item" data-id="' + esc(e.id) + '">' +
          '<span class="exp-icon" style="background:' + catColor(e.category) + '22">' + catIcon(e.category) + '</span>' +
          '<span class="exp-main"><span class="exp-note">' + (e.note ? esc(e.note) : esc(e.category)) + '</span>' +
          '<span class="exp-meta">' + esc(e.member) + ' · ' + esc(e.category) + '</span></span>' +
          '<span class="exp-amount">' + fmtFen(e.amountFen) + '</span>' +
          '</button>';
      }).join('') + '</div></div>';
  }).join('');

  $('ledgerList').querySelectorAll('.expense-item').forEach(function (btn) {
    btn.addEventListener('click', function () { openEdit(btn.dataset.id); });
  });
}

/* ---------- 记一笔 ---------- */
function renderAddForm() {
  $('aDate').value = BUSINESS_DATE;
  renderChips($('aMemberChips'), state.members, ui.addSel.member, function (opt) {
    ui.addSel.member = opt; renderAddForm();
  });
  renderChips($('aCategoryChips'), state.categories, ui.addSel.category, function (opt) {
    ui.addSel.category = opt; renderAddForm();
  });
}

function showErr(el, msg) { el.textContent = msg || ''; el.hidden = !msg; }

function submitAdd(ev) {
  ev.preventDefault();
  var amt = parseAmount($('aAmount').value);
  var dt = parseDate($('aDate').value);
  showErr($('aAmountErr'), amt.error);
  showErr($('aDateErr'), dt.error);
  if (amt.error || dt.error) return;

  state.expenses.push({
    id: genId(), date: dt.date, member: ui.addSel.member,
    category: ui.addSel.category, amountFen: amt.fen,
    note: $('aNote').value.trim()
  });
  persist();
  $('aAmount').value = '';
  $('aNote').value = '';
  ui.summaryMonth = monthKey(dt.date);
  toast('已记下 ' + fmtFen(amt.fen));
}

/* ---------- 编辑弹窗 ---------- */
function openEdit(id) {
  var e = state.expenses.find(function (x) { return x.id === id; });
  if (!e) return;
  $('eId').value = e.id;
  $('eAmount').value = (e.amountFen / 100).toFixed(2);
  $('eDate').value = e.date;
  $('eNote').value = e.note || '';
  ui.editSel.member = e.member;
  ui.editSel.category = e.category;
  renderEditChips();
  showErr($('eAmountErr'), '');
  showErr($('eDateErr'), '');
  $('editDialog').showModal();
}
function renderEditChips() {
  renderChips($('eMemberChips'), state.members, ui.editSel.member, function (opt) {
    ui.editSel.member = opt; renderEditChips();
  });
  renderChips($('eCategoryChips'), state.categories, ui.editSel.category, function (opt) {
    ui.editSel.category = opt; renderEditChips();
  });
}
function submitEdit(ev) {
  ev.preventDefault();
  var id = $('eId').value;
  var e = state.expenses.find(function (x) { return x.id === id; });
  if (!e) { $('editDialog').close(); return; }
  var amt = parseAmount($('eAmount').value);
  var dt = parseDate($('eDate').value);
  showErr($('eAmountErr'), amt.error);
  showErr($('eDateErr'), dt.error);
  if (amt.error || dt.error) return;
  e.amountFen = amt.fen;
  e.date = dt.date;
  e.member = ui.editSel.member;
  e.category = ui.editSel.category;
  e.note = $('eNote').value.trim();
  persist();
  $('editDialog').close();
  renderLedger();
  toast('账单已更新');
}
function deleteEdit() {
  var id = $('eId').value;
  if (!confirm('确定删除这笔账单吗？删除后无法恢复。')) return;
  state.expenses = state.expenses.filter(function (x) { return x.id !== id; });
  persist();
  $('editDialog').close();
  renderLedger();
  toast('账单已删除');
}

/* ---------- Toast ---------- */
var toastTimer = null;
function toast(msg) {
  var t = $('toast');
  t.textContent = msg;
  t.hidden = false;
  t.classList.remove('hide');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(function () {
    t.classList.add('hide');
    setTimeout(function () { t.hidden = true; }, 320);
  }, 1800);
}

/* ---------- 初始化 ---------- */
function init() {
  loadState();
  $('headerDate').textContent = BUSINESS_DATE.replace(/-/g, '.') + ' · 数据保存在本机浏览器';

  document.querySelectorAll('.tab').forEach(function (b) {
    b.addEventListener('click', function () { switchTab(b.dataset.tab); });
  });
  $('prevMonth').addEventListener('click', function () {
    var months = monthList();
    var i = months.indexOf(ui.summaryMonth);
    if (i > 0) { ui.summaryMonth = months[i - 1]; renderSummary(); }
  });
  $('nextMonth').addEventListener('click', function () {
    var months = monthList();
    var i = months.indexOf(ui.summaryMonth);
    if (i < months.length - 1) { ui.summaryMonth = months[i + 1]; renderSummary(); }
  });

  $('fMonth').addEventListener('change', function () { ui.filter.month = this.value; renderLedger(); });
  $('fCategory').addEventListener('change', function () { ui.filter.category = this.value; renderLedger(); });
  $('fSearch').addEventListener('input', function () { ui.filter.q = this.value; renderLedger(); });

  $('addForm').addEventListener('submit', submitAdd);
  renderAddForm();

  $('editForm').addEventListener('submit', submitEdit);
  $('eDelete').addEventListener('click', deleteEdit);
  $('eCancel').addEventListener('click', function () { $('editDialog').close(); });

  switchTab('summary');
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { fmtFen: fmtFen, parseAmount: parseAmount, parseDate: parseDate, monthLabel: monthLabel, SEED: SEED };
} else {
  document.addEventListener('DOMContentLoaded', init);
}
