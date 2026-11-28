'use strict';

// 首次打开时载入的合成账单（与 fixture.json 一致；离线打开 file:// 时作为内置副本）
const SEED = {
  "business_date": "2026-11-28",
  "currency": "CNY",
  "members": ["林岚", "陈宇", "小禾"],
  "categories": ["餐饮", "日用", "交通", "教育", "健康", "居住"],
  "expenses": [
    { "id": "E001", "date": "2026-10-02", "member": "林岚", "category": "餐饮", "amount_fen": 3250, "note": "早餐" },
    { "id": "E002", "date": "2026-10-04", "member": "陈宇", "category": "日用", "amount_fen": 8620, "note": "家庭日用品" },
    { "id": "E003", "date": "2026-10-05", "member": "小禾", "category": "交通", "amount_fen": 1200, "note": "公交充值" },
    { "id": "E004", "date": "2026-10-08", "member": "小禾", "category": "教育", "amount_fen": 18900, "note": "绘画课程" },
    { "id": "E005", "date": "2026-10-11", "member": "林岚", "category": "健康", "amount_fen": 6850, "note": "门诊" },
    { "id": "E006", "date": "2026-10-12", "member": "陈宇", "category": "居住", "amount_fen": 21680, "note": "水电费" },
    { "id": "E007", "date": "2026-10-15", "member": "陈宇", "category": "餐饮", "amount_fen": 14650, "note": "周末聚餐" },
    { "id": "E008", "date": "2026-10-18", "member": "林岚", "category": "日用", "amount_fen": 4399, "note": "清洁用品" },
    { "id": "E009", "date": "2026-10-21", "member": "陈宇", "category": "交通", "amount_fen": 5600, "note": "加油" },
    { "id": "E010", "date": "2026-10-24", "member": "小禾", "category": "教育", "amount_fen": 3580, "note": "练习册" },
    { "id": "E011", "date": "2026-10-26", "member": "林岚", "category": "餐饮", "amount_fen": 9735, "note": "蔬菜采购" },
    { "id": "E012", "date": "2026-10-30", "member": "陈宇", "category": "居住", "amount_fen": 12000, "note": "网络费" },
    { "id": "E013", "date": "2026-11-01", "member": "林岚", "category": "日用", "amount_fen": 5680, "note": "纸巾补货" },
    { "id": "E014", "date": "2026-11-03", "member": "陈宇", "category": "餐饮", "amount_fen": 4835, "note": "周二晚餐" },
    { "id": "E015", "date": "2026-11-04", "member": "小禾", "category": "交通", "amount_fen": 1800, "note": "交通卡" },
    { "id": "E016", "date": "2026-11-06", "member": "林岚", "category": "健康", "amount_fen": 9750, "note": "配药" },
    { "id": "E017", "date": "2026-11-07", "member": "小禾", "category": "教育", "amount_fen": 26800, "note": "游泳课" },
    { "id": "E018", "date": "2026-11-10", "member": "陈宇", "category": "居住", "amount_fen": 23860, "note": "水电费" },
    { "id": "E019", "date": "2026-11-12", "member": "林岚", "category": "餐饮", "amount_fen": 12345, "note": "家庭买菜" },
    { "id": "E020", "date": "2026-11-15", "member": "陈宇", "category": "交通", "amount_fen": 8800, "note": "加油" },
    { "id": "E021", "date": "2026-11-18", "member": "小禾", "category": "教育", "amount_fen": 6580, "note": "故事书" },
    { "id": "E022", "date": "2026-11-20", "member": "林岚", "category": "日用", "amount_fen": 7450, "note": "厨具" },
    { "id": "E023", "date": "2026-11-23", "member": "陈宇", "category": "餐饮", "amount_fen": 17590, "note": "家庭聚餐" },
    { "id": "E024", "date": "2026-11-26", "member": "林岚", "category": "居住", "amount_fen": 9900, "note": "物业维修" }
  ]
};

const STORE_KEY = 'family-ledger-v1';
const CATEGORY_ICONS = { '餐饮': '🍜', '日用': '🧺', '交通': '🚌', '教育': '📚', '健康': '💊', '居住': '🏠' };
const MEMBER_COLORS = ['#4f7cf6', '#ef8b3d', '#2fa97b', '#a05fd0', '#d05f7a', '#5fa8c9'];

let state = null;
let editingId = null;
let formSel = { member: null, category: null };
let listFilter = { month: 'all', member: 'all', category: 'all', query: '' };
let statsMonth = null;

