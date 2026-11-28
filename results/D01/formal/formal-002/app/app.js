'use strict';

/* ================= 基础数据 ================= */
const TODAY = '2026-11-28'; // 业务日期
const STORAGE_KEY = 'family-ledger-v1';

const FIXTURE = {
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

const CAT_META = {
  '餐饮': { color: '#F97C49', icon: 'M4 12h16a8 8 0 0 1-8 8 8 8 0 0 1-8-8zM8 8c0-1 .8-1.8.8-2.8M12 8c0-1 .8-1.8.8-2.8M16 8c0-1 .8-1.8.8-2.8' },
  '日用': { color: '#3AAFFF', icon: 'M6 8h12l-1 12H7L6 8zM9.5 8V6.2a2.5 2.5 0 0 1 5 0V8' },
  '交通': { color: '#5B78F0', icon: 'M4 14l1.6-5.2A2 2 0 0 1 7.5 7h9a2 2 0 0 1 1.9 1.8L20 14v4h-2v-2H6v2H4v-4zM4 14h16M7.5 11h.01M16.5 11h.01' },
  '教育': { color: '#9B6DF2', icon: 'M12 6.5C10 5 7.5 4.5 4 4.5v13c3.5 0 6 .5 8 2 2-1.5 4.5-2 8-2v-13c-3.5 0-6 .5-8 2zM12 6.5v13' },
  '健康': { color: '#34C77B', icon: 'M20.4 6a4.8 4.8 0 0 0-6.8 0L12 7.6 10.4 6a4.8 4.8 0 1 0-6.8 6.8l8.4 8.4 8.4-8.4a4.8 4.8 0 0 0 0-6.8z' },
  '居住': { color: '#F5B93B', icon: 'M4 11l8-7 8 7v8a1 1 0 0 1-1 1h-4v-6H9v6H5a1 1 0 0 1-1-1v-8z' }
};
const MEMBER_COLORS = ['#5B8DEF', '#F2994A', '#3ECF8E'];
const memberColor = m => MEMBER_COLORS[FIXTURE.members.indexOf(m) % MEMBER_COLORS.length] || '#5B8DEF';

/* ================= 金额工具（单位：分，整数精确计算） ================= */
function fmtFen(fen) {
  const neg = fen < 0; fen = Math.abs(fen);
  const yuan = Math.floor(fen / 100).toString();
  const cent = String(fen % 100).padStart(2, '0');
  const grouped = yuan.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return (neg ? '-' : '') + grouped + '.' + cent;
}
const money = fen => '¥' + fmtFen(fen);
const plainFen = fen => Math.floor(fen / 100) + '.' + String(fen % 100).padStart(2, '0');

function parseAmountToFen(str) {
  const s = String(str).trim().replace(/,/g, '');
  if (!s) return { error: '请输入金额' };
  if (!/^\d+(\.\d{1,2})?$/.test(s)) return { error: '金额格式不正确，请输入数字，最多两位小数' };
  const [y, c = ''] = s.split('.');
  const fen = parseInt(y, 10) * 100 + parseInt(c.padEnd(2, '0'), 10);
  if (fen <= 0) return { error: '金额需大于 0' };
  if (fen > 999999999) return { error: '金额过大，请检查是否输错' };
  return { fen };
}

/* ================= 存储 ================= */
let expenses = [];
function load() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const data = JSON.parse(raw);
      if (Array.isArray(data.expenses)) { expenses = data.expenses; return; }
    }
  } catch (e) { /* 损坏则重新播种 */ }
  expenses = FIXTURE.expenses.map(x => ({
    id: x.id, date: x.date, member: x.member, category: x.category,
    amountFen: x.amount_fen, note: x.note || ''
  }));
  save();
}
function save() {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify({ expenses })); } catch (e) {}
}

/* ================= 日期工具 ================= */
const monthOf = d => d.slice(0, 7);
function monthLabel(ym) {
  const [y, m] = ym.split('-');
  return `${y}年${parseInt(m, 10)}月`;
}
function shiftMonth(ym, delta) {
  let [y, m] = ym.split('-').map(Number);
  m += delta;
  if (m < 1) { m = 12; y--; } else if (m > 12) { m = 1; y++; }
  return `${y}-${String(m).padStart(2, '0')}`;
}
function daysInMonth(ym) {
  const [y, m] = ym.split('-').map(Number);
  return new Date(y, m, 0).getDate();
}
const WEEK = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
function dateLabel(d) {
  const [, m, day] = d.split('-');
  const wk = WEEK[new Date(d + 'T00:00:00').getDay()];
  const yPrefix = d.slice(0, 4) !== TODAY.slice(0, 4) ? d.slice(0, 4) + '年' : '';
  return `${yPrefix}${parseInt(m, 10)}月${parseInt(day, 10)}日 ${wk}`;
}

