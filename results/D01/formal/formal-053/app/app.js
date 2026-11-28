'use strict';

/* ================= 常量与种子数据 ================= */

const STORAGE_KEY = 'family-ledger-v1';

// 当以 file:// 打开无法 fetch 到 fixture.json 时的内置副本
const EMBEDDED_FIXTURE = {
  business_date: '2026-11-28', currency: 'CNY',
  members: ['林岚','陈宇','小禾'],
  categories: ['餐饮','日用','交通','教育','健康','居住'],
  expenses: [
    {id:'E001',date:'2026-10-02',member:'林岚',category:'餐饮',amount_fen:3250,note:'早餐'},
    {id:'E002',date:'2026-10-04',member:'陈宇',category:'日用',amount_fen:8620,note:'家庭日用品'},
    {id:'E003',date:'2026-10-05',member:'小禾',category:'交通',amount_fen:1200,note:'公交充值'},
    {id:'E004',date:'2026-10-08',member:'小禾',category:'教育',amount_fen:18900,note:'绘画课程'},
    {id:'E005',date:'2026-10-11',member:'林岚',category:'健康',amount_fen:6850,note:'门诊'},
    {id:'E006',date:'2026-10-12',member:'陈宇',category:'居住',amount_fen:21680,note:'水电费'},
    {id:'E007',date:'2026-10-15',member:'陈宇',category:'餐饮',amount_fen:14650,note:'周末聚餐'},
    {id:'E008',date:'2026-10-18',member:'林岚',category:'日用',amount_fen:4399,note:'清洁用品'},
    {id:'E009',date:'2026-10-21',member:'陈宇',category:'交通',amount_fen:5600,note:'加油'},
    {id:'E010',date:'2026-10-24',member:'小禾',category:'教育',amount_fen:3580,note:'练习册'},
    {id:'E011',date:'2026-10-26',member:'林岚',category:'餐饮',amount_fen:9735,note:'蔬菜采购'},
    {id:'E012',date:'2026-10-30',member:'陈宇',category:'居住',amount_fen:12000,note:'网络费'},
    {id:'E013',date:'2026-11-01',member:'林岚',category:'日用',amount_fen:5680,note:'纸巾补货'},
    {id:'E014',date:'2026-11-03',member:'陈宇',category:'餐饮',amount_fen:4835,note:'周二晚餐'},
    {id:'E015',date:'2026-11-04',member:'小禾',category:'交通',amount_fen:1800,note:'交通卡'},
    {id:'E016',date:'2026-11-06',member:'林岚',category:'健康',amount_fen:9750,note:'配药'},
    {id:'E017',date:'2026-11-07',member:'小禾',category:'教育',amount_fen:26800,note:'游泳课'},
    {id:'E018',date:'2026-11-10',member:'陈宇',category:'居住',amount_fen:23860,note:'水电费'},
    {id:'E019',date:'2026-11-12',member:'林岚',category:'餐饮',amount_fen:12345,note:'家庭买菜'},
    {id:'E020',date:'2026-11-15',member:'陈宇',category:'交通',amount_fen:8800,note:'加油'},
    {id:'E021',date:'2026-11-18',member:'小禾',category:'教育',amount_fen:6580,note:'故事书'},
    {id:'E022',date:'2026-11-20',member:'林岚',category:'日用',amount_fen:7450,note:'厨具'},
    {id:'E023',date:'2026-11-23',member:'陈宇',category:'餐饮',amount_fen:17590,note:'家庭聚餐'},
    {id:'E024',date:'2026-11-26',member:'林岚',category:'居住',amount_fen:9900,note:'物业维修'}
  ]
};

const CATEGORY_META = {
  '餐饮': { icon:'🍚', color:'#e8853b' },
  '日用': { icon:'🧺', color:'#4f8fca' },
  '交通': { icon:'🚌', color:'#7a63c9' },
  '教育': { icon:'📚', color:'#2e9e8f' },
  '健康': { icon:'💊', color:'#d05770' },
  '居住': { icon:'🏠', color:'#b08a2e' }
};
const DEFAULT_CAT_META = { icon:'📦', color:'#8a918d' };
const MEMBER_COLORS = ['#2e7d5b','#d0893b','#5b7fd0','#a35bd0','#c25b6e','#3aa0a8'];
const WEEKDAYS = ['周日','周一','周二','周三','周四','周五','周六'];

function catMeta(name){ return CATEGORY_META[name] || DEFAULT_CAT_META; }

