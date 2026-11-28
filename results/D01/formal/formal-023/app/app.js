'use strict';

const STORAGE_KEY = 'family-ledger.v1';
const BUSINESS_TODAY = '2026-11-28';

const CATEGORY_META = {
  '餐饮': { icon: '🍜', color: '#e8734a' },
  '日用': { icon: '🧺', color: '#7a9cc6' },
  '交通': { icon: '🚌', color: '#4fae9d' },
  '教育': { icon: '📚', color: '#c9a227' },
  '健康': { icon: '💊', color: '#d96a94' },
  '居住': { icon: '🏠', color: '#8a7fc7' },
};
const FALLBACK_COLOR = '#9aa0a6';

let expenses = [];
let members = [];
let categories = [];

let editId = null;
let selectedCategory = null;
let selectedMember = null;
let listMonth = null; // null = 全部
let searchQuery = '';
let statsMonth = null; // 'YYYY-MM'
let currentView = 'form';

const $ = (id) => document.getElementById(id);

function esc(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[c]));
}

function fmtFen(fen) {
  const yuan = Math.trunc(Math.abs(fen) / 100);
  const cents = String(Math.abs(fen) % 100).padStart(2, '0');
  return yuan.toLocaleString('zh-CN') + '.' + cents;
}

function parseAmountFen(text) {
  const t = String(text).trim();
  if (!/^\d+(\.\d{1,2})?$/.test(t)) return null;
  const fen = Math.round(parseFloat(t) * 100);
  if (fen <= 0 || fen > 100000000000) return null;
  return fen;
}

function parseDate(text) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return null;
  const [y, m, d] = text.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  if (dt.getFullYear() !== y || dt.getMonth() !== m - 1 || dt.getDate() !== d) return null;
  if (y < 2000 || y > 2100) return null;
  return text;
}

function monthOf(dateStr) { return dateStr.slice(0, 7); }

function monthLabel(ym) {
  const [y, m] = ym.split('-');
  return y + ' 年 ' + Number(m) + ' 月';
}

function shiftMonth(ym, delta) {
  const [y, m] = ym.split('-').map(Number);
  const dt = new Date(y, m - 1 + delta, 1);
  return dt.getFullYear() + '-' + String(dt.getMonth() + 1).padStart(2, '0');
}

function save() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify({ expenses, members, categories }));
}

function genId() {
  return 'E' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
}

let toastTimer = null;
function toast(msg) {
  const el = $('toast');
  el.textContent = msg;
  el.classList.remove('hidden');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.add('hidden'), 1800);
}

function catMeta(cat) {
  return CATEGORY_META[cat] || { icon: '🏷️', color: FALLBACK_COLOR };
}

/* ---------- 数据加载 ---------- */

async function loadData() {
  const saved = localStorage.getItem(STORAGE_KEY);
  if (saved) {
    try {
      const data = JSON.parse(saved);
      if (Array.isArray(data.expenses)) {
        expenses = data.expenses;
        members = data.members || [];
        categories = data.categories || [];
        return;
      }
    } catch (e) { /* 损坏则重新播种 */ }
  }
  let fx = null;
  try {
    const res = await fetch('fixture.json');
    if (res.ok) fx = await res.json();
  } catch (e) { /* file:// 等环境下 fetch 不可用 */ }
  if (!fx) fx = window.FIXTURE_FALLBACK;
  if (!fx || !Array.isArray(fx.expenses)) throw new Error('no seed data');
  members = fx.members;
  categories = fx.categories;
  expenses = fx.expenses.map((e) => ({
    id: e.id,
    date: e.date,
    member: e.member,
    category: e.category,
    amountFen: e.amount_fen,
    note: e.note || '',
  }));
  save();
}

/* ---------- 页签切换 ---------- */

const VIEW_TITLES = {
  form: ['记一笔', '今天花了多少钱？随手记下来'],
  list: ['账单', '点击任意一笔可以修改或删除'],
  stats: ['统计', '月底一眼看懂钱花在哪'],
};

function switchView(name) {
  currentView = name;
  ['form', 'list', 'stats'].forEach((v) => {
    $('view-' + v).classList.toggle('hidden', v !== name);
  });
  document.querySelectorAll('.tab').forEach((t) => {
    t.classList.toggle('active', t.dataset.view === name);
  });
  const editing = Boolean(editId) && name === 'form';
  const [title, sub] = VIEW_TITLES[name];
  $('pageTitle').textContent = editing ? '修改账单' : title;
  $('pageSubtitle').textContent = editing ? '改好后点保存，或删除这笔记录' : sub;
  if (name === 'list') renderList();
  if (name === 'stats') renderStats();
}

