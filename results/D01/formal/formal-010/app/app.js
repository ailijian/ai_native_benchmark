'use strict';

const STORAGE_KEY = 'family-ledger-v1';
const WEEKDAYS = ['周日','周一','周二','周三','周四','周五','周六'];
const CATEGORY_META = {
  '餐饮': { icon: '🍜', color: '#f97366' },
  '日用': { icon: '🧺', color: '#14b8a6' },
  '交通': { icon: '🚌', color: '#3b82f6' },
  '教育': { icon: '📚', color: '#8b5cf6' },
  '健康': { icon: '💊', color: '#ef4444' },
  '居住': { icon: '🏠', color: '#22c55e' },
};
const FALLBACK_META = { icon: '💰', color: '#94a3b8' };
const MEMBER_COLORS = ['#f59e0b','#5b6cff','#10b981','#ec4899','#0ea5e9'];

let state = null;
let confirmCallback = null;
let toastTimer = null;

const ui = {
  tab: 'record',
  listMonth: '',
  statsMonth: '',
  query: '',
  filterMember: '',
  filterCategory: '',
  editingId: null,
  formMember: '',
  formCategory: '',
};

const $ = (sel) => document.querySelector(sel);

function getCategoryMeta(name){ return CATEGORY_META[name] || FALLBACK_META; }
function memberColor(name){
  const i = state.members.indexOf(name);
  return MEMBER_COLORS[(i >= 0 ? i : 0) % MEMBER_COLORS.length];
}
function escapeHtml(s){
  return String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
}

/* ---------- 金额与日期（分为单位，整数运算） ---------- */
function fenFromAmountString(str){
  const s = String(str).trim();
  if(!s) return { error: '请输入金额' };
  if(!/^\d+(\.\d{1,2})?$/.test(s)) return { error: '金额格式不正确，请输入如 12.5 或 12.50（最多两位小数）' };
  const dot = s.indexOf('.');
  const intPart = dot === -1 ? s : s.slice(0, dot);
  const decPart = dot === -1 ? '00' : s.slice(dot + 1).padEnd(2, '0');
  if(intPart.length > 7) return { error: '金额过大，请检查输入' };
  const fen = parseInt(intPart, 10) * 100 + parseInt(decPart, 10);
  if(fen <= 0) return { error: '金额需要大于 0' };
  return { fen };
}

function formatFen(fen){
  return '¥' + (fen / 100).toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}
function amountToInput(fen){ return (fen / 100).toFixed(2); }

function isValidDateStr(s){
  if(!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const [y, m, d] = s.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  return dt.getFullYear() === y && dt.getMonth() === m - 1 && dt.getDate() === d;
}

function monthKeyOf(dateStr){ return dateStr.slice(0, 7); }
function currentMonthKey(){ return monthKeyOf(state.businessDate); }
function monthLabel(mk){ const [y, m] = mk.split('-'); return y + '年' + Number(m) + '月'; }
function shiftMonth(mk, delta){
  const [y, m] = mk.split('-').map(Number);
  const d = new Date(y, m - 1 + delta, 1);
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0');
}
function daysInMonth(mk){ const [y, m] = mk.split('-').map(Number); return new Date(y, m, 0).getDate(); }
function dateLabel(dateStr){
  const [, m, d] = dateStr.split('-');
  const w = WEEKDAYS[new Date(dateStr + 'T00:00:00').getDay()];
  return Number(m) + '月' + Number(d) + '日 · ' + w;
}
function newId(){
  let id;
  do { id = 'E' + Date.now().toString(36).toUpperCase() + Math.random().toString(36).slice(2, 6).toUpperCase(); }
  while(state.expenses.some(e => e.id === id));
  return id;
}

/* ---------- 存储 ---------- */
function save(){ localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); }