/* ================= 纯函数：金额与统计 ================= */

function parseAmountInput(raw){
  const s = String(raw == null ? '' : raw).trim().replace(/[,，¥￥\s]/g,'');
  if(!s) return { ok:false, error:'请输入金额' };
  if(!/^\d{1,9}(\.\d{1,2})?$/.test(s))
    return { ok:false, error:'金额格式不正确，请输入数字，最多两位小数' };
  const parts = s.split('.');
  const decimals = (parts[1] || '').padEnd(2,'0');
  const fen = parseInt(parts[0],10) * 100 + parseInt(decimals,10);
  if(fen <= 0) return { ok:false, error:'金额需要大于 0' };
  return { ok:true, fen };
}

function formatFen(fen){
  fen = Math.round(fen);
  const neg = fen < 0;
  const abs = Math.abs(fen);
  const yuan = Math.floor(abs / 100);
  const cents = String(abs % 100).padStart(2,'0');
  const yuanStr = String(yuan).replace(/\B(?=(\d{3})+(?!\d))/g,',');
  return (neg ? '-¥' : '¥') + yuanStr + '.' + cents;
}

function monthKey(dateStr){ return dateStr.slice(0,7); }

function shiftMonth(month, delta){
  let [y,m] = month.split('-').map(Number);
  m += delta;
  while(m < 1){ m += 12; y--; }
  while(m > 12){ m -= 12; y++; }
  return y + '-' + String(m).padStart(2,'0');
}

function monthLabel(month){
  const [y,m] = month.split('-');
  return y + '年' + parseInt(m,10) + '月';
}

function computeMonthStats(expenses, month){
  const rows = month ? expenses.filter(e => monthKey(e.date) === month) : expenses;
  let totalFen = 0;
  const byCat = new Map(), byMem = new Map();
  for(const e of rows){
    totalFen += e.amount_fen;
    byCat.set(e.category, (byCat.get(e.category) || 0) + e.amount_fen);
    byMem.set(e.member, (byMem.get(e.member) || 0) + e.amount_fen);
  }
  const toSorted = map => [...map.entries()]
    .map(([key,fen]) => ({ key, fen }))
    .sort((a,b) => b.fen - a.fen);
  return { totalFen, count: rows.length, byCategory: toSorted(byCat), byMember: toSorted(byMem) };
}

function monthsWithData(expenses){
  const set = new Set(expenses.map(e => monthKey(e.date)));
  return [...set].sort().reverse();
}

