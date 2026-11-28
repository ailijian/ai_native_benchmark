import { SEED } from './seed.js';

const KEY = 'family-ledger-v1';
const PREF_KEY = 'family-ledger-prefs-v1';

const $ = (s) => document.querySelector(s);
const fmt = new Intl.NumberFormat('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const yuan = (fen) => fmt.format(fen / 100);
const withSign = (fen) => '-' + yuan(fen);

const CAT_COLORS = {
  '餐饮': { c: '#f59e0b', tint: '#fef3c7' },
  '日用': { c: '#0ea5e9', tint: '#e0f2fe' },
  '交通': { c: '#6366f1', tint: '#e0e7ff' },
  '教育': { c: '#ec4899', tint: '#fce7f3' },
  '健康': { c: '#ef4444', tint: '#fee2e2' },
  '居住': { c: '#10b981', tint: '#d1fae5' },
};
const CAT_ICONS = {
  '餐饮': 'M3.6 8.5h11.2a5.6 5.6 0 0 1-11.2 0zM14.8 9.2h2.6a2.4 2.4 0 0 1 0 4.8h-1.4M4.5 3.5v2M8 3.5v2M11.5 3.5v2',
  '日用': 'M4.5 8.5h15l-1.4 11a2 2 0 0 1-2 1.8h-8.2a2 2 0 0 1-2-1.8zM8.5 8.5V6a3.5 3.5 0 0 1 7 0v2.5',
  '交通': 'M4 16.5v-8l2-5h12l2 5v8M4 16.5h16M6.5 16.5v2.5h2.5v-2.5M15 16.5v2.5h2.5v-2.5M4.5 11.5h15',
  '教育': 'M12 4.5L2.8 9 12 13.5 21.2 9zM6.5 11.5v5c0 1.4 2.5 2.8 5.5 2.8s5.5-1.4 5.5-2.8v-5M21.2 9v6',
  '健康': 'M12 20.5S4.2 15.8 4.2 10.2a4.4 4.4 0 0 1 7.8-2.8 4.4 4.4 0 0 1 7.8 2.8c0 5.6-7.8 10.3-7.8 10.3z',
  '居住': 'M4 10.5L12 4l8 6.5M6 9.5v10h12v-10M10 19.5v-5h4v5',
};
const MEMBER_COLORS = ['#0f766e', '#7c3aed', '#ea580c', '#0369a1', '#be185d', '#4d7c0f'];

/* ---------- 存储 ---------- */
function loadStore() {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const d = JSON.parse(raw);
      if (d && d.v === 1 && Array.isArray(d.expenses) && Array.isArray(d.members) && Array.isArray(d.categories)) {
        return d;
      }
    }
  } catch (e) { /* 数据损坏则重建 */ }
  return {
    v: 1,
    business_date: SEED.business_date,
    members: SEED.members.slice(),
    categories: SEED.categories.slice(),
    expenses: SEED.expenses.map((x) => ({ ...x })),
  };
}
function saveStore() {
  try {
    localStorage.setItem(KEY, JSON.stringify(store));
  } catch (e) {
    showToast('保存失败：本地存储空间不足');
  }
}

let store = loadStore();
let prefs = { member: store.members[0], category: store.categories[0] };
try {
  const p = JSON.parse(localStorage.getItem(PREF_KEY) || 'null');
  if (p && typeof p === 'object') prefs = { ...prefs, ...p };
} catch (e) { /* 忽略 */ }
if (!store.members.includes(prefs.member)) prefs.member = store.members[0];
if (!store.categories.includes(prefs.category)) prefs.category = store.categories[0];

function savePrefs() {
  try { localStorage.setItem(PREF_KEY, JSON.stringify(prefs)); } catch (e) { /* 忽略 */ }
}
let idSeq = 0;
function genId() {
  idSeq += 1;
  return 'U' + Date.now().toString(36) + '-' + idSeq.toString(36) + Math.floor(Math.random() * 1e6).toString(36);
}

/* ---------- 日期与金额 ---------- */
const pad2 = (n) => String(n).padStart(2, '0');
function isoOf(d) { return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()); }
function parseISO(s) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return null;
  const [y, m, d] = s.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  if (dt.getFullYear() !== y || dt.getMonth() !== m - 1 || dt.getDate() !== d) return null;
  return dt;
}
function todayISO() {
  try {
    const t = new Date();
    return isoOf(new Date(t.getFullYear(), t.getMonth(), t.getDate()));
  } catch (e) { return store.business_date; }
}
const maxDate = () => (todayISO() < store.business_date ? store.business_date : todayISO());
const minDate = () => { const [y, m, d] = maxDate().split('-').map(Number); return isoOf(new Date(y - 3, m - 1, d)); };