async function loadState(){
  const raw = localStorage.getItem(STORAGE_KEY);
  if(raw){
    try{
      const parsed = JSON.parse(raw);
      if(parsed && Array.isArray(parsed.expenses) && Array.isArray(parsed.members)) return parsed;
    }catch(e){ /* 损坏则重新播种 */ }
    localStorage.removeItem(STORAGE_KEY);
  }
  const res = await fetch('fixture.json');
  if(!res.ok) throw new Error('fixture.json 读取失败: ' + res.status);
  const data = await res.json();
  return {
    businessDate: data.business_date,
    members: data.members.slice(),
    categories: data.categories.slice(),
    expenses: data.expenses.map(e => ({ ...e })),
  };
}

/* ---------- 通用 UI ---------- */
function toast(msg){
  const el = $('#toast');
  el.textContent = msg;
  el.classList.remove('hidden');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.add('hidden'), 2200);
}
function showError(sel, msg){ const el = $(sel); el.textContent = msg; el.classList.add('show'); }
function clearError(sel){ $(sel).classList.remove('show'); }
function clearAllErrors(){ ['amount-error','date-error','member-error','category-error'].forEach(id => $('#' + id).classList.remove('show')); }
function askConfirm(text, onOk){
  $('#confirm-text').textContent = text;
  confirmCallback = onOk;
  $('#confirm-overlay').classList.remove('hidden');
}

function switchTab(tab){
  ui.tab = tab;
  document.querySelectorAll('.tab-page').forEach(p => p.classList.toggle('hidden', p.id !== 'tab-' + tab));
  document.querySelectorAll('[data-tab]').forEach(b => b.classList.toggle('active', b.dataset.tab === tab));
  if(tab === 'list') renderList();
  if(tab === 'stats') renderStats();
  window.scrollTo(0, 0);
}

/* ---------- 记一笔 ---------- */
function buildMemberChips(){
  $('#member-chips').innerHTML = state.members.map(m =>
    '<button type="button" class="chip" data-member="' + escapeHtml(m) + '">' +
    '<span class="avatar" style="background:' + memberColor(m) + '">' + escapeHtml(m[0]) + '</span>' + escapeHtml(m) +
    '</button>').join('');
}
function buildCategoryChips(){
  $('#category-chips').innerHTML = state.categories.map(c => {
    const meta = getCategoryMeta(c);
    return '<button type="button" class="chip" data-category="' + escapeHtml(c) + '">' +
      '<span class="cat-icon" style="background:' + meta.color + '1a">' + meta.icon + '</span>' + escapeHtml(c) + '</button>';
  }).join('');
}
function refreshFormChips(){
  document.querySelectorAll('#member-chips .chip').forEach(b => b.classList.toggle('on', b.dataset.member === ui.formMember));
  document.querySelectorAll('#category-chips .chip').forEach(b => b.classList.toggle('on', b.dataset.category === ui.formCategory));
}
function resetForm(){
  $('#amount').value = '';
  $('#date').value = state.businessDate;
  $('#note').value = '';
  ui.formMember = '';
  ui.formCategory = '';
  refreshFormChips();
  clearAllErrors();
}
function setEditMode(on){
  $('#edit-banner').classList.toggle('hidden', !on);
  $('#delete-btn').classList.toggle('hidden', !on);
  $('#save-btn').textContent = on ? '保存修改' : '保存这笔支出';
}
function cancelEdit(){
  ui.editingId = null;
  setEditMode(false);
  resetForm();
}
function startEdit(id){
  const e = state.expenses.find(x => x.id === id);
  if(!e) return;
  ui.editingId = id;
  $('#amount').value = amountToInput(e.amount_fen);
  $('#date').value = e.date;
  $('#note').value = e.note || '';
  ui.formMember = e.member;
  ui.formCategory = e.category;
  refreshFormChips();
  clearAllErrors();
  setEditMode(true);
  switchTab('record');
  $('#amount').focus();
}

