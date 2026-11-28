const STORAGE_KEY = 'hejia-expenses-v1';
const CATEGORY_META = {
  '餐饮': { color: '#e59a62', pale: '#faeadf', icon: '♨' },
  '日用': { color: '#e4c66d', pale: '#f8f1d9', icon: '▣' },
  '交通': { color: '#8daeb1', pale: '#e3edef', icon: '⌁' },
  '教育': { color: '#aaa1be', pale: '#ebe8f0', icon: '▤' },
  '健康': { color: '#d7a2a0', pale: '#f3e3e2', icon: '＋' },
  '居住': { color: '#6e927c', pale: '#e1ece4', icon: '⌂' }
};
const MEMBER_COLORS = ['#507561', '#d49a6a', '#869fa3'];

let appData = null;
let selectedMonth = '';
let activeView = 'overview';

const $ = (id) => document.getElementById(id);
const money = (fen, digits = 2) => new Intl.NumberFormat('zh-CN', { style: 'currency', currency: 'CNY', minimumFractionDigits: digits, maximumFractionDigits: digits }).format(fen / 100);
const escapeHtml = (value = '') => String(value).replace(/[&<>'"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;',"'":'&#39;','"':'&quot;'}[c]));
const monthOf = (date) => date.slice(0, 7);
const formatMonth = (month) => { const [y, m] = month.split('-'); return `${y}年${Number(m)}月`; };
const formatDate = (date) => { const d = new Date(`${date}T00:00:00`); return `${d.getMonth() + 1}月${d.getDate()}日`; };
const sum = (arr) => arr.reduce((total, item) => total + item.amount_fen, 0);

async function init() {
  const stored = localStorage.getItem(STORAGE_KEY);
  if (stored) {
    try { appData = JSON.parse(stored); } catch (_) { localStorage.removeItem(STORAGE_KEY); }
  }
  if (!appData) {
    const response = await fetch('fixture.json');
    if (!response.ok) throw new Error('无法读取初始账单');
    appData = await response.json();
    save();
  }
  selectedMonth = monthOf(appData.business_date);
  buildStaticOptions();
  bindEvents();
  render();
}

function save() { localStorage.setItem(STORAGE_KEY, JSON.stringify(appData)); }

function buildStaticOptions() {
  $('expenseMember').innerHTML = appData.members.map(m => `<option value="${escapeHtml(m)}">${escapeHtml(m)}</option>`).join('');
  $('recordsMember').innerHTML += appData.members.map(m => `<option value="${escapeHtml(m)}">${escapeHtml(m)}</option>`).join('');
  $('recordsCategory').innerHTML += appData.categories.map(c => `<option value="${escapeHtml(c)}">${escapeHtml(c)}</option>`).join('');
  $('categoryOptions').innerHTML = appData.categories.map((c, i) => `<label class="category-option"><input type="radio" name="category" value="${escapeHtml(c)}" ${i === 0 ? 'checked' : ''}><span><i>${CATEGORY_META[c]?.icon || '•'}</i>${escapeHtml(c)}</span></label>`).join('');
}

function bindEvents() {
  document.querySelectorAll('.nav-item').forEach(btn => btn.addEventListener('click', () => switchView(btn.dataset.view)));
  $('viewAllBtn').addEventListener('click', () => switchView('records'));
  $('addExpenseBtn').addEventListener('click', () => openModal());
  $('closeModal').addEventListener('click', closeModal);
  $('cancelModal').addEventListener('click', closeModal);
  $('expenseModal').addEventListener('click', e => { if (e.target === $('expenseModal')) closeModal(); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && !$('expenseModal').hidden) closeModal(); });
  $('expenseForm').addEventListener('submit', submitExpense);
  $('prevMonth').addEventListener('click', () => shiftMonth(-1));
  $('nextMonth').addEventListener('click', () => shiftMonth(1));
  $('monthLabel').addEventListener('click', () => { $('monthPicker').showPicker?.(); });
  $('monthPicker').addEventListener('change', e => { if (e.target.value) { selectedMonth = e.target.value; renderOverview(); } });
  ['searchInput', 'recordsMonth', 'recordsMember', 'recordsCategory'].forEach(id => $(id).addEventListener(id === 'searchInput' ? 'input' : 'change', renderRecords));
}

