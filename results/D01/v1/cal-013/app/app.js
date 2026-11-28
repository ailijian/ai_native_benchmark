'use strict';

const STORAGE_KEY = 'family-ledger-v1';

const CATEGORY_META = {
  '餐饮': { icon: '🍜', color: '#f97316' },
  '日用': { icon: '🧺', color: '#0ea5e9' },
  '交通': { icon: '🚌', color: '#8b5cf6' },
  '教育': { icon: '📚', color: '#10b981' },
  '健康': { icon: '💊', color: '#ef4444' },
  '居住': { icon: '🏠', color: '#f59e0b' },
};
const FALLBACK_COLORS = ['#64748b', '#0d9488', '#d946ef', '#eab308', '#6366f1'];
const MEMBER_COLORS = ['#ec4899', '#3b82f6', '#22c55e', '#f97316', '#8b5cf6', '#14b8a6'];

function categoryMeta(name) {
  if (CATEGORY_META[name]) return CATEGORY_META[name];
  let hash = 0;
  for (const ch of name) hash = (hash * 31 + ch.codePointAt(0)) % 997;
  return { icon: '🏷️', color: FALLBACK_COLORS[hash % FALLBACK_COLORS.length] };
}
function memberColor(name) {
  const idx = state.members.indexOf(name);
  return MEMBER_COLORS[(idx >= 0 ? idx : 0) % MEMBER_COLORS.length];
}

// ---------- 金额：内部一律用“分”整数运算 ----------
function parseAmountToFen(str) {
  if (typeof str !== 'string') return null;
  str = str.trim();
  if (!/^\d+(\.\d{1,2})?$/.test(str)) return null;
  const parts = str.split('.');
  const yuan = parseInt(parts[0], 10);
  const cents = parseInt((parts[1] || '').padEnd(2, '0').slice(0, 2), 10);
  const fen = yuan * 100 + cents;
  return fen > 0 ? fen : null;
}
function formatYuan(fen) {
  const neg = fen < 0;
  fen = Math.abs(fen);
  const yuan = Math.floor(fen / 100);
  const cents = String(fen % 100).padStart(2, '0');
  return (neg ? '-' : '') + yuan.toLocaleString('zh-CN') + '.' + cents;
}

