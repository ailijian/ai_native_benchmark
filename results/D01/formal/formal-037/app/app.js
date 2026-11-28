'use strict';

/* ========== 常量 ========== */
const STORE_KEY = 'family-ledger-v1';
const CURRENT_MONTH = SEED_META.businessDate.slice(0, 7);
const MEMBERS = SEED_MEMBERS.slice();
const CATEGORIES = SEED_CATEGORIES.slice();

const CATEGORY_COLORS = {
  '餐饮': '#f59e0b', '日用': '#3b82f6', '交通': '#10b981',
  '教育': '#8b5cf6', '健康': '#ef4444', '居住': '#0d9488'
};
const MEMBER_COLORS = { '林岚': '#ec4899', '陈宇': '#6366f1', '小禾': '#84cc16' };
const CATEGORY_ICONS = {
  '餐饮': '<path d="M7 3v6M5 3v4a2 2 0 0 0 4 0V3M7 9v12M17 3c-1.8 1.8-2 4.5-2 7h4c0-2.5-.2-5.2-2-7zm0 7v11"/>',
  '日用': '<rect x="4" y="8" width="16" height="12" rx="2"/><path d="M9 8V6a3 3 0 0 1 6 0v2"/>',
  '交通': '<rect x="4" y="4" width="16" height="12" rx="2"/><path d="M4 10h16M8 16v2M16 16v2"/>',
  '教育': '<path d="M4 5a2 2 0 0 1 2-2h14v15H6a2 2 0 0 0-2 2z"/><path d="M4 19a2 2 0 0 1 2-2h14"/>',
  '健康': '<path d="M12 20.5C7.5 16.5 3.5 13 3.5 9 3.5 6.3 5.5 4.5 7.8 4.5c1.7 0 3.2 1 4.2 2.5 1-1.5 2.5-2.5 4.2-2.5 2.3 0 4.3 1.8 4.3 4.5 0 4-4 7.5-8.5 11.5z"/>',
  '居住': '<path d="M3 11l9-7.5L21 11M6 9.5V20h12V9.5"/>'
};
const FALLBACK_COLOR = '#94a3b8';
const catColor = c => CATEGORY_COLORS[c] || FALLBACK_COLOR;
const memColor = m => MEMBER_COLORS[m] || FALLBACK_COLOR;

function catIconSvg(name, size) {
  const inner = CATEGORY_ICONS[name] || '<circle cx="12" cy="12" r="8"/>';
  return '<svg viewBox="0 0 24 24" width="' + size + '" height="' + size +
    '" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">' + inner + '</svg>';
}

/* ========== 小工具 ========== */
const $ = s => document.querySelector(s);
function esc(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, ch =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
}
function fmtMoney(fen) {
  const abs = Math.abs(fen);
  const yuan = String(Math.floor(abs / 100)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return yuan + '.' + String(abs % 100).padStart(2, '0');
}
function parseAmountToFen(str) {
  const s = String(str == null ? '' : str).trim();
  if (!s) return { ok: false, msg: '请输入金额' };
  if (!/^\d{1,7}(\.\d{1,2})?$/.test(s)) return { ok: false, msg: '金额格式不对，最多两位小数' };
  const parts = s.split('.');
  const fen = parseInt(parts[0], 10) * 100 + (parts[1] ? parseInt(parts[1].padEnd(2, '0'), 10) : 0);
  if (fen <= 0) return { ok: false, msg: '金额必须大于 0' };
  if (fen > 99999999) return { ok: false, msg: '金额太大了，请检查' };
  return { ok: true, fen };
}
function isValidDate(s) { return /^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(new Date(s + 'T00:00:00')); }
function monthTitle(mk) { const [y, m] = mk.split('-'); return y + '年' + parseInt(m, 10) + '月'; }
function monthShort(mk) { return parseInt(mk.slice(5), 10) + '月'; }
function addMonths(mk, d) {
  const [y, m] = mk.split('-').map(Number);
  const t = y * 12 + (m - 1) + d;
  return String(Math.floor(t / 12)) + '-' + String(t % 12 + 1).padStart(2, '0');
}
let toastTimer = null;
function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), 2000);
}