function onSubmit(ev){
  ev.preventDefault();
  let ok = true;
  const amountRes = fenFromAmountString($('#amount').value);
  if(amountRes.error){ showError('#amount-error', amountRes.error); ok = false; } else clearError('#amount-error');
  const date = $('#date').value;
  if(!isValidDateStr(date)){ showError('#date-error', '请选择有效的日期'); ok = false; } else clearError('#date-error');
  if(!ui.formMember){ showError('#member-error', '请选择一位家庭成员'); ok = false; } else clearError('#member-error');
  if(!ui.formCategory){ showError('#category-error', '请选择支出分类'); ok = false; } else clearError('#category-error');
  if(!ok) return;

  const note = $('#note').value.trim();
  if(ui.editingId){
    const e = state.expenses.find(x => x.id === ui.editingId);
    if(e) Object.assign(e, { date, member: ui.formMember, category: ui.formCategory, amount_fen: amountRes.fen, note });
    save();
    cancelEdit();
    switchTab('list');
    toast('账单已更新');
  }else{
    state.expenses.push({ id: newId(), date, member: ui.formMember, category: ui.formCategory, amount_fen: amountRes.fen, note });
    save();
    $('#amount').value = '';
    $('#note').value = '';
    clearAllErrors();
    toast('已记录 ' + formatFen(amountRes.fen));
  }
  refreshAll();
}

function onDelete(){
  const e = state.expenses.find(x => x.id === ui.editingId);
  if(!e) return;
  askConfirm('确定删除这笔账单吗？\n' + dateLabel(e.date) + ' · ' + e.member + ' · ' + (e.note || e.category) + ' · ' + formatFen(e.amount_fen), () => {
    state.expenses = state.expenses.filter(x => x.id !== e.id);
    save();
    cancelEdit();
    switchTab('list');
    refreshAll();
    toast('已删除这笔账单');
  });
}

/* ---------- 账单列表 ---------- */
function renderFilters(){
  const fm = ui.filterMember, fc = ui.filterCategory;
  $('#filter-member').innerHTML =
    '<button type="button" class="fchip' + (fm === '' ? ' on' : '') + '" data-fm="">全部成员</button>' +
    state.members.map(m => '<button type="button" class="fchip' + (fm === m ? ' on' : '') + '" data-fm="' + escapeHtml(m) + '">' + escapeHtml(m) + '</button>').join('');
  $('#filter-category').innerHTML =
    '<button type="button" class="fchip' + (fc === '' ? ' on' : '') + '" data-fc="">全部分类</button>' +
    state.categories.map(c => '<button type="button" class="fchip' + (fc === c ? ' on' : '') + '" data-fc="' + escapeHtml(c) + '">' + getCategoryMeta(c).icon + ' ' + escapeHtml(c) + '</button>').join('');
}

function renderList(){
  $('#list-month-label').textContent = monthLabel(ui.listMonth);
  const monthExpenses = state.expenses.filter(e => monthKeyOf(e.date) === ui.listMonth);
  const total = monthExpenses.reduce((s, e) => s + e.amount_fen, 0);
  $('#list-month-total').innerHTML =
    '<span>本月支出</span><strong>' + formatFen(total) + '</strong><span class="count">' + monthExpenses.length + ' 笔</span>';
  renderFilters();

  const q = ui.query.trim().toLowerCase();
  const items = monthExpenses.filter(e => {
    if(ui.filterMember && e.member !== ui.filterMember) return false;
    if(ui.filterCategory && e.category !== ui.filterCategory) return false;
    if(q && !((e.note || '').toLowerCase().includes(q) || e.category.toLowerCase().includes(q) || e.member.toLowerCase().includes(q))) return false;
    return true;
  }).sort((a, b) => b.date.localeCompare(a.date) || String(b.id).localeCompare(String(a.id)));

  const container = $('#list-container');
  if(!items.length){
    container.innerHTML = '<div class="empty"><div class="empty-icon">🗒️</div><p>' +
      (monthExpenses.length ? '没有符合筛选条件的账单' : '这个月还没有账单') +
      '</p><p class="empty-sub">换个条件试试，或在「记一笔」里添加新支出</p></div>';
    return;
  }
  const groups = new Map();
  for(const e of items){
    if(!groups.has(e.date)) groups.set(e.date, []);
    groups.get(e.date).push(e);
  }
  let html = '';
  for(const [date, list] of groups){
    const dayTotal = list.reduce((s, e) => s + e.amount_fen, 0);
    html += '<div class="day-group"><div class="day-head"><span>' + dateLabel(date) + '</span><span class="day-total">' + formatFen(dayTotal) + '</span></div>';
    for(const e of list){
      const meta = getCategoryMeta(e.category);
      html += '<button type="button" class="item" data-id="' + escapeHtml(e.id) + '">' +
        '<span class="item-icon" style="background:' + meta.color + '1a">' + meta.icon + '</span>' +
        '<span class="item-main"><span class="item-note">' + escapeHtml(e.note || e.category) + '</span>' +
        '<span class="item-meta"><span class="avatar sm" style="background:' + memberColor(e.member) + '">' + escapeHtml(e.member[0]) + '</span>' +
        escapeHtml(e.member) + ' · ' + escapeHtml(e.category) + '</span></span>' +
        '<span class="item-amount">-' + formatFen(e.amount_fen) + '</span></button>';
    }
    html += '</div>';
  }
  container.innerHTML = html;
}