function switchView(view) {
  activeView = view;
  document.querySelectorAll('.view').forEach(v => v.classList.toggle('active', v.id === `${view}View`));
  document.querySelectorAll('.nav-item').forEach(v => v.classList.toggle('active', v.dataset.view === view));
  $('pageEyebrow').textContent = view === 'overview' ? '家庭财务概览' : '账单管理';
  $('pageTitle').textContent = view === 'overview' ? '这个月，钱都花在哪儿了？' : '每一笔，都清清楚楚';
  if (view === 'records') renderRecords();
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function render() {
  const months = [...new Set(appData.expenses.map(e => monthOf(e.date)))].sort().reverse();
  if (!months.includes(selectedMonth)) months.unshift(selectedMonth);
  $('recordsMonth').innerHTML = `<option value="">全部月份</option>${months.map(m => `<option value="${m}">${formatMonth(m)}</option>`).join('')}`;
  renderOverview();
  renderRecords();
}

function renderOverview() {
  const records = appData.expenses.filter(e => monthOf(e.date) === selectedMonth).sort((a,b) => b.date.localeCompare(a.date));
  const total = sum(records);
  const prev = shiftMonthValue(selectedMonth, -1);
  const prevTotal = sum(appData.expenses.filter(e => monthOf(e.date) === prev));
  $('monthLabel').textContent = formatMonth(selectedMonth);
  $('monthPicker').value = selectedMonth;
  $('monthTotal').textContent = money(total);
  $('recordCount').textContent = `${records.length} 笔`;
  const [year, month] = selectedMonth.split('-').map(Number);
  const isCurrent = selectedMonth === monthOf(appData.business_date);
  const days = isCurrent ? Number(appData.business_date.slice(8,10)) : new Date(year, month, 0).getDate();
  $('dailyAverage').textContent = money(days ? Math.round(total / days) : 0);
  $('largestExpense').textContent = money(records.length ? Math.max(...records.map(e => e.amount_fen)) : 0);
  $('monthSummary').textContent = total === 0 ? '本月暂无支出' : prevTotal === 0 ? '开始记录这个月的家庭开支' : `${total >= prevTotal ? '比上月多' : '比上月少'} ${money(Math.abs(total - prevTotal))}`;
  renderCategories(records, total);
  renderMembers(records, total);
  renderRecordList($('recentRecords'), records.slice(0, 5));
}

function renderCategories(records, total) {
  const stats = appData.categories.map(name => ({ name, amount: sum(records.filter(r => r.category === name)) })).sort((a,b) => b.amount - a.amount);
  const active = stats.filter(s => s.amount > 0);
  let start = 0;
  const segments = active.map(s => { const pct = total ? s.amount / total * 100 : 0; const segment = `${CATEGORY_META[s.name].color} ${start}% ${start + pct}%`; start += pct; return segment; });
  $('categoryDonut').style.background = active.length ? `conic-gradient(${segments.join(',')})` : '#eceee9';
  $('donutTotal').textContent = money(total, 0);
  $('topCategoryHint').textContent = active.length ? `${active[0].name}占比最高` : '暂无分类数据';
  $('categoryList').innerHTML = stats.map(s => `<div class="category-row"><span class="dot" style="background:${CATEGORY_META[s.name].color}"></span><span>${s.name}</span><strong>${money(s.amount)}<small>${total ? Math.round(s.amount / total * 100) : 0}%</small></strong></div>`).join('');
}

function renderMembers(records, total) {
  const stats = appData.members.map((name, i) => ({ name, color: MEMBER_COLORS[i % MEMBER_COLORS.length], amount: sum(records.filter(r => r.member === name)) }));
  const max = Math.max(0, ...stats.map(s => s.amount));
  $('memberList').innerHTML = stats.map(s => `<div class="member-row"><div class="member-top"><span class="avatar" style="background:${s.color}">${escapeHtml(s.name[0])}</span><span class="member-name">${escapeHtml(s.name)}</span><strong class="member-amount">${money(s.amount)}</strong></div><div class="bar-track"><div class="bar-fill" style="width:${max ? s.amount / max * 100 : 0}%;background:${s.color}"></div></div></div>`).join('');
}

function renderRecordList(container, records) {
  if (!records.length) { container.innerHTML = '<div class="empty-state"><span>⌁</span>还没有符合条件的账单</div>'; return; }
  container.innerHTML = records.map(r => {
    const meta = CATEGORY_META[r.category] || { color:'#888', pale:'#eee', icon:'•' };
    return `<article class="record-row"><span class="category-icon" style="color:${meta.color};background:${meta.pale}">${meta.icon}</span><div class="record-note"><strong>${escapeHtml(r.note || r.category)}</strong><small>${escapeHtml(r.category)}</small></div><span class="record-member"><i class="mini-avatar">${escapeHtml(r.member[0])}</i>${escapeHtml(r.member)}</span><time class="record-date">${formatDate(r.date)}</time><strong class="record-amount">−${money(r.amount_fen)}</strong><button class="edit-btn" data-edit="${escapeHtml(r.id)}" aria-label="编辑账单">✎</button></article>`;
  }).join('');
  container.querySelectorAll('[data-edit]').forEach(btn => btn.addEventListener('click', () => openModal(btn.dataset.edit)));
}

function renderRecords() {
  if (!appData) return;
  const q = $('searchInput').value.trim().toLowerCase();
  const month = $('recordsMonth').value;
  const member = $('recordsMember').value;
  const category = $('recordsCategory').value;
  const records = appData.expenses.filter(r => (!q || `${r.note} ${r.member} ${r.category}`.toLowerCase().includes(q)) && (!month || monthOf(r.date) === month) && (!member || r.member === member) && (!category || r.category === category)).sort((a,b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id));
  $('filterResult').textContent = `找到 ${records.length} 笔账单`;
  $('filterTotal').textContent = `合计 ${money(sum(records))}`;
  renderRecordList($('allRecords'), records);
}

function openModal(id = null) {
  $('expenseForm').reset();
  $('amountError').textContent = '';
  $('categoryError').textContent = '';
  $('expenseId').value = id || '';
  const record = id ? appData.expenses.find(e => e.id === id) : null;
  $('modalEyebrow').textContent = record ? '修改账单' : '轻松记账';
  $('modalTitle').textContent = record ? '编辑这笔支出' : '记一笔支出';
  $('saveExpense').textContent = record ? '保存修改' : '保存这笔支出';
  $('amount').value = record ? (record.amount_fen / 100).toFixed(2) : '';
  $('expenseDate').value = record?.date || appData.business_date;
  $('expenseMember').value = record?.member || appData.members[0];
  $('expenseNote').value = record?.note || '';
  const category = record?.category || appData.categories[0];
  const radio = document.querySelector(`input[name="category"][value="${CSS.escape(category)}"]`);
  if (radio) radio.checked = true;
  $('expenseModal').hidden = false;
  document.body.style.overflow = 'hidden';
  setTimeout(() => $('amount').focus(), 50);
}

function closeModal() {
  $('expenseModal').hidden = true;
  document.body.style.overflow = '';
}

function submitExpense(event) {
  event.preventDefault();
  const amountText = $('amount').value.trim();
  const amount = Number(amountText);
  const category = document.querySelector('input[name="category"]:checked')?.value;
  let valid = true;
  $('amountError').textContent = '';
  $('categoryError').textContent = '';
  if (!amountText || !Number.isFinite(amount) || amount <= 0) { $('amountError').textContent = '请输入大于 0 的有效金额'; valid = false; }
  else if (!/^\d+(\.\d{1,2})?$/.test(amountText) || amount > 9999999.99) { $('amountError').textContent = '金额最多保留两位小数，且不能超过 9999999.99 元'; valid = false; }
  if (!$('expenseDate').value) { showToast('请选择账单日期'); valid = false; }
  if (!category) { $('categoryError').textContent = '请选择一个支出类别'; valid = false; }
  if (!valid) return;
  const id = $('expenseId').value;
  const expense = {
    id: id || `E${Date.now()}`,
    date: $('expenseDate').value,
    member: $('expenseMember').value,
    category,
    amount_fen: Math.round(amount * 100),
    note: $('expenseNote').value.trim()
  };
  if (id) appData.expenses[appData.expenses.findIndex(e => e.id === id)] = expense;
  else appData.expenses.push(expense);
  save();
  selectedMonth = monthOf(expense.date);
  render();
  closeModal();
  showToast(id ? '账单已修改' : '已记下这笔支出');
}

function shiftMonthValue(month, amount) {
  const [year, m] = month.split('-').map(Number);
  const date = new Date(year, m - 1 + amount, 1);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
}
function shiftMonth(amount) { selectedMonth = shiftMonthValue(selectedMonth, amount); renderOverview(); }
let toastTimer;
function showToast(message) { clearTimeout(toastTimer); $('toast').textContent = message; $('toast').classList.add('show'); toastTimer = setTimeout(() => $('toast').classList.remove('show'), 2200); }

init().catch(error => { document.body.innerHTML = `<div class="empty-state"><span>!</span>${escapeHtml(error.message)}，请通过本地服务器打开页面。</div>`; });