function parseAmount(str) {
  const s = (str || '').trim();
  if (!/^\d{1,8}(\.\d{1,2})?$/.test(s)) return null;
  const n = Math.round(parseFloat(s) * 100);
  if (!Number.isFinite(n) || n <= 0) return null;
  return n;
}

function dateCn(s) {
  const [y, m, d] = s.split('-').map(Number);
  const wk = ['日', '一', '二', '三', '四', '五', '六'][new Date(y, m - 1, d).getDay()];
  return m + '月' + d + '日 周' + wk;
}

/* ---------- 统计 ---------- */
function monthOf(x) { return x.date.slice(0, 7); }
function allMonths() {
  const set = new Set(store.expenses.map(monthOf));
  set.add(store.business_date.slice(0, 7));
  return [...set].sort().reverse();
}
function monthExpenses(ym) { return store.expenses.filter((x) => monthOf(x) === ym); }
function sumOf(list) { return list.reduce((a, x) => a + x.amount_fen, 0); }
function groupBy(list, key) {
  const m = new Map();
  for (const x of list) {
    if (!m.has(x[key])) m.set(x[key], []);
    m.get(x[key]).push(x);
  }
  return m;
}
function memberColor(name) {
  const i = store.members.indexOf(name);
  return MEMBER_COLORS[(i < 0 ? 0 : i) % MEMBER_COLORS.length];
}

/* ---------- 全局状态 ---------- */
const state = {
  tab: 'add',
  reportYM: allMonths()[0],
  filters: { q: '', month: '', member: '', category: '' },
  editingId: null,
  pendingDeleteId: null,
};

/* ---------- 工具 ---------- */
function svgIcon(path, cls) {
  return '<svg class="' + (cls || '') + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="' + path + '"/></svg>';
}
function esc(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
let toastTimer = null;
function showToast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.hidden = true; }, 2200);
}
let undoTimer = null;
let undoData = null;
function showUndo(msg, restore) {
  undoData = restore;
  $('#undo-text').textContent = msg;
  $('#undo-bar').hidden = false;
  clearTimeout(undoTimer);
  undoTimer = setTimeout(hideUndo, 5000);
}
function hideUndo() { $('#undo-bar').hidden = true; undoData = null; }

/* ---------- 标签页 ---------- */
function switchTab(tab) {
  state.tab = tab;
  document.querySelectorAll('.tab').forEach((b) => {
    const on = b.dataset.tab === tab;
    b.classList.toggle('active', on);
    b.setAttribute('aria-selected', on ? 'true' : 'false');
  });
  $('#page-add').hidden = tab !== 'add';
  $('#page-report').hidden = tab !== 'report';
  $('#page-list').hidden = tab !== 'list';
  if (tab === 'report') renderReport();
  if (tab === 'list') renderList();
  window.scrollTo(0, 0);
}