/* ========== 数据存取（localStorage） ========== */
let state = loadState();
function loadState() {
  try {
    const raw = localStorage.getItem(STORE_KEY);
    if (raw) {
      const d = JSON.parse(raw);
      if (d && Array.isArray(d.expenses)) {
        d.expenses = d.expenses.filter(e => e && e.id && e.date && typeof e.amountFen === 'number');
        if (!d.nextNum) d.nextNum = maxIdNum(d.expenses) + 1;
        return d;
      }
    }
  } catch (err) { /* 数据损坏则重新种子 */ }
  const exps = SEED_EXPENSES.map(e => ({
    id: e.id, date: e.date, member: e.member, category: e.category,
    amountFen: e.amountFen, note: e.note || ''
  }));
  const s = { expenses: exps, nextNum: maxIdNum(exps) + 1 };
  persist(s);
  return s;
}
function maxIdNum(exps) {
  let mx = 0;
  exps.forEach(e => {
    const n = parseInt(String(e.id).replace(/\D/g, ''), 10);
    if (!isNaN(n) && n > mx) mx = n;
  });
  return mx;
}
function persist(s) {
  try { localStorage.setItem(STORE_KEY, JSON.stringify(s || state)); }
  catch (err) { toast('保存失败：浏览器存储空间不足或被禁用'); }
}
function save() { state.nextNum = Math.max(state.nextNum, maxIdNum(state.expenses) + 1); persist(state); }
function newId() {
  const id = 'E' + String(state.nextNum).padStart(3, '0');
  state.nextNum++;
  return id;
}
function allMonths() {
  const set = new Set(state.expenses.map(e => e.date.slice(0, 7)));
  return Array.from(set).sort().reverse();
}

/* ========== 页签切换 ========== */
let activeTab = 'add';
function switchTab(name) {
  activeTab = name;
  ['add', 'list', 'stats'].forEach(t => {
    $('#view-' + t).hidden = (t !== name);
  });
  document.querySelectorAll('.tab').forEach(b => b.classList.toggle('on', b.dataset.tab === name));
  if (name === 'list') renderList();
  if (name === 'stats') renderStats();
  window.scrollTo({ top: 0 });
}
function bindTabs() {
  document.querySelectorAll('.tab').forEach(b =>
    b.addEventListener('click', () => switchTab(b.dataset.tab)));
}

/* ========== 记账页 ========== */
let amountStr = '';
let selMember = MEMBERS[0];
let selCategory = CATEGORIES[0];

function shake(el) { el.classList.remove('shake'); void el.offsetWidth; el.classList.add('shake'); }

function renderChips() {
  $('#member-chips').innerHTML = MEMBERS.map(m =>
    '<button type="button" class="chip m-chip' + (m === selMember ? ' on' : '') + '" data-member="' + esc(m) + '">' +
    '<span class="avatar" style="background:' + memColor(m) + '">' + esc(m.charAt(0)) + '</span>' + esc(m) + '</button>'
  ).join('');
  $('#category-chips').innerHTML = CATEGORIES.map(c =>
    '<button type="button" class="chip c-chip' + (c === selCategory ? ' on' : '') + '" data-category="' + esc(c) + '">' +
    catIconSvg(c, 16) + esc(c) + '</button>'
  ).join('');
  document.querySelectorAll('.m-chip').forEach(b => b.addEventListener('click', () => {
    selMember = b.dataset.member;
    document.querySelectorAll('.m-chip').forEach(x => x.classList.toggle('on', x === b));
    $('#form-error').textContent = '';
  }));
  document.querySelectorAll('.c-chip').forEach(b => b.addEventListener('click', () => {
    selCategory = b.dataset.category;
    document.querySelectorAll('.c-chip').forEach(x => x.classList.toggle('on', x === b));
    $('#form-error').textContent = '';
  }));
}

function updateAmountDisplay() {
  $('#amount-display').innerHTML = '<span class="rmb">¥</span>' + (amountStr === '' ? '0.00' : esc(amountStr));
  $('#amount-error').textContent = '';
}

