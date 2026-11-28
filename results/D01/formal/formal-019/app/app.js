const STORAGE_KEY = 'xiaoman-ledger-v1';
const BUSINESS_DATE = '2026-11-28';

const categoryMeta = {
  '餐饮': { icon: '🥢', color: '#d19b45', pale: '#f7edda' },
  '日用': { icon: '🧺', color: '#789879', pale: '#e8f0e8' },
  '交通': { icon: '🚗', color: '#668ca2', pale: '#e4eff4' },
  '教育': { icon: '📚', color: '#9a7aaf', pale: '#eee8f2' },
  '健康': { icon: '✚', color: '#c77871', pale: '#f5e6e3' },
  '居住': { icon: '⌂', color: '#897459', pale: '#eee9e1' }
};
const memberColors = ['#bd755f', '#557c6a', '#7e7499', '#b58c45'];

let state = { members: [], categories: [], expenses: [] };
let selectedMonth = BUSINESS_DATE.slice(0, 7);
let activeView = 'overview';
let toastTimer;

const $ = (selector) => document.querySelector(selector);
const $$ = (selector) => [...document.querySelectorAll(selector)];

async function init() {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved) {
      state = JSON.parse(saved);
    } else {
      const response = await fetch('fixture.json');
      if (!response.ok) throw new Error('无法读取初始数据');
      const fixture = await response.json();
      state = { members: fixture.members, categories: fixture.categories, expenses: fixture.expenses };
      persist();
    }
  } catch (error) {
    console.error(error);
    state = { members: ['林岚', '陈宇', '小禾'], categories: Object.keys(categoryMeta), expenses: [] };
  }
  bindEvents();
  buildFormOptions();
  setGreeting();
  renderAll();
}

function persist() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}

function setGreeting() {
  const hour = new Date().getHours();
  $('#greeting').textContent = hour < 11 ? '早上好' : hour < 14 ? '中午好' : hour < 19 ? '下午好' : '晚上好';
}

function formatMoney(fen, withSymbol = true) {
  const value = (Number(fen || 0) / 100).toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return `${withSymbol ? '¥' : ''}${value}`;
}

function parseAmountToFen(raw) {
  const value = String(raw).trim().replace(/,/g, '');
  if (!/^\d+(\.\d{1,2})?$/.test(value)) return null;
  const [yuan, decimal = ''] = value.split('.');
  const fen = Number(yuan) * 100 + Number(decimal.padEnd(2, '0'));
  return Number.isSafeInteger(fen) && fen > 0 && fen <= 999999999 ? fen : null;
}

function monthExpenses() {
  return state.expenses.filter(item => item.date.startsWith(selectedMonth));
}

function sum(items) {
  return items.reduce((total, item) => total + item.amount_fen, 0);
}

function formatMonth(value) {
  const [year, month] = value.split('-');
  return `${year} 年 ${Number(month)} 月`;
}

function shiftMonth(delta) {
  const [year, month] = selectedMonth.split('-').map(Number);
  const date = new Date(year, month - 1 + delta, 1);
  selectedMonth = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
  renderAll();
}

function renderAll() {
  $('#monthLabel').innerHTML = `${formatMonth(selectedMonth)} <span>⌄</span>`;
  $('#monthPicker').value = selectedMonth;
  $('#navCount').textContent = state.expenses.length;
  $('#familyCount').textContent = `${state.members.length} 位成员`;
  renderAvatars();
  renderOverview();
  renderBills();
}

function renderAvatars() {
  $('#sidebarAvatars').innerHTML = state.members.map((name, index) =>
    `<span class="avatar" style="background:${memberColors[index % memberColors.length]}">${escapeHtml(name.slice(-1))}</span>`
  ).join('');
}

function renderOverview() {
  const items = monthExpenses().sort((a, b) => b.date.localeCompare(a.date));
  const total = sum(items);
  $('#monthTotal').textContent = formatMoney(total, false);
  $('#expenseCount').textContent = items.length;
  const days = selectedMonth === BUSINESS_DATE.slice(0, 7) ? Number(BUSINESS_DATE.slice(8, 10)) : new Date(Number(selectedMonth.slice(0, 4)), Number(selectedMonth.slice(5, 7)), 0).getDate();
  $('#dailyAverage').textContent = formatMoney(Math.round(total / days));
  renderInsight(items, total);
  renderCategories(items, total);
  renderMembers(items, total);
  renderExpenseRows($('#recentExpenses'), items.slice(0, 5), true);
}