/* ---------- 记账页 ---------- */
function chipsHTML(items, selected, kind) {
  return items.map((name) => {
    const ico = kind === 'cat'
      ? svgIcon(CAT_ICONS[name] || CAT_ICONS['日用'])
      : '<span class="chip-dot" style="background:' + memberColor(name) + '"></span>';
    return '<button type="button" class="chip' + (name === selected ? ' sel' : '') + '" data-val="' + esc(name) + '" role="radio" aria-checked="' + (name === selected) + '">' + ico + esc(name) + '</button>';
  }).join('');
}
function renderAdd() {
  $('#today-label').textContent = '今天 · ' + dateCn(store.business_date);
  $('#category-chips').innerHTML = chipsHTML(store.categories, addSel.category, 'cat');
  $('#member-chips').innerHTML = chipsHTML(store.members, addSel.member, 'member');
  const di = $('#input-date');
  di.min = minDate();
  di.max = maxDate();
  if (!di.value) di.value = maxDate();
  updateSaveBtn();
}
const addSel = { category: prefs.category, member: prefs.member };
function amountInput() { return $('#amount-input').value; }
function amountValid() { return parseAmount(amountInput()) !== null; }
function updateSaveBtn() {
  $('#btn-save').disabled = !amountValid();
  const hint = $('#amount-hint');
  const v = amountInput().trim();
  if (!v) {
    hint.textContent = '输入金额，最多两位小数';
    hint.classList.remove('error');
  } else if (!amountValid()) {
    hint.textContent = '金额格式不对：请输入大于 0 的数字，最多两位小数';
    hint.classList.add('error');
  } else {
    hint.textContent = '';
    hint.classList.remove('error');
  }
}
function validateEntry(data) {
  if (data.amount_fen === null) return '请输入正确的金额（大于 0，最多两位小数）';
  if (!store.categories.includes(data.category)) return '请选择类别';
  if (!store.members.includes(data.member)) return '请选择家庭成员';
  if (!data.date || !parseISO(data.date)) return '请选择有效日期';
  if (data.date > maxDate()) return '日期不能晚于今天（' + maxDate() + '）';
  if (data.date < minDate()) return '只支持记录最近 3 年内的账单';
  if ((data.note || '').length > 30) return '备注最多 30 个字';
  return null;
}
function saveNew() {
  const data = {
    amount_fen: parseAmount(amountInput()),
    category: addSel.category,
    member: addSel.member,
    date: $('#input-date').value,
    note: $('#input-note').value.trim(),
  };
  const err = validateEntry(data);
  if (err) { showToast(err); return; }
  store.expenses.push({ id: genId(), date: data.date, member: data.member, category: data.category, amount_fen: data.amount_fen, note: data.note });
  prefs.category = data.category;
  prefs.member = data.member;
  savePrefs();
  saveStore();
  $('#amount-input').value = '';
  $('#input-note').value = '';
  updateSaveBtn();
  showToast('已记账 ' + withSign(data.amount_fen).replace('-', '-¥') + ' · ' + data.category);
}

/* ---------- 月报页 ---------- */
function renderReport() {
  const ym = state.reportYM;
  const months = allMonths();
  const list = monthExpenses(ym);
  const total = sumOf(list);
  const [y, m] = ym.split('-');
  $('#month-title').textContent = y + '年' + Number(m) + '月';
  $('#btn-prev-month').disabled = months.indexOf(ym) >= months.length - 1;
  $('#btn-next-month').disabled = months.indexOf(ym) <= 0;
  $('#month-total').textContent = '¥' + yuan(total);
  const daySet = new Set(list.map((x) => x.date));
  $('#month-meta').textContent = list.length ? list.length + ' 笔 · ' + daySet.size + ' 天有消费 · 日均 ¥' + yuan(Math.round(total / Math.max(daySet.size, 1))) : '本月还没有记账';

  const byCat = [...groupBy(list, 'category').entries()]
    .map(([k, v]) => ({ key: k, fen: sumOf(v), n: v.length, color: (CAT_COLORS[k] || { c: '#64748b' }).c }))
    .sort((a, b) => b.fen - a.fen);
  const byMem = [...groupBy(list, 'member').entries()]
    .map(([k, v]) => ({ key: k, fen: sumOf(v), n: v.length, color: memberColor(k) }))
    .sort((a, b) => b.fen - a.fen);

  if (!list.length) {
    $('#donut').innerHTML = '';
    $('#cat-legend').innerHTML = '<li class="empty-tip">暂无数据</li>';
    $('#member-stats').innerHTML = '<li class="empty-tip" style="cursor:default">暂无数据</li>';
    $('#cat-bars').innerHTML = '<li class="empty-tip" style="cursor:default">暂无数据</li>';
    return;
  }

  const size = 148, r = 58, cx = size / 2, cy = size / 2, C = 2 * Math.PI * r;
  let acc = 0, segs = '';
  if (byCat.length === 1) {
    segs = '<circle cx="' + cx + '" cy="' + cy + '" r="' + r + '" fill="none" stroke="' + byCat[0].color + '" stroke-width="22"/>';
  } else {
    for (const row of byCat) {
      const len = (row.fen / total) * C;
      segs += '<circle cx="' + cx + '" cy="' + cy + '" r="' + r + '" fill="none" stroke="' + row.color + '" stroke-width="22" stroke-dasharray="' + (len - 1.5).toFixed(2) + ' ' + (C - len + 1.5).toFixed(2) + '" stroke-dashoffset="' + (-acc).toFixed(2) + '"/>';
      acc += len;
    }
  }
  const top = byCat[0];
  $('#donut').innerHTML = '<svg width="' + size + '" height="' + size + '" viewBox="0 0 ' + size + ' ' + size + '" role="img" aria-label="类别占比环形图">' +
    '<g transform="rotate(-90 ' + cx + ' ' + cy + ')">' + segs + '</g>' +
    '<text x="' + cx + '" y="' + (cy - 8) + '" text-anchor="middle" font-size="11" fill="#64748b">' + esc(top.key) + '</text>' +
    '<text x="' + cx + '" y="' + (cy + 12) + '" text-anchor="middle" font-size="15" font-weight="700" fill="#1e293b">' + pctStr(top.fen, total) + '</text></svg>';

  $('#cat-legend').innerHTML = byCat.map((row) =>
    '<li><span class="dot" style="background:' + row.color + '"></span><span class="lg-name">' + esc(row.key) + '</span><span class="lg-pct">' + pctStr(row.fen, total) + '</span></li>').join('');

  const maxMem = byMem[0].fen || 1;
  $('#member-stats').innerHTML = byMem.map((row) =>
    '<li data-member="' + esc(row.key) + '" title="点击查看该成员账单">' +
    '<span class="avatar" style="background:' + row.color + '">' + esc(row.key.slice(0, 1)) + '</span>' +
    '<span class="m-info"><span class="m-top"><span class="m-name">' + esc(row.key) + '</span><span class="m-amt">¥' + yuan(row.fen) + '</span></span>' +
    '<span class="m-sub">' + row.n + ' 笔 · 占 ' + pctStr(row.fen, total) + '</span>' +
    '<span class="m-bar"><i style="width:' + Math.max(4, Math.round(row.fen / maxMem * 100)) + '%;background:' + row.color + '"></i></span></span></li>').join('');

  const maxCat = byCat[0].fen || 1;
  $('#cat-bars').innerHTML = byCat.map((row) =>
    '<li data-category="' + esc(row.key) + '" title="点击查看该类别账单">' +
    '<span class="cb-name">' + esc(row.key) + '</span>' +
    '<span class="cb-bar"><i style="width:' + Math.max(3, Math.round(row.fen / maxCat * 100)) + '%;background:' + row.color + '"></i></span>' +
    '<span class="cb-amt">¥' + yuan(row.fen) + '</span><span class="cb-pct">' + pctStr(row.fen, total) + '</span></li>').join('');
}
function pctStr(fen, total) {
  if (!total) return '0%';
  const p = fen / total * 100;
  if (p >= 99.95) return '100%';
  let s = p.toFixed(1);
  if (s.endsWith('.0')) s = s.slice(0, -2);
  return s + '%';
}