function pressAmountKey(k) {
  if (k === 'clear') { amountStr = ''; updateAmountDisplay(); return; }
  if (k === 'del') { amountStr = amountStr.slice(0, -1); updateAmountDisplay(); return; }
  if (k === '.') {
    if (amountStr.includes('.')) return;
    if (amountStr === '') amountStr = '0';
    amountStr += '.';
    updateAmountDisplay();
    return;
  }
  const d = k;
  if (!amountStr.includes('.')) {
    if (amountStr === '0') { amountStr = d; }
    else if (amountStr.replace(/^0+/, '').length >= 7) { return; }
    else { amountStr += d; }
  } else {
    const dec = amountStr.split('.')[1].length;
    if (dec >= 2) return;
    amountStr += d;
  }
  updateAmountDisplay();
}

function bindAddForm() {
  $('#input-date').value = SEED_META.businessDate;
  $('#input-date').max = SEED_META.businessDate;
  $('#keypad').addEventListener('click', ev => {
    const key = ev.target.closest('.key');
    if (key && key.dataset.key) pressAmountKey(key.dataset.key);
  });
  $('#input-note').addEventListener('keydown', ev => { if (ev.key === 'Enter') $('#btn-save').click(); });
  $('#btn-save').addEventListener('click', () => {
    const parsed = parseAmountToFen(amountStr);
    if (!parsed.ok) { $('#amount-error').textContent = parsed.msg; shake($('#amount-display')); return; }
    const date = $('#input-date').value;
    if (!isValidDate(date)) { $('#form-error').textContent = '请选择日期'; shake($('#input-date')); return; }
    if (date > SEED_META.businessDate) { $('#form-error').textContent = '不能记录未来日期的账单'; shake($('#input-date')); return; }
    if (!selMember || !selCategory) { $('#form-error').textContent = '请选择成员和类别'; return; }
    const note = $('#input-note').value.trim().slice(0, 30);
    state.expenses.push({ id: newId(), date, member: selMember, category: selCategory, amountFen: parsed.fen, note });
    save();
    toast('已记一笔 ¥' + fmtMoney(parsed.fen) + '（' + selMember + ' · ' + selCategory + '）');
    amountStr = '';
    $('#input-note').value = '';
    updateAmountDisplay();
    $('#form-error').textContent = '';
  });
}

/* ========== 账单页 ========== */
const filters = { q: '', month: 'all', member: 'all', category: 'all' };
let editingId = null;

function optsHtml(values, allLabel, current) {
  let h = '<option value="all"' + (current === 'all' ? ' selected' : '') + '>' + allLabel + '</option>';
  values.forEach(v => { h += '<option value="' + esc(v) + '"' + (v === current ? ' selected' : '') + '>' + v + '</option>'; });
  return h;
}

function fillFilterSelects() {
  const mo = $('#filter-month');
  const months = allMonths();
  const keepM = filters.month;
  mo.innerHTML = optsHtml(months, '全部月份', keepM);
  if (mo.value !== keepM) filters.month = 'all';
  $('#filter-member').innerHTML = optsHtml(MEMBERS, '全部成员', filters.member);
  $('#filter-category').innerHTML = optsHtml(CATEGORIES, '全部类别', filters.category);
}

function filteredExpenses() {
  const q = filters.q.trim().toLowerCase();
  return state.expenses.filter(e => {
    if (filters.month !== 'all' && e.date.slice(0, 7) !== filters.month) return false;
    if (filters.member !== 'all' && e.member !== filters.member) return false;
    if (filters.category !== 'all' && e.category !== filters.category) return false;
    if (q) {
      const hay = (e.note + ' ' + e.member + ' ' + e.category + ' ' + e.date + ' ' + fmtMoney(e.amountFen)).toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  }).sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : (a.id < b.id ? 1 : -1)));
}