function renderInsight(items, total) {
  const insight = $('#heroInsight');
  if (!items.length) {
    insight.innerHTML = '<div class="insight-icon">✦</div><p><span>本月小结</span><strong>还没有账单，记下第一笔吧</strong></p>';
    return;
  }
  const previous = previousMonth(selectedMonth);
  const previousTotal = sum(state.expenses.filter(item => item.date.startsWith(previous)));
  let message = '记录得很完整，继续保持';
  let icon = '✓';
  if (previousTotal) {
    const rate = Math.round(Math.abs(total - previousTotal) / previousTotal * 100);
    if (total < previousTotal) { message = `比上月少花 ${rate}%`; icon = '↘'; }
    else if (total > previousTotal) { message = `比上月多花 ${rate}%`; icon = '↗'; }
    else message = '与上月支出持平';
  }
  insight.innerHTML = `<div class="insight-icon">${icon}</div><p><span>本月小结</span><strong>${message}</strong></p>`;
}

function previousMonth(month) {
  const [year, value] = month.split('-').map(Number);
  const date = new Date(year, value - 2, 1);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
}

function renderCategories(items, total) {
  const data = state.categories.map(category => ({
    category,
    amount: sum(items.filter(item => item.category === category))
  })).sort((a, b) => b.amount - a.amount);
  const active = data.filter(item => item.amount > 0);
  $('#topCategory').textContent = active[0]?.category || '—';
  let cursor = 0;
  const segments = active.map(item => {
    const start = cursor;
    cursor += total ? item.amount / total * 100 : 0;
    return `${categoryMeta[item.category]?.color || '#999'} ${start.toFixed(2)}% ${cursor.toFixed(2)}%`;
  });
  $('#categoryDonut').style.background = segments.length ? `conic-gradient(${segments.join(',')})` : '#eeece6';
  $('#categoryList').innerHTML = data.map(item => {
    const percent = total ? Math.round(item.amount / total * 100) : 0;
    const meta = categoryMeta[item.category] || { color: '#888' };
    return `<div class="category-row">
      <span class="category-name"><i style="background:${meta.color}"></i>${escapeHtml(item.category)}</span>
      <span class="progress"><i style="width:${percent}%;background:${meta.color}"></i></span>
      <strong>${formatMoney(item.amount)}</strong>
    </div>`;
  }).join('');
}

function renderMembers(items, total) {
  $('#memberList').innerHTML = state.members.map((member, index) => {
    const memberItems = items.filter(item => item.member === member);
    const amount = sum(memberItems);
    const percent = total ? Math.round(amount / total * 100) : 0;
    return `<div class="member-card">
      <span class="avatar" style="background:${memberColors[index % memberColors.length]}">${escapeHtml(member.slice(-1))}</span>
      <p><strong>${escapeHtml(member)}</strong><span>${memberItems.length} 笔支出</span></p>
      <span class="member-total">${formatMoney(amount)}<small>占 ${percent}%</small></span>
    </div>`;
  }).join('');
}

function expenseRow(item, showDate = false) {
  const meta = categoryMeta[item.category] || { icon: '·', color: '#777', pale: '#eee' };
  return `<div class="expense-item" data-id="${escapeHtml(item.id)}">
    <span class="category-icon" style="background:${meta.pale};color:${meta.color}">${meta.icon}</span>
    <span class="expense-main"><strong>${escapeHtml(item.note || item.category)}</strong><span>${escapeHtml(item.category)}${showDate ? ` · ${formatShortDate(item.date)}` : ''}</span></span>
    <span class="expense-member">${escapeHtml(item.member)}</span>
    <strong class="expense-amount">−${formatMoney(item.amount_fen)}</strong>
    <button class="edit-expense" data-edit="${escapeHtml(item.id)}" aria-label="编辑 ${escapeHtml(item.note || item.category)}"><svg viewBox="0 0 24 24"><path d="m4 16-.8 4.8L8 20l11-11-4-4L4 16Z"/><path d="m13 7 4 4"/></svg></button>
  </div>`;
}

function renderExpenseRows(container, items, showDate = false) {
  container.innerHTML = items.length ? items.map(item => expenseRow(item, showDate)).join('') : emptyState('这个月还没有账单', '点击“记一笔”，开始记录家庭支出');
}