/* ================= 全局状态 ================= */
const state = {
  tab: 'overview',
  month: monthOf(TODAY),
  search: '',
  billMember: 'all',
  editingId: null
};
const $ = id => document.getElementById(id);

/* ================= 统计 ================= */
function monthExpenses(ym) {
  return expenses.filter(e => monthOf(e.date) === ym)
    .sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));
}
const sumFen = list => list.reduce((s, e) => s + e.amountFen, 0);

/* ================= 概览渲染 ================= */
function renderOverview() {
  const ym = state.month;
  const list = monthExpenses(ym);
  const total = sumFen(list);
  const isCurrent = ym === monthOf(TODAY);

  $('monthLabel').textContent = monthLabel(ym);
  $('summaryTitle').textContent = isCurrent ? '本月支出' : monthLabel(ym) + '支出';
  $('summaryAmount').textContent = money(total);
  $('subCount').textContent = list.length;

  let days = daysInMonth(ym);
  if (isCurrent) days = parseInt(TODAY.slice(8, 10), 10);
  $('subDaily').textContent = list.length ? '¥' + fmtFen(Math.round(total / days)) : '—';
  $('subAvg').textContent = list.length ? '¥' + fmtFen(Math.round(total / list.length)) : '—';

  // 环比上月
  const prevTotal = sumFen(monthExpenses(shiftMonth(ym, -1)));
  const mom = $('momCompare');
  if (prevTotal > 0 && total > 0) {
    const pct = ((total - prevTotal) / prevTotal) * 100;
    const up = pct >= 0;
    mom.textContent = `比上月${up ? '多' : '少'}支出 ¥${fmtFen(Math.abs(total - prevTotal))}（${up ? '+' : '−'}${Math.abs(pct).toFixed(1)}%）`;
    mom.classList.remove('hidden');
  } else if (prevTotal > 0) {
    mom.textContent = '上月支出 ' + money(prevTotal) + '，本月暂无记录';
    mom.classList.remove('hidden');
  } else {
    mom.classList.add('hidden');
  }

  renderCategories(list, total);
  renderMembers(list, total);
  renderTop(list);
}

function renderCategories(list, total) {
  const wrap = $('catWrap');
  if (!total) { wrap.innerHTML = '<div class="empty" style="width:100%">本月还没有支出记录</div>'; return; }
  const agg = new Map();
  for (const e of list) agg.set(e.category, (agg.get(e.category) || 0) + e.amountFen);
  const rows = [...agg.entries()].map(([name, fen]) => ({ name, fen }))
    .sort((a, b) => b.fen - a.fen);

  // SVG 圆环图
  const R = 52, C = 2 * Math.PI * R;
  let offset = 0;
  let segs = '';
  for (const r of rows) {
    const len = (r.fen / total) * C;
    const gap = rows.length > 1 ? 2.5 : 0;
    segs += `<circle cx="66" cy="66" r="${R}" fill="none" stroke="${CAT_META[r.name].color}" stroke-width="17" stroke-dasharray="${Math.max(len - gap, 0.5)} ${C}" stroke-dashoffset="${-offset}" stroke-linecap="butt"/>`;
    offset += len;
  }
  const donut = `<div class="donut-box"><svg width="132" height="132" viewBox="0 0 132 132">${segs}</svg><div class="donut-center"><small>共 ${rows.length} 类</small><b>${money(total)}</b></div></div>`;

  const legend = rows.map(r => {
    const pct = ((r.fen / total) * 100).toFixed(1);
    return `<div class="legend-row"><span class="legend-dot" style="background:${CAT_META[r.name].color}"></span><span class="legend-name">${r.name}</span><span class="legend-amt">¥${fmtFen(r.fen)}</span><span class="legend-pct">${pct}%</span></div>`;
  }).join('');
  wrap.innerHTML = donut + `<div class="cat-legend">${legend}</div>`;
}

function renderMembers(list, total) {
  const wrap = $('memberWrap');
  if (!total) { wrap.innerHTML = '<div class="empty">暂无数据</div>'; return; }
  const agg = new Map();
  for (const e of list) agg.set(e.member, (agg.get(e.member) || 0) + e.amountFen);
  const rows = [...agg.entries()].sort((a, b) => b[1] - a[1]);
  const max = rows[0][1];
  wrap.innerHTML = rows.map(([name, fen]) => {
    const pct = ((fen / total) * 100).toFixed(1);
    const w = ((fen / max) * 100).toFixed(1);
    return `<div class="member-row"><div class="member-head"><span class="m-name">${name}</span><span class="m-amt">¥${fmtFen(fen)}</span><span class="m-pct">${pct}%</span></div><div class="m-bar"><i style="width:${w}%;background:${memberColor(name)}"></i></div></div>`;
  }).join('');
}