function isValidDateStr(s){
  if(!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(s + 'T00:00:00');
  if(isNaN(d.getTime())) return false;
  return d.getFullYear() === +s.slice(0,4) && d.getMonth()+1 === +s.slice(5,7) && d.getDate() === +s.slice(8,10);
}

function nextId(expenses){
  let max = 0;
  for(const e of expenses){
    const m = /^E(\d+)$/.exec(e.id || '');
    if(m) max = Math.max(max, parseInt(m[1],10));
  }
  let id;
  do { max++; id = 'E' + String(max).padStart(3,'0'); }
  while(expenses.some(e => e.id === id));
  return id;
}

function esc(str){
  return String(str == null ? '' : str)
    .replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;')
    .replace(/"/g,'&quot;').replace(/'/g,'&#39;');
}

/* ================= 状态与持久化 ================= */

let state = null;                 // {businessDate, members, categories, expenses}
let viewMonth = null;             // 概览区选中的月份
let listFilters = { q:'', member:'', category:'', month:'' };
let editingId = null;
let deleteArmed = false;
let dom = null;

function saveState(){
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch(e) { /* 存储不可用时不阻断使用 */ }
}

function loadSavedState(){
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if(!raw) return null;
    const data = JSON.parse(raw);
    if(data && Array.isArray(data.expenses) && data.businessDate
       && Array.isArray(data.members) && Array.isArray(data.categories)) return data;
  } catch(e) {}
  return null;
}

function stateFromFixture(fx){
  return {
    businessDate: fx.business_date,
    members: fx.members.slice(),
    categories: fx.categories.slice(),
    expenses: fx.expenses.map(e => ({
      id: e.id, date: e.date, member: e.member,
      category: e.category, amount_fen: e.amount_fen, note: e.note || ''
    }))
  };
}

async function loadFixture(){
  try {
    const res = await fetch('fixture.json', { cache:'no-store' });
    if(res.ok){
      const fx = await res.json();
      if(fx && Array.isArray(fx.expenses)) return fx;
    }
  } catch(e) {}
  return EMBEDDED_FIXTURE;
}

/* ================= 渲染 ================= */

function memberColor(name){
  const idx = state.members.indexOf(name);
  return MEMBER_COLORS[(idx < 0 ? 0 : idx) % MEMBER_COLORS.length];
}

function pct(part, total){
  if(total <= 0) return 0;
  return Math.round(part / total * 1000) / 10;
}

function renderAll(){
  renderSummary();
  renderCategoryStats();
  renderMemberStats();
  renderFilters();
  renderList();
}

function renderSummary(){
  const businessMonth = monthKey(state.businessDate);
  dom.monthLabel.textContent = monthLabel(viewMonth);
  dom.nextMonth.disabled = viewMonth >= businessMonth;

  const stats = computeMonthStats(state.expenses, viewMonth);
  dom.totalAmount.textContent = formatFen(stats.totalFen);

  const prevStats = computeMonthStats(state.expenses, shiftMonth(viewMonth,-1));
  let trend = '';
  if(prevStats.totalFen > 0){
    const diff = stats.totalFen - prevStats.totalFen;
    const p = Math.abs(Math.round(diff / prevStats.totalFen * 1000) / 10);
    if(diff > 0) trend = '<span class="trend-up">▲ 比上月多 ' + p + '%</span>';
    else if(diff < 0) trend = '<span class="trend-down">▼ 比上月少 ' + p + '%</span>';
    else trend = '与上月持平';
  } else {
    trend = '<span>上月无记录</span>';
  }
  dom.monthMeta.innerHTML = '<span>共 ' + stats.count + ' 笔</span>' + trend;
}

function renderCategoryStats(){
  const stats = computeMonthStats(state.expenses, viewMonth);
  dom.categoryHint.textContent = stats.totalFen > 0 ? monthLabel(viewMonth) : '';
  if(stats.totalFen === 0){
    dom.categoryStats.innerHTML = '<div class="empty-state">本月暂无支出记录</div>';
    return;
  }
  const max = stats.byCategory[0].fen;
  dom.categoryStats.innerHTML = stats.byCategory.map(c => {
    const meta = catMeta(c.key);
    const width = Math.max(4, Math.round(c.fen / max * 100));
    return '<div class="cat-row">'
      + '<div class="cat-name"><span class="cat-icon" style="background:' + meta.color + '22">' + meta.icon + '</span><span>' + esc(c.key) + '</span></div>'
      + '<div class="cat-bar-track"><div class="cat-bar" style="width:' + width + '%;background:' + meta.color + '"></div></div>'
      + '<div class="cat-amount">' + formatFen(c.fen) + '<span class="cat-pct">' + pct(c.fen, stats.totalFen) + '%</span></div>'
      + '</div>';
  }).join('');
}

function renderMemberStats(){
  const stats = computeMonthStats(state.expenses, viewMonth);
  if(stats.totalFen === 0){
    dom.memberStats.innerHTML = '<div class="empty-state">本月暂无支出记录</div>';
    return;
  }
  // SVG 圆环图
  const R = 15.9155, C = 2 * Math.PI * R;
  let offset = C * 0.25;
  const segments = stats.byMember.map(m => {
    const frac = m.fen / stats.totalFen;
    const seg = '<circle cx="21" cy="21" r="' + R + '" fill="none" stroke="' + memberColor(m.key) + '"'
      + ' stroke-width="7" stroke-dasharray="' + (frac * C) + ' ' + C + '" stroke-dashoffset="' + offset + '"/>';
    offset -= frac * C;
    return seg;
  }).join('');
  const donut = '<div class="donut-wrap">'
    + '<svg viewBox="0 0 42 42" width="140" height="140">' + segments + '</svg>'
    + '<div class="donut-center"><span class="dc-label">' + monthLabel(viewMonth) + '</span>'
    + '<span class="dc-value">' + stats.byMember.length + ' 位成员</span></div></div>';
  const legend = '<div class="legend">' + stats.byMember.map(m =>
    '<div class="legend-row">'
    + '<span class="avatar" style="background:' + memberColor(m.key) + '">' + esc(m.key.slice(0,1)) + '</span>'
    + '<span class="legend-name">' + esc(m.key) + '</span>'
    + '<span class="legend-amount">' + formatFen(m.fen) + '</span>'
    + '<span class="legend-pct">' + pct(m.fen, stats.totalFen) + '%</span>'
    + '</div>').join('') + '</div>';
  dom.memberStats.innerHTML = donut + legend;
}

function chipHtml(active, value, label, iconHtml){
  return '<button type="button" class="chip' + (active ? ' active' : '') + '" data-value="' + esc(value) + '">'
    + (iconHtml || '') + esc(label) + '</button>';
}

function renderFilters(){
  dom.memberFilter.innerHTML =
    chipHtml(listFilters.member === '', '', '全部成员')
    + state.members.map(m => chipHtml(listFilters.member === m, m, m,
        '<span class="mini-avatar chip-icon" style="background:' + memberColor(m) + ';color:#fff;border-radius:50%;width:16px;height:16px;display:inline-flex;align-items:center;justify-content:center;font-size:9px">' + esc(m.slice(0,1)) + '</span>'
      )).join('');
  dom.categoryFilter.innerHTML =
    chipHtml(listFilters.category === '', '', '全部类别')
    + state.categories.map(c => chipHtml(listFilters.category === c, c, c,
        '<span class="chip-icon">' + catMeta(c).icon + '</span>')).join('');

  const months = monthsWithData(state.expenses);
  if(listFilters.month && !months.includes(listFilters.month)) listFilters.month = '';
  dom.monthFilter.innerHTML = '<option value="">全部月份</option>'
    + months.map(m => '<option value="' + m + '"' + (listFilters.month === m ? ' selected' : '') + '>' + monthLabel(m) + '</option>').join('');
}

function filteredExpenses(){
  const q = listFilters.q.trim().toLowerCase();
  return state.expenses.filter(e => {
    if(listFilters.member && e.member !== listFilters.member) return false;
    if(listFilters.category && e.category !== listFilters.category) return false;
    if(listFilters.month && monthKey(e.date) !== listFilters.month) return false;
    if(q){
      const hay = (e.note + ' ' + e.category + ' ' + e.member + ' ' + e.id).toLowerCase();
      if(!hay.includes(q)) return false;
    }
    return true;
  }).sort((a,b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id));
}

function renderList(){
  const rows = filteredExpenses();
  const totalFen = rows.reduce((s,e) => s + e.amount_fen, 0);
  dom.listCount.textContent = rows.length ? rows.length + ' 笔 · 合计 ' + formatFen(totalFen) : '';

  if(rows.length === 0){
    dom.expenseList.innerHTML = '<div class="empty-state">没有符合条件的账单<br>换个筛选条件，或点右下角“＋”记一笔</div>';
    return;
  }

  const groups = [];
  let current = null;
  for(const e of rows){
    if(!current || current.date !== e.date){
      current = { date: e.date, items: [], total: 0 };
      groups.push(current);
    }
    current.items.push(e);
    current.total += e.amount_fen;
  }

  dom.expenseList.innerHTML = groups.map(g => {
    const d = new Date(g.date + 'T00:00:00');
    const head = '<div class="date-head"><span>'
      + (parseInt(g.date.slice(5,7),10)) + '月' + parseInt(g.date.slice(8,10),10) + '日 · ' + WEEKDAYS[d.getDay()]
      + '</span><span class="day-total">' + formatFen(g.total) + '</span></div>';
    const items = g.items.map(e => {
      const meta = catMeta(e.category);
      return '<button type="button" class="expense-row" data-id="' + esc(e.id) + '" title="点击修改这笔账单">'
        + '<span class="row-icon" style="background:' + meta.color + '1e">' + meta.icon + '</span>'
        + '<span class="row-main">'
        +   '<span class="row-note">' + esc(e.note || e.category) + '</span>'
        +   '<span class="row-sub"><span class="mini-avatar" style="background:' + memberColor(e.member) + '">' + esc(e.member.slice(0,1)) + '</span>'
        +   esc(e.member) + ' · ' + esc(e.category) + '</span>'
        + '</span>'
        + '<span class="row-amount">' + formatFen(e.amount_fen) + '</span>'
        + '</button>';
    }).join('');
    return '<div class="date-group">' + head + items + '</div>';
  }).join('');
}

/* ================= 弹窗表单 ================= */

function renderFormChips(){
  dom.fCategory.innerHTML = state.categories.map(c =>
    '<button type="button" class="chip" data-value="' + esc(c) + '"><span class="chip-icon">' + catMeta(c).icon + '</span>' + esc(c) + '</button>').join('');
  dom.fMember.innerHTML = state.members.map(m =>
    '<button type="button" class="chip" data-value="' + esc(m) + '"><span class="chip-icon" style="background:' + memberColor(m) + ';color:#fff;border-radius:50%;width:17px;height:17px;display:inline-flex;align-items:center;justify-content:center;font-size:10px">' + esc(m.slice(0,1)) + '</span>' + esc(m) + '</button>').join('');
}

function selectChip(container, value){
  for(const btn of container.querySelectorAll('.chip')){
    btn.classList.toggle('active', btn.dataset.value === value);
  }
}

function selectedChip(container){
  const active = container.querySelector('.chip.active');
  return active ? active.dataset.value : '';
}

function setFieldError(input, errEl, msg){
  if(msg){
    errEl.textContent = msg;
    errEl.classList.remove('hidden');
    if(input) input.classList.add('invalid');
  } else {
    errEl.textContent = '';
    errEl.classList.add('hidden');
    if(input) input.classList.remove('invalid');
  }
}

function clearFormErrors(){
  setFieldError(dom.fAmount, dom.errAmount, '');
  setFieldError(null, dom.errCategory, '');
  setFieldError(null, dom.errMember, '');
  setFieldError(dom.fDate, dom.errDate, '');
}

function openModal(expense){
  editingId = expense ? expense.id : null;
  deleteArmed = false;
  dom.modalTitle.textContent = expense ? '修改账单' : '记一笔';
  dom.deleteBtn.classList.toggle('hidden', !expense);
  armDeleteButton(false);
  clearFormErrors();
  renderFormChips();

  dom.fAmount.value = expense ? (Math.floor(expense.amount_fen/100) + '.' + String(expense.amount_fen%100).padStart(2,'0')) : '';
  dom.fDate.value = expense ? expense.date : state.businessDate;
  dom.fNote.value = expense ? (expense.note || '') : '';
  selectChip(dom.fCategory, expense ? expense.category : '');
  selectChip(dom.fMember, expense ? expense.member : '');

  dom.overlay.classList.remove('hidden');
  document.body.style.overflow = 'hidden';
  setTimeout(() => dom.fAmount.focus(), 60);
}

function closeModal(){
  dom.overlay.classList.add('hidden');
  document.body.style.overflow = '';
  editingId = null;
}

function armDeleteButton(armed){
  deleteArmed = armed;
  dom.deleteBtn.textContent = armed ? '确认删除？再点一次' : '删除';
  dom.deleteBtn.classList.toggle('danger-armed', armed);
  dom.deleteBtn.classList.toggle('danger-ghost', !armed);
}

function submitForm(ev){
  ev.preventDefault();
  clearFormErrors();

  const amount = parseAmountInput(dom.fAmount.value);
  const category = selectedChip(dom.fCategory);
  const member = selectedChip(dom.fMember);
  const date = dom.fDate.value;

  let firstBad = null;
  if(!amount.ok){
    setFieldError(dom.fAmount, dom.errAmount, amount.error);
    firstBad = firstBad || dom.fAmount;
  }
  if(!category){
    setFieldError(null, dom.errCategory, '请选择一个类别');
    firstBad = firstBad || dom.fCategory.querySelector('.chip');
  }
  if(!member){
    setFieldError(null, dom.errMember, '请选择是谁花的');
    firstBad = firstBad || dom.fMember.querySelector('.chip');
  }
  if(!isValidDateStr(date)){
    setFieldError(dom.fDate, dom.errDate, '请选择有效的日期');
    firstBad = firstBad || dom.fDate;
  }
  if(firstBad){ firstBad.focus(); return; }

  const note = dom.fNote.value.trim();
  if(editingId){
    const e = state.expenses.find(x => x.id === editingId);
    Object.assign(e, { amount_fen: amount.fen, category, member, date, note });
    showToast('已修改：' + (note || category) + ' ' + formatFen(amount.fen));
  } else {
    state.expenses.push({ id: nextId(state.expenses), date, member, category, amount_fen: amount.fen, note });
    showToast('已记一笔：' + (note || category) + ' ' + formatFen(amount.fen));
  }
  saveState();
  closeModal();
  renderAll();
}

function deleteEditing(){
  if(!deleteArmed){ armDeleteButton(true); return; }
  const idx = state.expenses.findIndex(x => x.id === editingId);
  if(idx >= 0){
    const [removed] = state.expenses.splice(idx,1);
    saveState();
    closeModal();
    renderAll();
    showToast('已删除：' + (removed.note || removed.category) + ' ' + formatFen(removed.amount_fen));
  }
}

let toastTimer = null;
function showToast(msg){
  dom.toast.textContent = msg;
  dom.toast.classList.remove('hidden');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => dom.toast.classList.add('hidden'), 2200);
}