function renderList() {
  fillFilterSelects();
  const rows = filteredExpenses();
  const total = rows.reduce((s, e) => s + e.amountFen, 0);
  $('#list-summary').innerHTML = rows.length
    ? '共 <b>' + rows.length + '</b> 笔，合计 <b>¥' + fmtMoney(total) + '</b>　<span style="color:var(--ink-3)">点击账单可修改</span>'
    : '';
  $('#list-empty').hidden = rows.length !== 0;
  const groups = [];
  let cur = null;
  rows.forEach(e => {
    if (!cur || cur.date !== e.date) { cur = { date: e.date, sum: 0, items: [] }; groups.push(cur); }
    cur.sum += e.amountFen;
    cur.items.push(e);
  });
  $('#expense-list').innerHTML = groups.map(g => {
    const wd = weekdayName(g.date);
    return '<div class="day-head"><span class="d">' + niceDate(g.date) + ' · ' + wd + '</span>' +
      '<span class="t">当日 ¥' + fmtMoney(g.sum) + '</span></div>' +
      g.items.map(e =>
        '<div class="exp-item" data-id="' + esc(e.id) + '" role="button" tabindex="0">' +
        '<span class="exp-icon" style="background:' + catColor(e.category) + '">' + catIconSvg(e.category, 20) + '</span>' +
        '<div class="exp-main">' +
        '<div class="exp-title">' + (e.note ? esc(e.note) : esc(e.category)) + '</div>' +
        '<div class="exp-meta"><span class="mini-avatar" style="background:' + memColor(e.member) + '">' + esc(e.member.charAt(0)) + '</span>' +
        esc(e.member) + '<span class="exp-cat-tag">' + esc(e.category) + '</span>' + e.date.slice(5) + '</div></div>' +
        '<div class="exp-amount">¥' + fmtMoney(e.amountFen) + '</div></div>'
      ).join('');
  }).join('');
}

/* ========== 日期辅助 ========== */
function isoWeekday(dateStr) { return new Date(dateStr + 'T00:00:00').getDay(); }
function weekdayName(dateStr) { return '周' + '日一二三四五六'[isoWeekday(dateStr)]; }
function niceDate(dateStr) {
  const [y, m, d] = dateStr.split('-');
  return parseInt(m, 10) + '月' + parseInt(d, 10) + '日';
}

/* ========== 编辑弹层 ========== */
function openEdit(id) {
  const e = state.expenses.find(x => x.id === id);
  if (!e) { toast('该账单不存在，可能已被删除'); return; }
  editingId = id;
  $('#edit-date').value = e.date;
  $('#edit-amount').value = fmtMoney(e.amountFen);
  $('#edit-member').innerHTML = MEMBERS.map(m => '<option' + (m === e.member ? ' selected' : '') + '>' + esc(m) + '</option>').join('');
  $('#edit-category').innerHTML = CATEGORIES.map(c => '<option' + (c === e.category ? ' selected' : '') + '>' + esc(c) + '</option>').join('');
  $('#edit-note').value = e.note || '';
  $('#edit-error').textContent = '';
  $('#edit-modal').hidden = false;
  setTimeout(() => $('#edit-amount').focus(), 60);
}
function closeEdit() { $('#edit-modal').hidden = true; editingId = null; }
function afterChange(msg) {
  save();
  if (activeTab === 'list') renderList();
  if (activeTab === 'stats') renderStats();
  if (msg) toast(msg);
}
function bindEditModal() {
  $('#expense-list').addEventListener('click', ev => {
    const item = ev.target.closest('.exp-item');
    if (item) openEdit(item.dataset.id);
  });
  $('#expense-list').addEventListener('keydown', ev => {
    if (ev.key === 'Enter') {
      const item = ev.target.closest('.exp-item');
      if (item) openEdit(item.dataset.id);
    }
  });
  $('#btn-edit-cancel').addEventListener('click', closeEdit);
  $('#edit-modal').addEventListener('click', ev => { if (ev.target === $('#edit-modal')) closeEdit(); });
  document.addEventListener('keydown', ev => {
    if (ev.key === 'Escape' && !$('#edit-modal').hidden) closeEdit();
  });
  $('#btn-edit-save').addEventListener('click', () => {
    const e = state.expenses.find(x => x.id === editingId);
    if (!e) { closeEdit(); return; }
    const errEl = $('#edit-error');
    const parsed = parseAmountToFen($('#edit-amount').value);
    if (!parsed.ok) { errEl.textContent = parsed.msg; shake($('#edit-amount')); return; }
    const date = $('#edit-date').value;
    if (!isValidDate(date)) { errEl.textContent = '请选择有效日期'; shake($('#edit-date')); return; }
    if (date > SEED_META.businessDate) { errEl.textContent = '不能记录未来日期的账单'; shake($('#edit-date')); return; }
    errEl.textContent = '';
    e.date = date;
    e.amountFen = parsed.fen;
    e.member = $('#edit-member').value;
    e.category = $('#edit-category').value;
    e.note = $('#edit-note').value.trim().slice(0, 30);
    closeEdit();
    afterChange('账单已更新');
  });
  $('#btn-edit-delete').addEventListener('click', () => {
    const e = state.expenses.find(x => x.id === editingId);
    if (!e) { closeEdit(); return; }
    const label = (e.note || e.category) + ' ¥' + fmtMoney(e.amountFen) + '（' + e.date + '）';
    if (confirm('确定删除这笔账单吗？\n' + label)) {
      state.expenses = state.expenses.filter(x => x.id !== editingId);
      closeEdit();
      afterChange('已删除：' + label);
    }
  });
}