const $ = (id) => document.getElementById(id);

function esc(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

/* ---------- 金额：一律以整数“分”存储和计算 ---------- */

function parseAmountToFen(input) {
  const s = String(input).trim().replace(/^¥/, '');
  if (!/^\d+(\.\d{1,2})?$/.test(s)) return null;
  const parts = s.split('.');
  const fen = parseInt(parts[0], 10) * 100 + parseInt((parts[1] || '').padEnd(2, '0'), 10);
  if (fen <= 0 || fen > 100000000) return null; // 上限 ¥1,000,000
  return fen;
}

function formatFen(fen) {
  const yuan = Math.floor(fen / 100).toLocaleString('zh-CN');
  return yuan + '.' + String(fen % 100).padStart(2, '0');
}

/* ---------- 日期 ---------- */

function monthOf(dateStr) { return dateStr.slice(0, 7); }

function weekdayOf(dateStr) {
  return '周' + '日一二三四五六'[new Date(dateStr + 'T00:00:00').getDay()];
}

function daysInMonth(monthStr) {
  const p = monthStr.split('-').map(Number);
  return new Date(p[0], p[1], 0).getDate();
}

function formatDateCN(dateStr) {
  const p = dateStr.split('-');
  return Number(p[1]) + '月' + Number(p[2]) + '日';
}

function formatBusinessDate() {
  const p = state.businessDate.split('-');
  return p[0] + '年' + Number(p[1]) + '月' + Number(p[2]) + '日';
}

function monthLabel(m) {
  const p = m.split('-');
  return p[0] + '年' + Number(p[1]) + '月';
}

function uniqueMonths() {
  const s = new Set(state.expenses.map((e) => monthOf(e.date)));
  return Array.from(s).sort().reverse();
}

/* ---------- 本地存储 ---------- */

function saveState() {
  localStorage.setItem(STORE_KEY, JSON.stringify(state));
}

async function initState() {
  const raw = localStorage.getItem(STORE_KEY);
  if (raw) {
    try {
      const parsed = JSON.parse(raw);
      if (parsed && Array.isArray(parsed.expenses)) { state = parsed; return; }
    } catch (e) { /* 数据损坏则重新载入初始账单 */ }
  }
  let data = SEED;
  try {
    const res = await fetch('fixture.json');
    if (res.ok) data = await res.json();
  } catch (e) { /* file:// 打开时使用内置副本 */ }
  state = {
    businessDate: data.business_date,
    members: data.members.slice(),
    categories: data.categories.slice(),
    expenses: data.expenses.map((e) => ({ id: e.id, date: e.date, member: e.member, category: e.category, amount_fen: e.amount_fen, note: e.note || '' }))
  };
  saveState();
}

function newId() {
  let id;
  do {
    id = 'X' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  } while (state.expenses.some((e) => e.id === id));
  return id;
}

/* ---------- 聚合统计 ---------- */

function computeAggregates(expenses) {
  const byCategory = new Map();
  const byMember = new Map();
  const byDay = new Map();
  let total = 0;
  for (const e of expenses) {
    total += e.amount_fen;
    byCategory.set(e.category, (byCategory.get(e.category) || 0) + e.amount_fen);
    byMember.set(e.member, (byMember.get(e.member) || 0) + e.amount_fen);
    byDay.set(e.date, (byDay.get(e.date) || 0) + e.amount_fen);
  }
  return { total, count: expenses.length, byCategory, byMember, byDay };
}

/* ---------- 界面：通用 ---------- */

function toast(msg) {
  const t = $('toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(t._timer);
  t._timer = setTimeout(() => t.classList.remove('show'), 1800);
}

function populateSelect(sel, options, selected) {
  sel.innerHTML = options.map((o) => '<option value="' + esc(o[0]) + '">' + esc(o[1]) + '</option>').join('');
  sel.value = selected;
}

function showFormError(msg) {
  const el = $('form-error');
  el.textContent = msg;
  el.hidden = false;
}

function clearFormError() {
  $('form-error').hidden = true;
}

function switchTab(tab) {
  document.querySelectorAll('.view').forEach((v) => { v.hidden = true; });
  $('view-' + tab).hidden = false;
  document.querySelectorAll('.tab').forEach((b) => b.classList.toggle('active', b.dataset.tab === tab));
  const titles = { add: editingId ? '编辑支出' : '记一笔', list: '账单', stats: '月度统计' };
  $('view-title').textContent = titles[tab];
  $('view-sub').textContent = tab === 'add' && !editingId ? '今天是 ' + formatBusinessDate() : '';
  if (tab === 'list') renderList();
  if (tab === 'stats') renderStats();
  $('app').scrollTo(0, 0);
  window.scrollTo(0, 0);
}

/* ---------- 视图：记一笔 / 编辑 ---------- */

function renderPickers() {
  $('category-picker').innerHTML = state.categories.map((c) =>
    '<button type="button" class="pick cat" data-category="' + esc(c) + '">' +
    '<span class="pick-icon">' + (CATEGORY_ICONS[c] || '🏷️') + '</span>' + esc(c) + '</button>').join('');
  $('member-picker').innerHTML = state.members.map((m, i) =>
    '<button type="button" class="pick member" data-member="' + esc(m) + '" style="--mc:' + MEMBER_COLORS[i % MEMBER_COLORS.length] + '">' + esc(m) + '</button>').join('');
}

function syncPickerSelection() {
  document.querySelectorAll('#category-picker .pick').forEach((b) => b.classList.toggle('selected', b.dataset.category === formSel.category));
  document.querySelectorAll('#member-picker .pick').forEach((b) => b.classList.toggle('selected', b.dataset.member === formSel.member));
}

function updateFormMode() {
  $('save-btn').textContent = editingId ? '保存修改' : '保存';
  $('delete-btn').hidden = !editingId;
}

function resetForm() {
  editingId = null;
  formSel.member = null;
  formSel.category = null;
  $('amount-input').value = '';
  $('date-input').value = state.businessDate;
  $('note-input').value = '';
  syncPickerSelection();
  clearFormError();
  updateFormMode();
}

function openEdit(id) {
  const e = state.expenses.find((x) => x.id === id);
  if (!e) return;
  editingId = id;
  formSel.member = e.member;
  formSel.category = e.category;
  $('amount-input').value = (e.amount_fen / 100).toFixed(2);
  $('date-input').value = e.date;
  $('note-input').value = e.note || '';
  syncPickerSelection();
  clearFormError();
  updateFormMode();
  switchTab('add');
}

function submitForm() {
  const amountRaw = $('amount-input').value;
  const date = $('date-input').value;
  const note = $('note-input').value.trim();
  if (!formSel.category) { showFormError('请选择支出类别'); return; }
  if (!formSel.member) { showFormError('请选择家庭成员'); return; }
  if (!amountRaw.trim()) { showFormError('请输入金额'); return; }
  const fen = parseAmountToFen(amountRaw);
  if (fen === null) { showFormError('金额格式不正确：请输入正数，最多两位小数，例如 36.50'); return; }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) { showFormError('请选择有效日期'); return; }
  if (editingId) {
    const e = state.expenses.find((x) => x.id === editingId);
    if (e) Object.assign(e, { member: formSel.member, category: formSel.category, amount_fen: fen, date, note });
    toast('已保存修改');
  } else {
    state.expenses.push({ id: newId(), date, member: formSel.member, category: formSel.category, amount_fen: fen, note });
    toast('已记一笔');
  }
  saveState();
  resetForm();
  switchTab('list');
}

function deleteEditing() {
  const e = state.expenses.find((x) => x.id === editingId);
  if (!e) return;
  if (!confirm('确定删除这笔支出吗？\n' + formatDateCN(e.date) + ' · ' + e.category + ' · ¥' + formatFen(e.amount_fen))) return;
  state.expenses = state.expenses.filter((x) => x.id !== editingId);
  saveState();
  resetForm();
  toast('已删除');
  switchTab('list');
}

/* ---------- 视图：账单 ---------- */

function renderList() {
  const months = uniqueMonths();
  if (listFilter.month !== 'all' && !months.includes(listFilter.month)) listFilter.month = 'all';
  populateSelect($('filter-month'), [['all', '全部月份']].concat(months.map((m) => [m, monthLabel(m)])), listFilter.month);
  populateSelect($('filter-member'), [['all', '全部成员']].concat(state.members.map((m) => [m, m])), listFilter.member);
  populateSelect($('filter-category'), [['all', '全部类别']].concat(state.categories.map((c) => [c, c])), listFilter.category);

  const q = listFilter.query.trim().toLowerCase();
  const idx = new Map(state.expenses.map((e, i) => [e.id, i]));
  const filtered = state.expenses.filter((e) => {
    if (listFilter.month !== 'all' && monthOf(e.date) !== listFilter.month) return false;
    if (listFilter.member !== 'all' && e.member !== listFilter.member) return false;
    if (listFilter.category !== 'all' && e.category !== listFilter.category) return false;
    if (q && !((e.note || '').toLowerCase().includes(q) || e.category.toLowerCase().includes(q) || e.member.toLowerCase().includes(q))) return false;
    return true;
  }).sort((a, b) => b.date.localeCompare(a.date) || idx.get(b.id) - idx.get(a.id));

  const agg = computeAggregates(filtered);
  $('list-summary').textContent = '共 ' + agg.count + ' 笔 · 合计 ¥' + formatFen(agg.total);

  if (!filtered.length) {
    $('list-container').innerHTML = '<div class="card empty">没有找到匹配的账单<br>换个筛选条件或搜索词试试</div>';
    return;
  }

  let html = '';
  let currentDate = null;
  for (const e of filtered) {
    if (e.date !== currentDate) {
      if (currentDate !== null) html += '</div>';
      currentDate = e.date;
      html += '<div class="day-head"><span>' + formatDateCN(e.date) + ' · ' + weekdayOf(e.date) + '</span><span>¥' + formatFen(agg.byDay.get(e.date)) + '</span></div>';
      html += '<div class="card list-group">';
    }
    html += '<div class="exp-item" data-id="' + esc(e.id) + '" role="button" tabindex="0">' +
      '<span class="exp-icon">' + (CATEGORY_ICONS[e.category] || '🏷️') + '</span>' +
      '<span class="exp-main"><span class="exp-title">' + esc(e.category) + ' · ' + esc(e.member) + '</span>' +
      (e.note ? '<span class="exp-sub">' + esc(e.note) + '</span>' : '') + '</span>' +
      '<span class="exp-amount">¥' + formatFen(e.amount_fen) + '</span>' +
      '<span class="exp-arrow">›</span></div>';
  }
  html += '</div>';
  $('list-container').innerHTML = html;
}

/* ---------- 视图：统计 ---------- */

function barRow(label, color, fen, max, total) {
  const pct = total > 0 ? Math.round(fen / total * 100) : 0;
  const width = max > 0 ? Math.max(fen / max * 100, 2) : 0;
  return '<div class="bar-row">' +
    '<span class="bar-name">' + label + '</span>' +
    '<span class="bar-track"><span class="bar-fill" style="width:' + width.toFixed(1) + '%;background:' + color + '"></span></span>' +
    '<span class="bar-value">¥' + formatFen(fen) + ' · ' + pct + '%</span>' +
    '</div>';
}

function trendSVG(month, byDay) {
  const n = daysInMonth(month);
  const sums = new Array(n).fill(0);
  byDay.forEach((v, d) => { if (monthOf(d) === month) sums[Number(d.slice(8, 10)) - 1] = v; });
  const max = Math.max.apply(null, sums);
  if (max <= 0) return '<p class="empty-inline">该月暂无支出</p>';
  const W = 320, H = 72, step = W / n, bw = Math.max(step * 0.55, 2);
  let bars = '';
  for (let i = 0; i < n; i++) {
    if (!sums[i]) continue;
    const h = Math.max(sums[i] / max * (H - 6), 2);
    const x = i * step + (step - bw) / 2;
    bars += '<rect x="' + x.toFixed(2) + '" y="' + (H - h).toFixed(2) + '" width="' + bw.toFixed(2) + '" height="' + h.toFixed(2) + '" rx="1.5" fill="' + (sums[i] === max ? '#2f7d5d' : '#a9cdbc') + '"/>';
  }
  const mid = Math.ceil(n / 2);
  const axis = '<g font-size="9" fill="#79837c">' +
    '<text x="1" y="' + (H + 12) + '">1日</text>' +
    '<text x="' + (W / 2) + '" y="' + (H + 12) + '" text-anchor="middle">' + mid + '日</text>' +
    '<text x="' + (W - 1) + '" y="' + (H + 12) + '" text-anchor="end">' + n + '日</text></g>';
  return '<svg class="trend" viewBox="0 0 ' + W + ' ' + (H + 16) + '" role="img" aria-label="每日支出趋势">' + bars + axis + '</svg>';
}

function renderStats() {
  const months = uniqueMonths();
  const bm = monthOf(state.businessDate);
  if (!statsMonth || !months.includes(statsMonth)) {
    statsMonth = months.includes(bm) ? bm : (months[0] || bm);
  }
  populateSelect($('stats-month'), months.map((m) => [m, monthLabel(m)]), statsMonth);

  const month = statsMonth;
  const agg = computeAggregates(state.expenses.filter((e) => monthOf(e.date) === month));
  const el = $('stats-content');

  if (!agg.count) {
    el.innerHTML = '<div class="card empty">' + monthLabel(month) + '暂无支出</div>';
    return;
  }

  const businessMonth = month === bm;
  const passedDays = businessMonth ? Number(state.businessDate.slice(8, 10)) : daysInMonth(month);
  const avg = Math.round(agg.total / passedDays);

  const cats = Array.from(agg.byCategory.entries()).sort((a, b) => b[1] - a[1]);
  const maxCat = cats[0][1];
  const members = state.members
    .map((m, i) => ({ name: m, color: MEMBER_COLORS[i % MEMBER_COLORS.length], fen: agg.byMember.get(m) || 0 }))
    .sort((a, b) => b.fen - a.fen);
  const maxMember = Math.max.apply(null, members.map((m) => m.fen).concat([1]));

  const topPct = Math.round(cats[0][1] / agg.total * 100);

  let html = '';
  html += '<div class="stat-cards">' +
    '<div class="card stat-card"><div class="stat-label">' + monthLabel(month) + '支出</div><div class="stat-total">¥' + formatFen(agg.total) + '</div><div class="stat-hint">共 ' + agg.count + ' 笔 · 日均 ¥' + formatFen(avg) + '</div></div>' +
    '</div>';
  html += '<div class="card insight">💡 花得最多的是「' + esc(cats[0][0]) + '」，共 ¥' + formatFen(cats[0][1]) + '，占 ' + topPct + '%</div>';

  html += '<div class="card"><div class="card-title">类别分布</div>';
  for (const c of cats) {
    html += barRow((CATEGORY_ICONS[c[0]] || '🏷️') + ' ' + esc(c[0]), '#2f7d5d', c[1], maxCat, agg.total);
  }
  html += '</div>';

  html += '<div class="card"><div class="card-title">成员支出</div>';
  for (const m of members) {
    html += barRow(esc(m.name), m.color, m.fen, maxMember, agg.total);
  }
  html += '</div>';

  html += '<div class="card"><div class="card-title">每日支出</div>' + trendSVG(month, agg.byDay) + '</div>';
  el.innerHTML = html;
}

/* ---------- 事件绑定与启动 ---------- */

function bindEvents() {
  document.querySelectorAll('.tab').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (btn.dataset.tab === 'add') resetForm();
      switchTab(btn.dataset.tab);
    });
  });

  $('category-picker').addEventListener('click', (ev) => {
    const b = ev.target.closest('[data-category]');
    if (!b) return;
    formSel.category = b.dataset.category;
    syncPickerSelection();
    clearFormError();
  });
  $('member-picker').addEventListener('click', (ev) => {
    const b = ev.target.closest('[data-member]');
    if (!b) return;
    formSel.member = b.dataset.member;
    syncPickerSelection();
    clearFormError();
  });

  $('amount-input').addEventListener('input', clearFormError);
  $('expense-form').addEventListener('submit', (ev) => { ev.preventDefault(); submitForm(); });
  $('delete-btn').addEventListener('click', deleteEditing);

  $('filter-month').addEventListener('change', (e) => { listFilter.month = e.target.value; renderList(); });
  $('filter-member').addEventListener('change', (e) => { listFilter.member = e.target.value; renderList(); });
  $('filter-category').addEventListener('change', (e) => { listFilter.category = e.target.value; renderList(); });
  $('search-input').addEventListener('input', (e) => { listFilter.query = e.target.value; renderList(); });

  $('list-container').addEventListener('click', (ev) => {
    const item = ev.target.closest('.exp-item');
    if (item) openEdit(item.dataset.id);
  });
  $('list-container').addEventListener('keydown', (ev) => {
    if (ev.key !== 'Enter') return;
    const item = ev.target.closest('.exp-item');
    if (item) openEdit(item.dataset.id);
  });

  $('stats-month').addEventListener('change', (e) => { statsMonth = e.target.value; renderStats(); });
}

async function init() {
  await initState();
  bindEvents();
  renderPickers();
  resetForm();
  const h = location.hash.slice(1);
  switchTab(['add', 'list', 'stats'].includes(h) ? h : 'add');
}

document.addEventListener('DOMContentLoaded', init);