/* ---------- 统计 ---------- */
function renderBars(sel, rows, total){
  const el = $(sel);
  if(!rows.length){ el.innerHTML = '<p class="empty-small">本月暂无数据</p>'; return; }
  const max = rows[0].amt;
  el.innerHTML = rows.map(r => {
    const pct = total ? Math.round(r.amt / total * 100) : 0;
    const w = max ? Math.max(4, r.amt / max * 100) : 0;
    const label = r.avatar
      ? '<span class="avatar sm" style="background:' + r.color + '">' + escapeHtml(r.name[0]) + '</span>'
      : '<span class="bar-icon" style="background:' + r.color + '1a">' + r.icon + '</span>';
    return '<div class="bar-row"><div class="bar-top">' + label +
      '<span class="bar-name">' + escapeHtml(r.name) + '</span>' +
      '<span class="bar-amount">' + formatFen(r.amt) + '</span>' +
      '<span class="bar-pct">' + pct + '%</span></div>' +
      '<div class="bar-track"><span class="bar-fill" style="width:' + w + '%;background:' + r.color + '"></span></div></div>';
  }).join('');
}

function renderTrend(list){
  const mk = ui.statsMonth;
  const dim = daysInMonth(mk);
  const perDay = new Array(dim).fill(0);
  for(const e of list) perDay[Number(e.date.slice(8, 10)) - 1] += e.amount_fen;
  const max = Math.max(...perDay, 1);
  const todayDay = mk === currentMonthKey() ? Number(state.businessDate.slice(8, 10)) : -1;
  let bars = '';
  for(let i = 0; i < dim; i++){
    const h = perDay[i] ? Math.max(6, perDay[i] / max * 100) : 2;
    const cls = (i + 1) === todayDay ? 'trend-bar today' : 'trend-bar';
    bars += '<div class="trend-col" title="' + Number(mk.slice(5, 7)) + '月' + (i + 1) + '日 ' + formatFen(perDay[i]) + '">' +
      '<div class="' + cls + '" style="height:' + h + '%"></div></div>';
  }
  $('#stat-trend').innerHTML = '<div class="trend-chart">' + bars + '</div>' +
    '<div class="trend-axis"><span>1日</span><span>' + dim + '日</span></div>';
}

function renderStats(){
  const mk = ui.statsMonth;
  $('#stats-month-label').textContent = monthLabel(mk);
  const list = state.expenses.filter(e => monthKeyOf(e.date) === mk);
  const total = list.reduce((s, e) => s + e.amount_fen, 0);
  $('#stat-total').textContent = formatFen(total);
  $('#stat-count').textContent = list.length + ' 笔';
  const days = mk === currentMonthKey() ? Number(state.businessDate.slice(8, 10)) : daysInMonth(mk);
  $('#stat-daily-avg').textContent = days > 0 ? formatFen(Math.round(total / days)) : formatFen(0);

  const byCat = new Map();
  for(const e of list) byCat.set(e.category, (byCat.get(e.category) || 0) + e.amount_fen);
  renderBars('#stat-category',
    [...byCat.entries()].sort((a, b) => b[1] - a[1]).map(([name, amt]) => {
      const meta = getCategoryMeta(name);
      return { name, amt, icon: meta.icon, color: meta.color };
    }), total);

  const byMem = new Map();
  for(const e of list) byMem.set(e.member, (byMem.get(e.member) || 0) + e.amount_fen);
  renderBars('#stat-member',
    state.members.filter(m => byMem.has(m)).map(m => ({ name: m, amt: byMem.get(m), avatar: true, color: memberColor(m) })),
    total);

  renderTrend(list);
}