function renderTop(list) {
  const wrap = $('topList');
  const top = [...list].sort((a, b) => b.amountFen - a.amountFen).slice(0, 3);
  if (!top.length) { wrap.innerHTML = '<div class="empty">暂无数据</div>'; return; }
  wrap.innerHTML = top.map(e => `<div class="top-item"><span class="legend-dot" style="background:${CAT_META[e.category].color}"></span><span>${escapeHtml(e.note || e.category)}</span><span class="t-meta">${e.member} · ${e.date.slice(5).replace('-', '/')}</span><span class="t-amt">${money(e.amountFen)}</span></div>`).join('');
}

/* ================= 账单渲染 ================= */
function renderBills() {
  const q = state.search.trim().toLowerCase();
  let list = [...expenses].sort((a, b) => b.date.localeCompare(a.date) || a.id.localeCompare(b.id));
  if (state.billMember !== 'all') list = list.filter(e => e.member === state.billMember);
  if (q) {
    list = list.filter(e =>
      (e.note || '').toLowerCase().includes(q) ||
      e.category.includes(q) ||
      e.member.includes(q) ||
      fmtFen(e.amountFen).includes(q) ||
      e.date.includes(q)
    );
  }

  const wrap = $('billList');
  if (!list.length) {
    wrap.innerHTML = `<div class="card"><div class="empty">${expenses.length ? '没有找到匹配的账单' : '还没有账单，点下方 + 记一笔'}</div></div>`;
    return;
  }
  const groups = new Map();
  for (const e of list) {
    if (!groups.has(e.date)) groups.set(e.date, []);
    groups.get(e.date).push(e);
  }
  wrap.innerHTML = [...groups.entries()].map(([date, items]) => `
    <div class="bill-group">
      <div class="bill-date-head"><span>${dateLabel(date)}</span><span class="d-sum">共 ${money(sumFen(items))}</span></div>
      <div class="bill-card">${items.map(billItemHtml).join('')}</div>
    </div>`).join('');
  wrap.querySelectorAll('.bill-item').forEach(el =>
    el.addEventListener('click', () => openSheet(el.dataset.id)));
}

function billItemHtml(e) {
  const meta = CAT_META[e.category];
  return `<div class="bill-item" data-id="${e.id}">
    <span class="b-icon" style="background:${meta.color}1c;color:${meta.color}">${iconSvg(e.category)}</span>
    <span class="b-info"><span class="b-note">${escapeHtml(e.note || e.category)}</span><span class="b-meta">${e.member} · ${e.category}</span></span>
    <span class="b-amt">${money(e.amountFen)}</span>
  </div>`;
}