/* ---------- 记一笔 / 修改 ---------- */

function renderChips() {
  $('categoryChips').innerHTML = categories.map((c) => {
    const m = catMeta(c);
    return '<button type="button" class="chip' + (c === selectedCategory ? ' active' : '') + '" data-cat="' + esc(c) + '">' + m.icon + ' ' + esc(c) + '</button>';
  }).join('');
  $('memberChips').innerHTML = members.map((p) =>
    '<button type="button" class="chip' + (p === selectedMember ? ' active' : '') + '" data-member="' + esc(p) + '">' + esc(p) + '</button>'
  ).join('');
}

function clearErrors() {
  ['amountError', 'categoryError', 'dateError', 'noteError'].forEach((id) => { $(id).textContent = ''; });
  $('amountInput').classList.remove('invalid');
  $('dateInput').classList.remove('invalid');
}

function resetForm() {
  editId = null;
  selectedCategory = categories[0] || null;
  selectedMember = members[0] || null;
  $('amountInput').value = '';
  $('noteInput').value = '';
  $('dateInput').value = BUSINESS_TODAY;
  $('saveBtn').textContent = '保存这笔支出';
  $('editActions').classList.add('hidden');
  clearErrors();
  renderChips();
}

function fillFormForEdit(exp) {
  editId = exp.id;
  selectedCategory = exp.category;
  selectedMember = exp.member;
  $('amountInput').value = (exp.amountFen / 100).toFixed(2).replace(/\.00$/, '');
  $('noteInput').value = exp.note || '';
  $('dateInput').value = exp.date;
  $('saveBtn').textContent = '保存修改';
  $('editActions').classList.remove('hidden');
  clearErrors();
  renderChips();
  switchView('form');
  window.scrollTo({ top: 0 });
}

function handleSave() {
  clearErrors();
  let ok = true;
  const amountText = $('amountInput').value.trim();
  const amountFen = parseAmountFen(amountText);
  if (!amountText) {
    $('amountError').textContent = '请输入金额';
    $('amountInput').classList.add('invalid');
    ok = false;
  } else if (amountFen === null) {
    $('amountError').textContent = '金额格式不对，请输入大于 0 的数字，最多两位小数（如 36.50）';
    $('amountInput').classList.add('invalid');
    ok = false;
  }
  if (!selectedCategory) {
    $('categoryError').textContent = '请选择一个分类';
    ok = false;
  }
  const date = parseDate($('dateInput').value);
  if (!date) {
    $('dateError').textContent = '请选择有效日期';
    $('dateInput').classList.add('invalid');
    ok = false;
  }
  const member = selectedMember || members[0];
  const note = $('noteInput').value.trim();
  if (!ok) return;

  if (editId) {
    const exp = expenses.find((e) => e.id === editId);
    if (exp) {
      Object.assign(exp, { amountFen, category: selectedCategory, member, date, note });
      save();
      toast('已修改：¥' + fmtFen(amountFen));
    }
    resetForm();
    switchView('list');
  } else {
    expenses.push({ id: genId(), date, member, category: selectedCategory, amountFen, note });
    save();
    toast('已记下：¥' + fmtFen(amountFen));
    const keepCat = selectedCategory, keepMember = member;
    resetForm();
    selectedCategory = keepCat;
    selectedMember = keepMember;
    renderChips();
    $('amountInput').focus();
  }
}

function handleDelete() {
  const exp = expenses.find((e) => e.id === editId);
  if (!exp) return;
  if (!confirm('确定删除这笔账单吗？\n' + exp.date + ' ' + exp.category + ' ¥' + fmtFen(exp.amountFen))) return;
  expenses = expenses.filter((e) => e.id !== editId);
  save();
  resetForm();
  switchView('list');
  toast('已删除这笔账单');
}

/* ---------- 账单列表 ---------- */

function allMonths() {
  const set = new Set(expenses.map((e) => monthOf(e.date)));
  return Array.from(set).sort().reverse();
}