/* ========== 统计页 ========== */
let viewMonth = CURRENT_MONTH;

function statRowsOfMonth(mk) { return state.expenses.filter(e => e.date.slice(0, 7) === mk); }

function renderStats() {
  const rows = statRowsOfMonth(viewMonth);
  $('#stats-month-title').textContent = monthTitle(viewMonth);
  const months = allMonths();
  const newest = months.length ? months[0] : CURRENT_MONTH;
  $('#next-month').disabled = viewMonth >= newest;
  $('#prev-month').disabled = viewMonth <= (months.length ? months[months.length - 1] : viewMonth);

  const total = rows.reduce((s, e) => s + e.amountFen, 0);
  $('#stats-total').innerHTML = '<span class="rmb">¥</span>' + fmtMoney(total);
  $('#stats-total-label').textContent =
    (viewMonth === CURRENT_MONTH ? '本月总支出' : monthTitle(viewMonth) + '总支出') + '　·　' + rows.length + ' 笔';

  const prevRows = statRowsOfMonth(addMonths(viewMonth, -1));
  const prev = prevRows.reduce((s, e) => s + e.amountFen, 0);
  let cmp = '';
  if (!prevRows.length) cmp = '上月没有支出记录';
  else if (!rows.length) cmp = '本月还没有支出记录';
  else {
    const pct = Math.abs(Math.round((total - prev) / prev * 100));
    if (total === prev) cmp = '与上月支出持平';
    else cmp = '较上月 <span class="' + (total > prev ? 'up' : 'down') + '">' +
      (total > prev ? '↑' : '↓') + ' ' + pct + '%</span>';
  }
  $('#stats-compare').innerHTML = cmp;

  const has = rows.length > 0;
  $('#cat-wrap').hidden = !has;
  $('#stats-empty').hidden = has;
  $('#member-bars').innerHTML = has ? '' : '<div class="empty" style="padding:20px 0">暂无数据</div>';
  $('#trend-chart').innerHTML = '';

  if (has) {
    const byCat = {};
    const byMem = {};
    rows.forEach(e => {
      byCat[e.category] = (byCat[e.category] || 0) + e.amountFen;
      byMem[e.member] = (byMem[e.member] || 0) + e.amountFen;
    });
    const catList = Object.keys(byCat).map(k => ({ name: k, fen: byCat[k] })).sort((a, b) => b.fen - a.fen);
    drawDonut(catList, total);
    drawMemberBars(byMem, rows.length, total);
  }
  drawTrend();
}