/* ---------- 账单页 ---------- */
function fillSelect(sel, options, value, allLabel) {
  sel.innerHTML = '<option value="">' + allLabel + '</option>' + options.map((o) => '<option value="' + esc(o) + '">' + esc(o) + '</option>').join('');
  sel.value = value || '';
}
function renderListControls() {
  const months = allMonths();
  const mSel = $('#filter-month');
  mSel.innerHTML = '<option value="">全部月份</option>' + months.map((ym) => {
    const [a, b] = ym.split('-');
    return '<option value="' + ym + '">' + a + '年' + Number(b) + '月</option>';
  }).join('');
  if (state.filters.month && !months.includes(state.filters.month)) state.filters.month = '';
  mSel.value = state.filters.month;
  fillSelect($('#filter-member'), store.members, state.filters.member, '全部成员');
  fillSelect($('#filter-category'), store.categories, state.filters.category, '全部类别');
}
function filteredExpenses() {
  const f = state.filters;
  const q = f.q.trim().toLowerCase();
  return store.expenses.filter((x) => {
    if (f.month && monthOf(x) !== f.month) return false;
    if (f.member && x.member !== f.member) return false;
    if (f.category && x.category !== f.category) return false;
    if (q) {
      const hay = [x.note, x.member, x.category, x.date, String(x.amount_fen / 100), yuan(x.amount_fen)].join(' ').toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  }).sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id));
}
function renderList() {
  renderListControls();
  const list = filteredExpenses();
  const total = sumOf(list);
  const f = state.filters;
  const hasFilter = f.month || f.member || f.category || f.q.trim();
  $('#list-summary').textContent = list.length
    ? (hasFilter ? '筛选出 ' : '共 ') + list.length + ' 笔 · 合计 ¥' + yuan(total)
    : '暂无账单';
  const box = $('#expense-list');
  if (!list.length) {
    box.innerHTML = '<div class="list-empty"><span class="le-emoji">' + (hasFilter ? '🔍' : '📒') + '</span>' +
      (hasFilter ? '没有符合条件的账单<br><small>试试调整搜索或筛选</small>' : '还没有账单<br><small>去“记账”页记下第一笔吧</small>') + '</div>';
    return;
  }
  let html = '';
  let lastDate = '';
  for (const x of list) {
    if (x.date !== lastDate) {
      if (lastDate) html += '</div>';
      const dayTotal = sumOf(list.filter((i) => i.date === x.date));
      html += '<div class="date-group"><div class="date-head"><span>' + dateCn(x.date) + '</span><span class="dh-total">¥' + yuan(dayTotal) + '</span></div>';
      lastDate = x.date;
    }
    const cc = CAT_COLORS[x.category] || { c: '#64748b', tint: '#e2e8f0' };
    html += '<button type="button" class="exp-item" data-id="' + x.id + '">' +
      '<span class="exp-ico" style="background:' + cc.c + '">' + svgIcon(CAT_ICONS[x.category] || CAT_ICONS['日用']) + '</span>' +
      '<span class="exp-mid"><span class="exp-note">' + esc(x.note || x.category) + '</span>' +
      '<span class="exp-sub"><span class="tag">' + esc(x.category) + '</span><span>' + esc(x.member) + '</span></span></span>' +
      '<span class="exp-amt">-¥' + yuan(x.amount_fen) + '</span></button>';
  }
  if (lastDate) html += '</div>';
  box.innerHTML = html;
}