function renderBills() {
  const query = $('#searchInput')?.value.trim().toLowerCase() || '';
  const member = $('#memberFilter')?.value || '';
  const category = $('#categoryFilter')?.value || '';
  const items = state.expenses.filter(item =>
    (!query || `${item.note} ${item.member} ${item.category}`.toLowerCase().includes(query)) &&
    (!member || item.member === member) && (!category || item.category === category)
  ).sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id));

  $('#billResultCount').textContent = items.length;
  $('#billResultTotal').textContent = `合计 ${formatMoney(sum(items))}`;
  if (!items.length) {
    $('#allExpenses').innerHTML = emptyState('没有找到匹配的账单', '换个关键词或清除筛选试试');
    return;
  }
  const groups = items.reduce((result, item) => {
    const month = item.date.slice(0, 7);
    (result[month] ||= []).push(item);
    return result;
  }, {});
  $('#allExpenses').innerHTML = Object.entries(groups).map(([month, group]) => `
    <section class="date-group">
      <div class="date-group-title"><strong>${formatMonth(month)}</strong><span>${group.length} 笔 · ${formatMoney(sum(group))}</span></div>
      ${group.map(item => expenseRow(item, true)).join('')}
    </section>`).join('');
}

function emptyState(title, copy) {
  return `<div class="empty-state"><i>⌁</i><strong>${title}</strong><p>${copy}</p></div>`;
}

function formatShortDate(dateString) {
  const date = new Date(`${dateString}T00:00:00`);
  const weekdays = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
  return `${Number(dateString.slice(5, 7))}月${Number(dateString.slice(8, 10))}日 ${weekdays[date.getDay()]}`;
}

function buildFormOptions() {
  const memberOptions = state.members.map(name => `<option value="${escapeHtml(name)}">${escapeHtml(name)}</option>`).join('');
  $('#memberInput').innerHTML = memberOptions;
  $('#memberFilter').innerHTML = '<option value="">全部成员</option>' + memberOptions;
  $('#categoryFilter').innerHTML = '<option value="">全部类别</option>' + state.categories.map(name => `<option value="${escapeHtml(name)}">${escapeHtml(name)}</option>`).join('');
  $('#categoryOptions').innerHTML = state.categories.map((name, index) => {
    const meta = categoryMeta[name] || { icon: '·' };
    return `<div class="category-option"><input type="radio" name="category" id="category-${index}" value="${escapeHtml(name)}"><label for="category-${index}"><i>${meta.icon}</i>${escapeHtml(name)}</label></div>`;
  }).join('');
}

function switchView(view) {
  activeView = view;
  $$('.view').forEach(element => element.classList.toggle('active', element.id === `${view}View`));
  $$('[data-view]').forEach(button => button.classList.toggle('active', button.dataset.view === view));
  $('#pageTitle').textContent = view === 'overview' ? '这个月，家里花了多少？' : '每一笔，都清清楚楚';
  $('#greeting').textContent = view === 'overview' ? getGreeting() : '账单明细';
  $('#monthSwitcher').style.display = view === 'overview' ? 'flex' : 'none';
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function getGreeting() {
  const hour = new Date().getHours();
  return hour < 11 ? '早上好' : hour < 14 ? '中午好' : hour < 19 ? '下午好' : '晚上好';
}

function openModal(item = null) {
  clearErrors();
  $('#expenseForm').reset();
  $('#expenseId').value = item?.id || '';
  $('#modalKicker').textContent = item ? '修正记录' : '记录生活';
  $('#modalTitle').textContent = item ? '编辑这笔支出' : '记一笔支出';
  $('#deleteExpenseBtn').classList.toggle('visible', Boolean(item));
  if (item) {
    $('#amountInput').value = (item.amount_fen / 100).toFixed(2);
    $('#dateInput').value = item.date;
    $('#memberInput').value = item.member;
    $('#noteInput').value = item.note;
    const radio = $(`input[name="category"][value="${CSS.escape(item.category)}"]`);
    if (radio) radio.checked = true;
  } else {
    const monthEnd = new Date(Number(selectedMonth.slice(0,4)), Number(selectedMonth.slice(5,7)), 0).getDate();
    const suggestedDay = selectedMonth === BUSINESS_DATE.slice(0,7) ? Number(BUSINESS_DATE.slice(8,10)) : monthEnd;
    $('#dateInput').value = `${selectedMonth}-${String(suggestedDay).padStart(2, '0')}`;
    $('#memberInput').value = state.members[0] || '';
  }
  $('#expenseModal').classList.add('open');
  $('#expenseModal').setAttribute('aria-hidden', 'false');
  document.body.style.overflow = 'hidden';
  setTimeout(() => $('#amountInput').focus(), 100);
}

function closeModal() {
  $('#expenseModal').classList.remove('open');
  $('#expenseModal').setAttribute('aria-hidden', 'true');
  document.body.style.overflow = '';
}

function clearErrors() {
  $$('.field-error').forEach(element => element.textContent = '');
}

function saveExpense(event) {
  event.preventDefault();
  clearErrors();
  const amount = parseAmountToFen($('#amountInput').value);
  const date = $('#dateInput').value;
  const member = $('#memberInput').value;
  const category = $('input[name="category"]:checked')?.value;
  let valid = true;
  if (!amount) { $('#amountError').textContent = '请输入大于 0 的金额，最多保留两位小数'; valid = false; }
  if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) { $('#dateError').textContent = '请选择有效日期'; valid = false; }
  if (!state.members.includes(member)) { $('#memberError').textContent = '请选择家庭成员'; valid = false; }
  if (!state.categories.includes(category)) { $('#categoryError').textContent = '请选择支出类别'; valid = false; }
  if (!valid) return;

  const id = $('#expenseId').value;
  const record = { id: id || makeId(), date, member, category, amount_fen: amount, note: $('#noteInput').value.trim() };
  if (id) {
    const index = state.expenses.findIndex(item => item.id === id);
    if (index >= 0) state.expenses[index] = record;
  } else {
    state.expenses.push(record);
  }
  selectedMonth = date.slice(0, 7);
  persist();
  renderAll();
  closeModal();
  showToast(id ? '账单已更新' : '记账成功');
}