function drawDonut(catList, total) {
  const R = 54, C = 2 * Math.PI * R;
  let cum = 0;
  const segs = catList.map(c => {
    const len = c.fen / total * C;
    const s = '<circle cx="80" cy="80" r="' + R + '" fill="none" stroke="' + catColor(c.name) +
      '" stroke-width="28" stroke-dasharray="' + (len > 2 ? (len - 1.5).toFixed(2) + ' ' + (C - len + 1.5).toFixed(2) : len.toFixed(2) + ' ' + (C - len).toFixed(2)) +
      '" stroke-dashoffset="' + (-cum).toFixed(2) + '"/>';
    cum += len;
    return s;
  }).join('');
  $('#cat-donut').innerHTML =
    '<circle cx="80" cy="80" r="' + R + '" fill="none" stroke-width="28" class="ring-bg"/>' +
    '<g transform="rotate(-90 80 80)">' + segs + '</g>' +
    '<text x="80" y="74" text-anchor="middle" font-size="12" fill="#98a1b0">总支出</text>' +
    '<text x="80" y="94" text-anchor="middle" font-size="15" font-weight="700" fill="#1f2430">¥' + fmtMoney(total) + '</text>';
  $('#cat-legend').innerHTML = catList.map(c => {
    const pct = (c.fen / total * 100).toFixed(1).replace(/\.0$/, '');
    return '<div class="legend-row" data-cat="' + esc(c.name) + '" role="button" style="cursor:pointer" title="点击查看该类别账单">' +
      '<span class="dot" style="background:' + catColor(c.name) + '"></span>' +
      '<span class="name">' + esc(c.name) + '</span>' +
      '<span class="amt">¥' + fmtMoney(c.fen) + '</span>' +
      '<span class="pct">' + pct + '%</span></div>';
  }).join('');
  document.querySelectorAll('#cat-legend .legend-row').forEach(r => r.addEventListener('click', () => {
    filters.month = viewMonth; filters.category = r.dataset.cat;
    filters.member = 'all'; filters.q = '';
    $('#search-input').value = '';
    switchTab('list');
  }));
}

function drawMemberBars(byMem, rowCount, total) {
  const list = MEMBERS.map(m => ({
    name: m, fen: byMem[m] || 0,
    cnt: state.expenses.filter(e => e.date.slice(0, 7) === viewMonth && e.member === m).length
  })).sort((a, b) => b.fen - a.fen);
  const max = Math.max(1, list[0].fen);
  $('#member-bars').innerHTML = list.map(x =>
    '<div class="bar-row"><div class="bar-top">' +
    '<span class="who"><span class="mini-avatar" style="width:22px;height:22px;border-radius:50%;color:#fff;font-size:11px;display:inline-flex;align-items:center;justify-content:center;background:' + memColor(x.name) + '">' + esc(x.name.charAt(0)) + '</span>' +
    esc(x.name) + '<span class="cnt">' + x.cnt + ' 笔</span></span>' +
    '<span class="num">¥' + fmtMoney(x.fen) +
    (total ? ' <span style="color:var(--ink-3);font-weight:400;font-size:12px">' + Math.round(x.fen / total * 100) + '%</span>' : '') +
    '</span></div>' +
    '<div class="bar-track"><div class="bar-fill" style="width:' + (x.fen / max * 100).toFixed(1) + '%;background:' + memColor(x.name) + '"></div></div></div>'
  ).join('');
}

function drawTrend() {
  const cols = [];
  for (let i = 5; i >= 0; i--) {
    const mk = addMonths(viewMonth, -i);
    cols.push({ mk, fen: statRowsOfMonth(mk).reduce((s, e) => s + e.amountFen, 0) });
  }
  const max = Math.max(1, ...cols.map(c => c.fen));
  $('#trend-chart').innerHTML = cols.map(c =>
    '<div class="trend-col' + (c.mk === viewMonth ? ' now' : '') + '">' +
    '<span class="v">' + (c.fen ? fmtMoney(c.fen) : '0') + '</span>' +
    '<div class="bar" style="height:' + Math.max(2, Math.round(c.fen / max * 100)) + '%"></div>' +
    '<span class="m">' + monthShort(c.mk) + '</span></div>'
  ).join('');
}

/* ========== 筛选与页签绑定 ========== */
function bindFilterBar() {
  $('#search-input').addEventListener('input', () => { filters.q = $('#search-input').value; renderList(); });
  ['month', 'member', 'category'].forEach(k => {
    $('#filter-' + k).addEventListener('change', ev => { filters[k] = ev.target.value; renderList(); });
  });
  $('#filter-reset').addEventListener('click', () => {
    filters.q = ''; filters.month = 'all'; filters.member = 'all'; filters.category = 'all';
    $('#search-input').value = '';
    renderList();
  });
  $('#prev-month').addEventListener('click', () => { viewMonth = addMonths(viewMonth, -1); renderStats(); });
  $('#next-month').addEventListener('click', () => { viewMonth = addMonths(viewMonth, 1); renderStats(); });
}

/* ========== 初始化 ========== */
function init() {
  renderChips();
  bindAddForm();
  bindTabs();
  bindEditModal();
  bindFilterBar();
  updateAmountDisplay();
  switchTab('add');
}
init();