function iconSvg(cat) {
  const m = CAT_META[cat];
  return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="${m.icon}"/></svg>`;
}
function escapeHtml(s) {
  return s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

/* ================= 记账 / 编辑弹层 ================= */
function buildFormChips() {
  $('fMember').innerHTML = FIXTURE.members.map(m =>
    `<button type="button" class="pick pick-row" data-member="${m}"><span class="cdot" style="background:${memberColor(m)}"></span>${m}</button>`).join('');
  $('fCategory').innerHTML = FIXTURE.categories.map(c =>
    `<button type="button" class="pick" data-cat="${c}">${iconSvg(c)}${c}</button>`).join('');
  $('fMember').querySelectorAll('.pick').forEach(b =>
    b.addEventListener('click', () => { selectChip('fMember', b, 'member'); }));
  $('fCategory').querySelectorAll('.pick').forEach(b =>
    b.addEventListener('click', () => { selectChip('fCategory', b, 'cat'); }));
  // 账单页成员筛选
  $('memberFilter').innerHTML = ['all', ...FIXTURE.members].map(m =>
    `<button class="fchip${m === 'all' ? ' active' : ''}" data-m="${m}">${m === 'all' ? '全部成员' : m}</button>`).join('');
  $('memberFilter').querySelectorAll('.fchip').forEach(b =>
    b.addEventListener('click', () => {
      state.billMember = b.dataset.m;
      $('memberFilter').querySelectorAll('.fchip').forEach(x => x.classList.toggle('active', x === b));
      renderBills();
    }));
}
function selectChip(containerId, btn, key) {
  $(containerId).querySelectorAll('.pick').forEach(x => x.classList.toggle('active', x === btn));
}
const pickedMember = () => $('fMember').querySelector('.pick.active')?.dataset.member;
const pickedCategory = () => $('fCategory').querySelector('.pick.active')?.dataset.cat;

let sheetOpen = false;
function openSheet(id) {
  state.editingId = id || null;
  const e = id ? expenses.find(x => x.id === id) : null;
  $('sheetTitle').textContent = e ? '修改账单' : '记一笔';
  $('deleteBtn').classList.toggle('hidden', !e);
  $('deleteBtn').textContent = '删除';
  $('deleteBtn').classList.remove('confirm');
  clearErrors();
  $('fAmount').value = e ? plainFen(e.amountFen) : '';
  $('fDate').value = e ? e.date : TODAY;
  $('fNote').value = e ? e.note : '';
  $('fMember').querySelectorAll('.pick').forEach(b =>
    b.classList.toggle('active', b.dataset.member === (e ? e.member : FIXTURE.members[0])));
  $('fCategory').querySelectorAll('.pick').forEach(b =>
    b.classList.toggle('active', b.dataset.cat === (e ? e.category : FIXTURE.categories[0])));
  showSheet(true);
  setTimeout(() => $('fAmount').focus(), 300);
}
function showSheet(open) {
  sheetOpen = open;
  const mask = $('sheetMask'), sheet = $('sheet');
  if (open) {
    mask.classList.remove('hidden'); sheet.classList.remove('hidden');
    requestAnimationFrame(() => { mask.classList.add('show'); sheet.classList.add('show'); });
  } else {
    mask.classList.remove('show'); sheet.classList.remove('show');
    setTimeout(() => { mask.classList.add('hidden'); sheet.classList.add('hidden'); }, 280);
  }
}

function clearErrors() {
  $('amountError').classList.add('hidden');
  $('dateError').classList.add('hidden');
}
function showError(elId, msg) {
  const el = $(elId);
  el.textContent = msg;
  el.classList.remove('hidden');
}

$('expenseForm').addEventListener('submit', ev => {
  ev.preventDefault();
  clearErrors();
  const amt = parseAmountToFen($('fAmount').value);
  const date = $('fDate').value;
  let bad = false;
  if (amt.error) { showError('amountError', amt.error); bad = true; }
  if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date) || isNaN(new Date(date + 'T00:00:00').getTime())) {
    showError('dateError', '请选择有效的日期');
    bad = true;
  }
  if (bad) return;

  const data = {
    date, amountFen: amt.fen,
    member: pickedMember() || FIXTURE.members[0],
    category: pickedCategory() || FIXTURE.categories[0],
    note: $('fNote').value.trim()
  };
  if (state.editingId) {
    const e = expenses.find(x => x.id === state.editingId);
    Object.assign(e, data);
    toast('账单已修改');
  } else {
    expenses.push({ id: 'E' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), ...data });
    toast('已记下 ' + money(data.amountFen));
  }
  state.month = monthOf(data.date);
  save();
  showSheet(false);
  renderAll();
});

let deleteTimer = null;
$('deleteBtn').addEventListener('click', () => {
  const btn = $('deleteBtn');
  if (!btn.classList.contains('confirm')) {
    btn.classList.add('confirm');
    btn.textContent = '确认删除？';
    deleteTimer = setTimeout(() => { btn.classList.remove('confirm'); btn.textContent = '删除'; }, 3000);
    return;
  }
  clearTimeout(deleteTimer);
  expenses = expenses.filter(x => x.id !== state.editingId);
  save();
  showSheet(false);
  renderAll();
  toast('账单已删除');
});

/* ================= Toast ================= */
let toastTimer = null;
function toast(msg) {
  const t = $('toast');
  t.textContent = msg;
  t.classList.remove('hidden');
  requestAnimationFrame(() => t.classList.add('show'));
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    t.classList.remove('show');
    setTimeout(() => t.classList.add('hidden'), 250);
  }, 1800);
}

/* ================= 导航 ================= */
function switchTab(tab) {
  state.tab = tab;
  $('page-overview').classList.toggle('hidden', tab !== 'overview');
  $('page-bills').classList.toggle('hidden', tab !== 'bills');
  document.querySelectorAll('.tab').forEach(b => b.classList.toggle('active', b.dataset.tab === tab));
  $('monthNav').classList.toggle('hidden', tab !== 'overview');
  window.scrollTo(0, 0);
}
document.querySelectorAll('.tab').forEach(b => b.addEventListener('click', () => switchTab(b.dataset.tab)));
$('addBtn').addEventListener('click', () => openSheet(null));
$('sheetMask').addEventListener('click', () => showSheet(false));
$('prevMonth').addEventListener('click', () => { state.month = shiftMonth(state.month, -1); renderOverview(); });
$('nextMonth').addEventListener('click', () => { state.month = shiftMonth(state.month, 1); renderOverview(); });
$('searchInput').addEventListener('input', ev => { state.search = ev.target.value; renderBills(); });
document.addEventListener('keydown', ev => { if (ev.key === 'Escape' && sheetOpen) showSheet(false); });

/* ================= 启动 ================= */
function renderAll() { renderOverview(); renderBills(); }
load();
buildFormChips();
renderAll();
switchTab('overview');