/* ================= 事件绑定与启动 ================= */

function cacheDom(){
  const $ = id => document.getElementById(id);
  dom = {
    monthLabel: $('month-label'), totalAmount: $('total-amount'), monthMeta: $('month-meta'),
    prevMonth: $('prev-month'), nextMonth: $('next-month'),
    categoryStats: $('category-stats'), categoryHint: $('category-stats-hint'),
    memberStats: $('member-stats'),
    listCount: $('list-count'), expenseList: $('expense-list'),
    search: $('search'), memberFilter: $('member-filter'), categoryFilter: $('category-filter'),
    monthFilter: $('month-filter'), resetFilters: $('reset-filters'),
    overlay: $('modal-overlay'), modalTitle: $('modal-title'), modalClose: $('modal-close'),
    form: $('expense-form'), fAmount: $('f-amount'), fCategory: $('f-category'),
    fMember: $('f-member'), fDate: $('f-date'), fNote: $('f-note'),
    errAmount: $('err-amount'), errCategory: $('err-category'), errMember: $('err-member'), errDate: $('err-date'),
    deleteBtn: $('delete-btn'), cancelBtn: $('cancel-btn'), saveBtn: $('save-btn'), toast: $('toast'),
    fab: $('fab'), addTop: $('add-top')
  };
}