function renderMonthSelect() {
  const months = allMonths();
  if (listMonth && !months.includes(listMonth)) listMonth = null;
  $('listMonthSelect').innerHTML =
    '<option value="">全部月份</option>' +
    months.map((m) => '<option value="' + m + '"' + (m === listMonth ? ' selected' : '') + '>' + monthLabel(m) + '</option>').join('');
}

function filteredExpenses() {
  const q = searchQuery.trim().toLowerCase();
  return expenses
    .filter((e) => !listMonth || monthOf(e.date) === listMonth)
    .filter((e) => !q || (e.note || '').toLowerCase().includes(q) || e.member.toLowerCase().includes(q) || e.category.toLowerCase().includes(q))
    .sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id));
}

function weekdayCN(dateStr) {
  const [y, m, d] = dateStr.split('-').map(Number);
  return '周' + '日一二三四五六'[new Date(y, m - 1, d).getDay()];
}

function renderList() {
  renderMonthSelect();
  const items = filteredExpenses();
  $('listEmpty').classList.toggle('hidden', items.length > 0);
  const total = items.reduce((s, e) => s + e.amountFen, 0);
  $('listSummary').textContent = items.length
    ? '共 ' + items.length + ' 笔，合计 ¥' + fmtFen(total)
    : '';

  const groups = [];
  let lastDate = null;
  for (const e of items) {
    if (e.date !== lastDate) { groups.push({ date: e.date, items: [] }); lastDate = e.date; }
    groups[groups.length - 1].items.push(e);
  }

  $('listContainer').innerHTML = groups.map((g) => {
    const dayTotal = g.items.reduce((s, e) => s + e.amountFen, 0);
    const title = g.date + ' ' + weekdayCN(g.date);
    return '<div class="day-group-title"><span>' + title + '</span><span>¥' + fmtFen(dayTotal) + '</span></div>' +
      g.items.map((e) => {
        const m = catMeta(e.category);
        return '<div class="expense-item" data-id="' + esc(e.id) + '" role="button" tabindex="0">' +
          '<div class="expense-icon" style="background:' + m.color + '1f">' + m.icon + '</div>' +
          '<div class="expense-main">' +
            '<div class="expense-note">' + (e.note ? esc(e.note) : esc(e.category)) + '</div>' +
            '<div class="expense-meta">' + esc(e.category) + ' · ' + esc(e.member) + '</div>' +
          '</div>' +
          '<div class="expense-amount">-¥' + fmtFen(e.amountFen) + '</div>' +
        '</div>';
      }).join('');
  }).join('');
}

function openEditById(id) {
  const exp = expenses.find((e) => e.id === id);
  if (exp) fillFormForEdit(exp);
}

/* ---------- 统计 ---------- */

function statBars(container, entries, total, colorOf) {
  if (!entries.length) {
    container.innerHTML = '<p class="empty-hint">本月还没有记录</p>';
    return;
  }
  const max = entries[0].value;
  container.innerHTML = entries.map((en) => {
    const pct = total > 0 ? Math.round((en.value / total) * 100) : 0;
    const width = max > 0 ? Math.max(4, Math.round((en.value / max) * 100)) : 0;
    return '<div class="stat-row">' +
      '<div class="stat-head"><span class="name">' + en.label + '</span>' +
      '<span class="val"><b>¥' + fmtFen(en.value) + '</b> · ' + pct + '%</span></div>' +
      '<div class="stat-bar"><div class="stat-bar-fill" style="width:' + width + '%;background:' + colorOf(en) + '"></div></div>' +
    '</div>';
  }).join('');
}