// ---------- 日期工具 ----------
function todayStr() {
  const d = new Date();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${m}-${day}`;
}
function currentMonthStr() { return todayStr().slice(0, 7); }
function shiftMonth(monthStr, delta) {
  const [y, m] = monthStr.split('-').map(Number);
  const d = new Date(y, m - 1 + delta, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}
function isValidDateStr(s) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const [y, m, d] = s.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  return dt.getFullYear() === y && dt.getMonth() === m - 1 && dt.getDate() === d;
}
function weekdayCn(dateStr) {
  const [y, m, d] = dateStr.split('-').map(Number);
  return '周' + '日一二三四五六'[new Date(y, m - 1, d).getDay()];
}

// ---------- 状态与持久化 ----------
let state = { members: [], categories: [], expenses: [] };

function saveState() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}

function normalizeExpense(e) {
  return {
    id: String(e.id),
    date: e.date,
    member: e.member,
    category: e.category,
    amountFen: Number(e.amount_fen != null ? e.amount_fen : e.amountFen),
    note: e.note || '',
  };
}

function loadFromStorage() {
  const raw = localStorage.getItem(STORAGE_KEY);
  if (!raw) return false;
  try {
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed.expenses)) {
      state = {
        members: parsed.members || [],
        categories: parsed.categories || [],
        expenses: parsed.expenses,
      };
      return true;
    }
  } catch (_) { /* 损坏则重新导入 */ }
  return false;
}

function seedFromFixture(data) {
  state = {
    members: data.members.slice(),
    categories: data.categories.slice(),
    expenses: data.expenses.map(normalizeExpense),
  };
  saveState();
}

function showLoadError(err) {
  document.querySelector('main').innerHTML =
    '<div class="card" style="color:#e5484d">初始数据加载失败：' + err.message +
    '。请确认通过本地服务器（python3 -m http.server）打开页面后刷新重试。</div>';
}

function newId() {
  return 'E' + Date.now().toString(36).toUpperCase() + Math.random().toString(36).slice(2, 6).toUpperCase();
}

// ---------- DOM 快捷 ----------
const $ = (id) => document.getElementById(id);
function el(tag, cls, text) {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (text != null) node.textContent = text;
  return node;
}
function showError(id, msg) {
  const node = $(id);
  if (msg) { node.textContent = msg; node.hidden = false; }
  else { node.hidden = true; }
  return !msg;
}

let toastTimer = null;
function toast(msg) {
  const t = $('toast');
  t.textContent = msg;
  t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.hidden = true; }, 2200);
}

// ---------- 标签页切换 ----------
const views = { add: $('view-add'), records: $('view-records'), stats: $('view-stats') };
let activeView = 'add';

function switchView(name) {
  activeView = name;
  for (const [key, node] of Object.entries(views)) node.hidden = key !== name;
  document.querySelectorAll('.tab').forEach(tab => {
    tab.classList.toggle('active', tab.dataset.view === name);
  });
  if (name === 'records') renderRecords();
  if (name === 'stats') renderStats();
}

// ---------- 选择器（类别 / 成员 chips） ----------
function buildChips(container, items, render, onPick) {
  container.innerHTML = '';
  const nodes = new Map();
  items.forEach(item => {
    const chip = el('button', 'chip');
    chip.type = 'button';
    render(chip, item);
    chip.addEventListener('click', () => {
      nodes.forEach(n => n.classList.remove('selected'));
      chip.classList.add('selected');
      onPick(item);
    });
    nodes.set(item, chip);
    container.appendChild(chip);
  });
  return {
    select(item) {
      nodes.forEach(n => n.classList.remove('selected'));
      const n = nodes.get(item);
      if (n) n.classList.add('selected');
    },
    clear() { nodes.forEach(n => n.classList.remove('selected')); },
  };
}

let addCategoryChips, addMemberChips, editCategoryChips, editMemberChips;

function setupAddForm() {
  addCategoryChips = buildChips($('add-categories'), state.categories,
    (chip, cat) => {
      const meta = categoryMeta(cat);
      chip.textContent = meta.icon + ' ' + cat;
    },
    () => showError('add-category-error', ''));
  addMemberChips = buildChips($('add-members'), state.members,
    (chip, m) => { chip.textContent = m; },
    () => showError('add-member-error', ''));
  $('add-date').value = todayStr();
}

let addSelection = { category: null, member: null };
let editSelection = { category: null, member: null };

// ---------- 表单校验 ----------
function readForm(prefix, selection) {
  let ok = true;
  const amountStr = $(prefix + '-amount').value;
  const amountFen = parseAmountToFen(amountStr);
  if (!amountStr.trim()) ok = showError(prefix + '-amount-error', '请输入金额') && ok;
  else if (!amountFen) ok = showError(prefix + '-amount-error', '金额格式不对：请输入大于 0 的数字，最多两位小数') && ok;
  else showError(prefix + '-amount-error', '');

  if (!selection.category) ok = showError(prefix + '-category-error', '请选择一个类别') && ok;
  else showError(prefix + '-category-error', '');

  if (!selection.member) ok = showError(prefix + '-member-error', '请选择记账的成员') && ok;
  else showError(prefix + '-member-error', '');

  const date = $(prefix + '-date').value;
  if (!isValidDateStr(date)) ok = showError(prefix + '-date-error', '请选择有效的日期') && ok;
  else showError(prefix + '-date-error', '');

  if (!ok) return null;
  return { amountFen, category: selection.category, member: selection.member, date, note: $(prefix + '-note').value.trim() };
}

// ---------- 新增 ----------
function setupAddSubmit() {
  $('add-form').addEventListener('submit', (ev) => {
    ev.preventDefault();
    const data = readForm('add', addSelection);
    if (!data) return;
    state.expenses.push({ id: newId(), ...data });
    saveState();
    toast(`已记下：${data.category} ¥${formatYuan(data.amountFen)}`);
    $('add-form').reset();
    $('add-date').value = todayStr();
    addCategoryChips.clear();
    addMemberChips.clear();
    addSelection = { category: null, member: null };
    $('add-amount').focus();
  });

  addCategoryChips = buildChips($('add-categories'), state.categories,
    (chip, cat) => { chip.textContent = categoryMeta(cat).icon + ' ' + cat; },
    (cat) => { addSelection.category = cat; showError('add-category-error', ''); });
  addMemberChips = buildChips($('add-members'), state.members,
    (chip, m) => { chip.textContent = m; },
    (m) => { addSelection.member = m; showError('add-member-error', ''); });
  $('add-date').value = todayStr();
  $('add-amount').addEventListener('input', () => showError('add-amount-error', ''));
}

// ---------- 账单列表 ----------
function monthOf(dateStr) { return dateStr.slice(0, 7); }

function filteredRecords() {
  const month = $('records-month').value || currentMonthStr();
  const kw = $('records-search').value.trim().toLowerCase();
  let list = state.expenses.filter(e => monthOf(e.date) === month);
  if (kw) {
    list = list.filter(e => {
      const amountStr = formatYuan(e.amountFen).replace(/,/g, '');
      return (e.note && e.note.toLowerCase().includes(kw)) ||
        e.category.toLowerCase().includes(kw) ||
        e.member.toLowerCase().includes(kw) ||
        amountStr.includes(kw) ||
        e.date.includes(kw);
    });
  }
  list.sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id));
  return list;
}

function renderRecords() {
  const list = filteredRecords();
  const container = $('records-list');
  container.innerHTML = '';

  const total = list.reduce((s, e) => s + e.amountFen, 0);
  $('records-count').textContent = `共 ${list.length} 笔`;
  $('records-total').textContent = '¥' + formatYuan(total);
  $('records-empty').hidden = list.length > 0;

  let currentDay = null;
  let dayGroup = null;
  let daySum = 0;
  let daySumNode = null;

  const flushDaySum = () => { if (daySumNode) daySumNode.textContent = '小计 ¥' + formatYuan(daySum); };

  for (const e of list) {
    if (e.date !== currentDay) {
      flushDaySum();
      currentDay = e.date;
      daySum = 0;
      dayGroup = el('div', 'day-group');
      const head = el('div', 'day-head');
      const label = e.date === todayStr() ? '今天' : `${Number(currentDay.slice(5, 7))}月${Number(currentDay.slice(8))}日 · ${weekdayCn(e.date)}`;
      head.appendChild(el('span', null, label));
      daySumNode = el('span');
      head.appendChild(daySumNode);
      dayGroup.appendChild(head);
      container.appendChild(dayGroup);
      const card = el('div', 'day-card');
      dayGroup.appendChild(card);
      dayGroup._card = card;
    }
    daySum += e.amountFen;

    const meta = categoryMeta(e.category);
    const row = el('div', 'record');
    row.setAttribute('role', 'button');
    row.title = '点击修改或删除';

    const icon = el('div', 'record-icon', meta.icon);
    icon.style.background = meta.color + '1a';
    row.appendChild(icon);

    const main = el('div', 'record-main');
    main.appendChild(el('div', 'record-note', e.note || e.category));
    const metaLine = el('div', 'record-meta');
    const dot = el('span', 'member-dot');
    dot.style.background = memberColor(e.member);
    metaLine.appendChild(dot);
    metaLine.appendChild(document.createTextNode(`${e.member} · ${e.category}`));
    main.appendChild(metaLine);
    row.appendChild(main);

    row.appendChild(el('div', 'record-amount', '¥' + formatYuan(e.amountFen)));
    row.addEventListener('click', () => openEditSheet(e.id));
    dayGroup._card.appendChild(row);
  }
  flushDaySum();
}

// ---------- 编辑弹层 ----------
let editingId = null;

function setupEditSheet() {
  editCategoryChips = buildChips($('edit-categories'), state.categories,
    (chip, cat) => { chip.textContent = categoryMeta(cat).icon + ' ' + cat; },
    (cat) => { editSelection.category = cat; showError('edit-category-error', ''); });
  editMemberChips = buildChips($('edit-members'), state.members,
    (chip, m) => { chip.textContent = m; },
    (m) => { editSelection.member = m; showError('edit-member-error', ''); });

  $('edit-amount').addEventListener('input', () => showError('edit-amount-error', ''));
  $('edit-cancel').addEventListener('click', closeEditSheet);
  $('edit-mask').addEventListener('click', (ev) => { if (ev.target === $('edit-mask')) closeEditSheet(); });

  $('edit-delete').addEventListener('click', () => {
    const e = state.expenses.find(x => x.id === editingId);
    if (!e) return;
    if (window.confirm(`确定删除这笔账单吗？\n${e.date} · ${e.member} · ${e.category} ¥${formatYuan(e.amountFen)}`)) {
      state.expenses = state.expenses.filter(x => x.id !== editingId);
      saveState();
      closeEditSheet();
      renderRecords();
      toast('已删除这笔账单');
    }
  });

  $('edit-form').addEventListener('submit', (ev) => {
    ev.preventDefault();
    const data = readForm('edit', editSelection);
    if (!data) return;
    const e = state.expenses.find(x => x.id === editingId);
    if (!e) return;
    Object.assign(e, data);
    saveState();
    closeEditSheet();
    renderRecords();
    toast('修改已保存');
  });
}

function openEditSheet(id) {
  const e = state.expenses.find(x => x.id === id);
  if (!e) return;
  editingId = id;
  $('edit-amount').value = formatYuan(e.amountFen);
  $('edit-date').value = e.date;
  $('edit-note').value = e.note;
  editSelection = { category: e.category, member: e.member };
  editCategoryChips.select(e.category);
  editMemberChips.select(e.member);
  ['edit-amount-error', 'edit-category-error', 'edit-member-error', 'edit-date-error'].forEach(k => showError(k, ''));
  $('edit-mask').hidden = false;
}

function closeEditSheet() {
  editingId = null;
  $('edit-mask').hidden = true;
}

// ---------- 统计 ----------
function monthExpenses(monthStr) {
  return state.expenses.filter(e => monthOf(e.date) === monthStr);
}

function renderStats() {
  const month = $('stats-month').value || currentMonthStr();
  const list = monthExpenses(month);
  const total = list.reduce((s, e) => s + e.amountFen, 0);

  $('stats-total').textContent = '¥' + formatYuan(total);

  const [y, m] = month.split('-').map(Number);
  const prevMonth = shiftMonth(month, -1);
  const prevTotal = monthExpenses(prevMonth).reduce((s, e) => s + e.amountFen, 0);
  const deltaNode = $('stats-delta');
  deltaNode.innerHTML = '';
  if (prevTotal > 0 && total > 0) {
    const diff = total - prevTotal;
    const pct = Math.abs(diff / prevTotal * 100).toFixed(1);
    deltaNode.appendChild(document.createTextNode(`比上月（¥${formatYuan(prevTotal)}）`));
    const span = el('span', diff > 0 ? 'up' : 'down');
    span.textContent = diff > 0 ? `多花 ${pct}%` : (diff < 0 ? `少花 ${pct}%` : '持平');
    deltaNode.appendChild(span);
  } else if (prevTotal === 0 && total > 0) {
    deltaNode.textContent = '上月没有记录，无法对比';
  } else {
    deltaNode.textContent = '本月还没有支出记录';
  }

  // 类别汇总
  const byCat = new Map();
  for (const e of list) byCat.set(e.category, (byCat.get(e.category) || 0) + e.amountFen);
  const catEntries = [...byCat.entries()].sort((a, b) => b[1] - a[1]);

  $('donut-count').textContent = String(catEntries.length);
  renderDonut(catEntries, total);

  const legend = $('category-legend');
  legend.innerHTML = '';
  if (catEntries.length === 0) {
    legend.appendChild(el('li', null, '本月暂无数据'));
  }
  for (const [cat, fen] of catEntries) {
    const meta = categoryMeta(cat);
    const li = el('li');
    const sw = el('span', 'legend-swatch');
    sw.style.background = meta.color;
    li.appendChild(sw);
    li.appendChild(el('span', 'legend-name', `${meta.icon} ${cat}`));
    li.appendChild(el('span', 'legend-pct', total > 0 ? (fen / total * 100).toFixed(1) + '%' : '0%'));
    li.appendChild(el('span', 'legend-amt', '¥' + formatYuan(fen)));
    legend.appendChild(li);
  }

  // 成员汇总
  const byMember = new Map();
  for (const e of list) byMember.set(e.member, (byMember.get(e.member) || 0) + e.amountFen);
  const memberEntries = state.members
    .map(mm => [mm, byMember.get(mm) || 0])
    .filter(([, fen]) => fen > 0)
    .sort((a, b) => b[1] - a[1]);
  const maxFen = memberEntries.length ? memberEntries[0][1] : 0;
  const byCount = new Map();
  for (const e of list) byCount.set(e.member, (byCount.get(e.member) || 0) + 1);

  const bars = $('member-bars');
  bars.innerHTML = '';
  if (memberEntries.length === 0) {
    bars.appendChild(el('div', 'empty-tip', '本月暂无数据'));
  }
  for (const [mm, fen] of memberEntries) {
    const wrap = el('div', 'member-bar');
    const head = el('div', 'member-bar-head');
    const name = el('span');
    const dot = el('span', 'member-dot');
    dot.style.background = memberColor(mm);
    name.appendChild(dot);
    name.appendChild(document.createTextNode(mm));
    head.appendChild(name);
    head.appendChild(el('span', 'amt', '¥' + formatYuan(fen)));
    wrap.appendChild(head);
    const track = el('div', 'member-bar-track');
    const fill = el('div', 'member-bar-fill');
    fill.style.width = maxFen > 0 ? (fen / maxFen * 100).toFixed(1) + '%' : '0%';
    fill.style.background = memberColor(mm);
    track.appendChild(fill);
    wrap.appendChild(track);
    const count = byCount.get(mm) || 0;
    wrap.appendChild(el('div', 'member-bar-sub', `${count} 笔 · 占本月 ${total > 0 ? (fen / total * 100).toFixed(1) : '0.0'}%`));
    bars.appendChild(wrap);
  }
}

function renderDonut(entries, total) {
  const svg = $('donut');
  svg.innerHTML = '';
  if (total <= 0 || entries.length === 0) {
    const c = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
    c.setAttribute('cx', '80'); c.setAttribute('cy', '80'); c.setAttribute('r', '60');
    c.setAttribute('fill', 'none'); c.setAttribute('stroke', '#eef0f5'); c.setAttribute('stroke-width', '24');
    svg.appendChild(c);
    return;
  }
  const r = 60;
  const circ = 2 * Math.PI * r;
  let offset = 0;
  for (const [cat, fen] of entries) {
    const frac = fen / total;
    const seg = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
    seg.setAttribute('cx', '80'); seg.setAttribute('cy', '80'); seg.setAttribute('r', String(r));
    seg.setAttribute('fill', 'none');
    seg.setAttribute('stroke', categoryMeta(cat).color);
    seg.setAttribute('stroke-width', '24');
    const len = frac * circ;
    seg.setAttribute('stroke-dasharray', `${Math.max(len - 1.5, 0.5)} ${circ}`);
    seg.setAttribute('stroke-dashoffset', String(-offset));
    seg.setAttribute('transform', 'rotate(-90 80 80)');
    const title = document.createElementNS('http://www.w3.org/2000/svg', 'title');
    title.textContent = `${cat} ¥${formatYuan(fen)}（${(frac * 100).toFixed(1)}%）`;
    seg.appendChild(title);
    svg.appendChild(seg);
    offset += len;
  }
}

// ---------- 启动 ----------
function init() {
  if (loadFromStorage()) { boot(); return; }
  fetch('fixture.json', { cache: 'no-store' })
    .then(res => {
      if (!res.ok) throw new Error('无法加载初始数据');
      return res.json();
    })
    .then(data => { seedFromFixture(data); boot(); })
    .catch(showLoadError);
}

function boot() {
  $('header-sub').textContent = `${state.members.join('、')} · 共 ${state.expenses.length} 笔记录`;

  $('records-month').value = currentMonthStr();
  $('stats-month').value = currentMonthStr();
  $('records-month').addEventListener('change', renderRecords);
  $('records-search').addEventListener('input', renderRecords);
  $('stats-month').addEventListener('change', renderStats);

  document.querySelectorAll('.tab').forEach(tab => {
    tab.addEventListener('click', () => switchView(tab.dataset.view));
  });

  setupAddSubmit();
  setupEditSheet();
  switchView('add');
}

init();