function bindEvents(){
  dom.fab.addEventListener('click', () => openModal(null));
  dom.addTop.addEventListener('click', () => openModal(null));
  dom.modalClose.addEventListener('click', closeModal);
  dom.overlay.addEventListener('click', e => { if(e.target === dom.overlay) closeModal(); });
  document.addEventListener('keydown', e => {
    if(e.key === 'Escape' && !dom.overlay.classList.contains('hidden')){
      if(deleteArmed) armDeleteButton(false);
      else closeModal();
    }
  });
  dom.form.addEventListener('submit', submitForm);
  dom.deleteBtn.addEventListener('click', deleteEditing);
  dom.cancelBtn.addEventListener('click', closeModal);

  for(const container of [dom.fCategory, dom.fMember]){
    container.addEventListener('click', e => {
      const btn = e.target.closest('.chip');
      if(!btn) return;
      selectChip(container, btn.dataset.value);
      setFieldError(null, container === dom.fCategory ? dom.errCategory : dom.errMember, '');
    });
  }

  dom.prevMonth.addEventListener('click', () => { viewMonth = shiftMonth(viewMonth,-1); renderSummary(); renderCategoryStats(); renderMemberStats(); });
  dom.nextMonth.addEventListener('click', () => {
    if(viewMonth < monthKey(state.businessDate)){
      viewMonth = shiftMonth(viewMonth,1);
      renderSummary(); renderCategoryStats(); renderMemberStats();
    }
  });

  dom.search.addEventListener('input', () => { listFilters.q = dom.search.value; renderList(); });
  dom.memberFilter.addEventListener('click', e => {
    const btn = e.target.closest('.chip'); if(!btn) return;
    listFilters.member = btn.dataset.value;
    renderFilters(); renderList();
  });
  dom.categoryFilter.addEventListener('click', e => {
    const btn = e.target.closest('.chip'); if(!btn) return;
    listFilters.category = btn.dataset.value;
    renderFilters(); renderList();
  });
  dom.monthFilter.addEventListener('change', () => { listFilters.month = dom.monthFilter.value; renderList(); });
  dom.resetFilters.addEventListener('click', () => {
    listFilters = { q:'', member:'', category:'', month:'' };
    dom.search.value = '';
    renderFilters(); renderList();
  });

  dom.expenseList.addEventListener('click', e => {
    const row = e.target.closest('.expense-row');
    if(!row) return;
    const expense = state.expenses.find(x => x.id === row.dataset.id);
    if(expense) openModal(expense);
  });
}

async function boot(){
  cacheDom();
  bindEvents();
  state = loadSavedState();
  if(!state){
    state = stateFromFixture(await loadFixture());
    saveState();
  }
  viewMonth = monthKey(state.businessDate);
  renderAll();
}

if(typeof document !== 'undefined' && typeof window !== 'undefined'){
  window.addEventListener('DOMContentLoaded', boot);
}