function deleteExpense() {
  const id = $('#expenseId').value;
  if (!id) return;
  const item = state.expenses.find(expense => expense.id === id);
  if (!item || !confirm(`确定删除“${item.note || item.category}”这笔支出吗？`)) return;
  state.expenses = state.expenses.filter(expense => expense.id !== id);
  persist();
  renderAll();
  closeModal();
  showToast('账单已删除');
}

function makeId() {
  return `E${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}

function showToast(message) {
  clearTimeout(toastTimer);
  $('#toast p').textContent = message;
  $('#toast').classList.add('show');
  toastTimer = setTimeout(() => $('#toast').classList.remove('show'), 2400);
}

function escapeHtml(value = '') {
  return String(value).replace(/[&<>'"]/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;' }[character]));
}

function bindEvents() {
  $('#prevMonth').addEventListener('click', () => shiftMonth(-1));
  $('#nextMonth').addEventListener('click', () => shiftMonth(1));
  $('#monthLabel').addEventListener('click', () => {
    const picker = $('#monthPicker');
    if (typeof picker.showPicker === 'function') picker.showPicker(); else picker.click();
  });
  $('#monthPicker').addEventListener('change', event => { if (event.target.value) { selectedMonth = event.target.value; renderAll(); } });
  $('#addExpenseBtn').addEventListener('click', () => openModal());
  $('#mobileAddBtn').addEventListener('click', () => openModal());
  $('#viewAllBtn').addEventListener('click', () => switchView('bills'));
  $$('[data-view]').forEach(button => button.addEventListener('click', () => switchView(button.dataset.view)));
  $('#closeModal').addEventListener('click', closeModal);
  $('#cancelModal').addEventListener('click', closeModal);
  $('#expenseModal').addEventListener('click', event => { if (event.target === $('#expenseModal')) closeModal(); });
  $('#expenseForm').addEventListener('submit', saveExpense);
  $('#deleteExpenseBtn').addEventListener('click', deleteExpense);
  document.addEventListener('keydown', event => { if (event.key === 'Escape' && $('#expenseModal').classList.contains('open')) closeModal(); });
  document.addEventListener('click', event => {
    const button = event.target.closest('[data-edit]');
    if (!button) return;
    const item = state.expenses.find(expense => expense.id === button.dataset.edit);
    if (item) openModal(item);
  });
  ['searchInput', 'memberFilter', 'categoryFilter'].forEach(id => {
    $(`#${id}`).addEventListener(id === 'searchInput' ? 'input' : 'change', renderBills);
  });
  $('#clearFilters').addEventListener('click', () => {
    $('#searchInput').value = '';
    $('#memberFilter').value = '';
    $('#categoryFilter').value = '';
    renderBills();
  });
  $('#amountInput').addEventListener('input', event => {
    event.target.value = event.target.value.replace(/[^\d.]/g, '').replace(/(\..*)\./g, '$1');
    $('#amountError').textContent = '';
  });
}

init();