function refreshAll(){
  if(ui.tab === 'list') renderList();
  if(ui.tab === 'stats') renderStats();
}

/* ---------- 事件 ---------- */
function bindEvents(){
  document.querySelectorAll('[data-tab]').forEach(b => b.addEventListener('click', () => switchTab(b.dataset.tab)));

  $('#member-chips').addEventListener('click', ev => {
    const btn = ev.target.closest('[data-member]');
    if(!btn) return;
    ui.formMember = btn.dataset.member;
    refreshFormChips();
    clearError('#member-error');
  });
  $('#category-chips').addEventListener('click', ev => {
    const btn = ev.target.closest('[data-category]');
    if(!btn) return;
    ui.formCategory = btn.dataset.category;
    refreshFormChips();
    clearError('#category-error');
  });

  $('#record-form').addEventListener('submit', onSubmit);
  $('#edit-cancel').addEventListener('click', cancelEdit);
  $('#delete-btn').addEventListener('click', onDelete);
  $('#amount').addEventListener('input', () => clearError('#amount-error'));
  $('#date').addEventListener('input', () => clearError('#date-error'));

  $('#list-prev').addEventListener('click', () => { ui.listMonth = shiftMonth(ui.listMonth, -1); renderList(); });
  $('#list-next').addEventListener('click', () => { ui.listMonth = shiftMonth(ui.listMonth, 1); renderList(); });
  $('#stats-prev').addEventListener('click', () => { ui.statsMonth = shiftMonth(ui.statsMonth, -1); renderStats(); });
  $('#stats-next').addEventListener('click', () => { ui.statsMonth = shiftMonth(ui.statsMonth, 1); renderStats(); });

  $('#search').addEventListener('input', ev => { ui.query = ev.target.value; renderList(); });
  $('#filter-member').addEventListener('click', ev => {
    const b = ev.target.closest('[data-fm]');
    if(b){ ui.filterMember = b.dataset.fm; renderList(); }
  });
  $('#filter-category').addEventListener('click', ev => {
    const b = ev.target.closest('[data-fc]');
    if(b){ ui.filterCategory = b.dataset.fc; renderList(); }
  });
  $('#list-container').addEventListener('click', ev => {
    const item = ev.target.closest('.item');
    if(item) startEdit(item.dataset.id);
  });

  $('#confirm-cancel').addEventListener('click', () => {
    $('#confirm-overlay').classList.add('hidden');
    confirmCallback = null;
  });
  $('#confirm-ok').addEventListener('click', () => {
    $('#confirm-overlay').classList.add('hidden');
    const cb = confirmCallback;
    confirmCallback = null;
    if(cb) cb();
  });
}

/* ---------- 启动 ---------- */
async function init(){
  try{
    state = await loadState();
  }catch(err){
    $('#boot').classList.add('boot-error');
    $('#boot-msg').textContent = '数据加载失败：请在项目目录运行 python3 -m http.server 后通过 http://localhost:8000 打开，然后刷新重试。';
    return;
  }
  $('#boot').classList.add('hidden');
  $('#app').classList.remove('hidden');
  ui.listMonth = currentMonthKey();
  ui.statsMonth = currentMonthKey();
  $('#date').value = state.businessDate;
  buildMemberChips();
  buildCategoryChips();
  bindEvents();
  switchTab('record');
}

document.addEventListener('DOMContentLoaded', init);