/* ---------- 编辑 / 删除 ---------- */
function findExp(id) { return store.expenses.find((x) => x.id === id); }
function openEdit(id) {
  const x = findExp(id);
  if (!x) return;
  state.editingId = id;
  $('#edit-amount').value = String(x.amount_fen / 100);
  $('#edit-date').value = x.date;
  $('#edit-date').min = minDate();
  $('#edit-date').max = maxDate();
  $('#edit-note').value = x.note || '';
  $('#edit-category-chips').innerHTML = chipsHTML(store.categories, x.category, 'cat');
  $('#edit-member-chips').innerHTML = chipsHTML(store.members, x.member, 'member');
  $('#edit-error').textContent = '';
  $('#edit-dialog').showModal();
}
function saveEdit() {
  const x = findExp(state.editingId);
  if (!x) { $('#edit-dialog').close(); return true; }
  const data = {
    amount_fen: parseAmount($('#edit-amount').value),
    category: (document.querySelector('#edit-category-chips .chip.sel') || {}).dataset?.val,
    member: (document.querySelector('#edit-member-chips .chip.sel') || {}).dataset?.val,
    date: $('#edit-date').value,
    note: $('#edit-note').value.trim(),
  };
  const err = validateEntry(data);
  if (err) { $('#edit-error').textContent = err; return false; }
  const oldMonth = monthOf(x);
  Object.assign(x, { date: data.date, member: data.member, category: data.category, amount_fen: data.amount_fen, note: data.note });
  saveStore();
  $('#edit-dialog').close();
  state.reportYM = monthOf(x);
  renderAll();
  const extra = oldMonth !== monthOf(x) ? '（已移至 ' + monthOf(x).replace('-', '年') + '月）' : '';
  showToast('已更新这笔账单' + extra);
  return true;
}
function requestDelete(id) {
  const x = findExp(id);
  if (!x) return;
  state.pendingDeleteId = id;
  $('#confirm-desc').textContent = yuan(x.amount_fen) + ' 元 · ' + x.category + ' · ' + x.member + ' · ' + x.date;
  $('#edit-dialog').close();
  $('#confirm-dialog').showModal();
}
function doDelete() {
  const i = store.expenses.findIndex((x) => x.id === state.pendingDeleteId);
  if (i < 0) return;
  const removed = store.expenses[i];
  store.expenses.splice(i, 1);
  saveStore();
  $('#confirm-dialog').close();
  renderAll();
  showUndo('已删除「' + (removed.note || removed.category) + ' ¥' + yuan(removed.amount_fen) + '」', removed);
}

/* ---------- 重置演示数据 ---------- */
function resetDemo() {
  store.expenses = SEED.expenses.map((x) => ({ ...x }));
  store.members = SEED.members.slice();
  store.categories = SEED.categories.slice();
  state.reportYM = store.business_date.slice(0, 7);
  state.filters = { q: '', month: '', member: '', category: '' };
  $('#input-search').value = '';
  saveStore();
  renderAll();
  showToast('已恢复为初始演示账目（' + store.expenses.length + ' 笔）');
}