function renderStats() {
  if (!statsMonth) statsMonth = monthOf(BUSINESS_TODAY);
  const months = allMonths().sort();
  $('prevMonthBtn').disabled = months.length > 0 && statsMonth <= months[0];
  $('nextMonthBtn').disabled = months.length > 0 && statsMonth >= months[months.length - 1];
  $('statsMonthLabel').textContent = monthLabel(statsMonth);

  const monthItems = expenses.filter((e) => monthOf(e.date) === statsMonth);
  const total = monthItems.reduce((s, e) => s + e.amountFen, 0);
  const days = new Set(monthItems.map((e) => e.date)).size;

  $('totalCard').innerHTML = monthItems.length
    ? '<div class="total-label">本月总支出</div>' +
      '<div class="total-value">¥' + fmtFen(total) + '</div>' +
      '<div class="total-sub"><span>共 <b>' + monthItems.length + '</b> 笔</span>' +
      '<span>记账 <b>' + days + '</b> 天</span>' +
      '<span>笔均 <b>¥' + fmtFen(Math.round(total / monthItems.length)) + '</b></span></div>'
    : '<div class="total-label">本月总支出</div><div class="total-value">¥0.00</div>' +
      '<div class="total-sub"><span>这个月还没有记录，去「记一笔」添加吧</span></div>';

  const sumBy = (keyFn) => {
    const map = new Map();
    for (const e of monthItems) {
      const k = keyFn(e);
      map.set(k, (map.get(k) || 0) + e.amountFen);
    }
    return Array.from(map, ([label, value]) => ({ label, value })).sort((a, b) => b.value - a.value);
  };

  statBars($('categoryStats'), sumBy((e) => e.category), total,
    (en) => catMeta(en.label).color);
  statBars($('memberStats'), sumBy((e) => e.member), total,
    () => 'var(--accent)');

  // 近 6 个月趋势（以当前统计月为终点）
  const trendMonths = [];
  for (let i = 5; i >= 0; i--) trendMonths.push(shiftMonth(statsMonth, -i));
  const trendTotals = trendMonths.map((m) =>
    expenses.filter((e) => monthOf(e.date) === m).reduce((s, e) => s + e.amountFen, 0));
  const maxT = Math.max(...trendTotals, 1);
  $('trendChart').innerHTML = trendMonths.map((m, i) => {
    const h = Math.max(3, Math.round((trendTotals[i] / maxT) * 92));
    const [y, mo] = m.split('-');
    return '<div class="trend-col' + (m === statsMonth ? ' current' : '') + '">' +
      '<div class="trend-amount">' + (trendTotals[i] ? '¥' + fmtFen(trendTotals[i]) : '') + '</div>' +
      '<div class="trend-bar" style="height:' + h + 'px"></div>' +
      '<div class="trend-label">' + (Number(mo) === 1 || i === 5 ? y + '/' : '') + Number(mo) + '月</div>' +
    '</div>';
  }).join('');
}

/* ---------- 事件绑定 ---------- */

function bindEvents() {
  document.querySelectorAll('.tab').forEach((t) => {
    t.addEventListener('click', () => switchView(t.dataset.view));
  });

  $('categoryChips').addEventListener('click', (ev) => {
    const btn = ev.target.closest('[data-cat]');
    if (!btn) return;
    selectedCategory = btn.dataset.cat;
    $('categoryError').textContent = '';
    renderChips();
  });
  $('memberChips').addEventListener('click', (ev) => {
    const btn = ev.target.closest('[data-member]');
    if (!btn) return;
    selectedMember = btn.dataset.member;
    renderChips();
  });

  $('saveBtn').addEventListener('click', handleSave);
  $('deleteBtn').addEventListener('click', handleDelete);
  $('cancelEditBtn').addEventListener('click', () => { resetForm(); switchView('list'); });
  $('amountInput').addEventListener('keydown', (ev) => { if (ev.key === 'Enter') handleSave(); });
  $('noteInput').addEventListener('keydown', (ev) => { if (ev.key === 'Enter') handleSave(); });

  $('listMonthSelect').addEventListener('change', (ev) => {
    listMonth = ev.target.value || null;
    renderList();
  });
  $('searchInput').addEventListener('input', (ev) => {
    searchQuery = ev.target.value;
    renderList();
  });
  $('listContainer').addEventListener('click', (ev) => {
    const item = ev.target.closest('.expense-item');
    if (item) openEditById(item.dataset.id);
  });
  $('listContainer').addEventListener('keydown', (ev) => {
    if (ev.key !== 'Enter') return;
    const item = ev.target.closest('.expense-item');
    if (item) openEditById(item.dataset.id);
  });

  $('prevMonthBtn').addEventListener('click', () => { statsMonth = shiftMonth(statsMonth, -1); renderStats(); });
  $('nextMonthBtn').addEventListener('click', () => { statsMonth = shiftMonth(statsMonth, 1); renderStats(); });
}

async function init() {
  try {
    await loadData();
  } catch (e) {
    document.querySelector('main').innerHTML =
      '<div class="card"><p>初始账单数据（fixture.json）加载失败，请通过本地服务器打开页面。</p></div>';
    return;
  }
  bindEvents();
  resetForm();
  switchView('form');
}

init();