/* ---------- 事件绑定 ---------- */
function bindChips(containerSel, onPick) {
  $(containerSel).addEventListener('click', (e) => {
    const chip = e.target.closest('.chip');
    if (!chip) return;
    onPick(chip.dataset.val);
  });
}
function bindEvents() {
  document.querySelectorAll('.tab').forEach((b) => b.addEventListener('click', () => switchTab(b.dataset.tab)));

  $('#amount-input').addEventListener('input', () => {
    let v = $('#amount-input').value.replace(/[^\d.]/g, '');
    const parts = v.split('.');
    if (parts.length > 2) v = parts[0] + '.' + parts.slice(1).join('');
    const p = v.split('.');
    if (p[1] && p[1].length > 2) v = p[0] + '.' + p[1].slice(0, 2);
    $('#amount-input').value = v;
    updateSaveBtn();
  });
  bindChips('#category-chips', (v) => { addSel.category = v; $('#category-chips').innerHTML = chipsHTML(store.categories, v, 'cat'); });
  bindChips('#member-chips', (v) => { addSel.member = v; $('#member-chips').innerHTML = chipsHTML(store.members, v, 'member'); });
  $('#btn-save').addEventListener('click', saveNew);

  $('#btn-prev-month').addEventListener('click', () => {
    const ms = allMonths(); const i = ms.indexOf(state.reportYM);
    if (i < ms.length - 1) { state.reportYM = ms[i + 1]; renderReport(); }
  });
  $('#btn-next-month').addEventListener('click', () => {
    const ms = allMonths(); const i = ms.indexOf(state.reportYM);
    if (i > 0) { state.reportYM = ms[i - 1]; renderReport(); }
  });
  $('#member-stats').addEventListener('click', (e) => {
    const li = e.target.closest('[data-member]');
    if (!li) return;
    state.filters = { q: '', month: state.reportYM, member: li.dataset.member, category: '' };
    switchTab('list');
  });
  $('#cat-bars').addEventListener('click', (e) => {
    const li = e.target.closest('[data-category]');
    if (!li) return;
    state.filters = { q: '', month: state.reportYM, member: '', category: li.dataset.category };
    switchTab('list');
  });
  $('#btn-view-month').addEventListener('click', (e) => {
    e.preventDefault();
    state.filters = { q: '', month: state.reportYM, member: '', category: '' };
    switchTab('list');
  });
  $('#btn-reset-demo').addEventListener('click', (e) => {
    e.preventDefault();
    if (confirm('确定把全部账单恢复为初始演示数据吗？\n你新增或修改过的记录会被覆盖。')) resetDemo();
  });

  $('#input-search').addEventListener('input', (e) => { state.filters.q = e.target.value; renderList(); });
  $('#filter-month').addEventListener('change', (e) => { state.filters.month = e.target.value; renderList(); });
  $('#filter-member').addEventListener('change', (e) => { state.filters.member = e.target.value; renderList(); });
  $('#filter-category').addEventListener('change', (e) => { state.filters.category = e.target.value; renderList(); });
  $('#btn-clear-filters').addEventListener('click', () => {
    state.filters = { q: '', month: '', member: '', category: '' };
    $('#input-search').value = '';
    renderList();
  });
  $('#expense-list').addEventListener('click', (e) => {
    const item = e.target.closest('.exp-item');
    if (item) openEdit(item.dataset.id);
  });

  bindChips('#edit-category-chips', (v) => {
    $('#edit-category-chips').innerHTML = chipsHTML(store.categories, v, 'cat');
  });
  bindChips('#edit-member-chips', (v) => {
    $('#edit-member-chips').innerHTML = chipsHTML(store.members, v, 'member');
  });
  $('#edit-form').addEventListener('submit', (e) => { e.preventDefault(); saveEdit(); });
  $('#btn-edit-delete').addEventListener('click', () => requestDelete(state.editingId));
  $('#btn-confirm-cancel').addEventListener('click', () => $('#confirm-dialog').close());
  $('#btn-confirm-ok').addEventListener('click', doDelete);

  $('#btn-undo').addEventListener('click', () => {
    if (!undoData) return;
    store.expenses.push({ ...undoData });
    saveStore();
    hideUndo();
    renderAll();
    showToast('已恢复这笔账单');
  });
}

/* ---------- 启动 ---------- */
function renderAll() {
  const ms = allMonths();
  if (!ms.includes(state.reportYM)) state.reportYM = ms[0];
  renderAdd();
  if (state.tab === 'report') renderReport();
  if (state.tab === 'list') renderList();
}
bindEvents();
$('#input-date').value = maxDate();
renderAll();
switchTab('add');
