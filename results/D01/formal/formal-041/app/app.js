const STORAGE_KEY = 'xiaoman-family-ledger-v1';

const categoryMeta = {
  '餐饮': { icon: '餐', color: '#e6aa76', pale: '#f8ece0' },
  '日用': { icon: '用', color: '#8ba9a2', pale: '#eaf1ef' },
  '交通': { icon: '行', color: '#e4c76f', pale: '#f7f1dc' },
  '教育': { icon: '学', color: '#829b6b', pale: '#ebf0e4' },
  '健康': { icon: '健', color: '#d79b91', pale: '#f7eae7' },
  '居住': { icon: '家', color: '#8f9fc1', pale: '#eaedf5' }
};
const memberColors = ['#477b65', '#d09565', '#899d70', '#879cb8'];
let state = { businessDate: '', members: [], categories: [], expenses: [] };
let selectedMonth = '';
let activeView = 'overview';
let toastTimer;

const $ = selector => document.querySelector(selector);
const $$ = selector => [...document.querySelectorAll(selector)];
const yuan = fen => new Intl.NumberFormat('zh-CN', { style: 'currency', currency: 'CNY' }).format(fen / 100);
const shortYuan = fen => fen >= 100000 ? `¥${(fen / 10000).toFixed(1)}k` : `¥${(fen / 100).toLocaleString('zh-CN', { maximumFractionDigits: 0 })}`;
const monthOf = date => date.slice(0, 7);
const monthName = month => { const [y, m] = month.split('-'); return `${y}年${Number(m)}月`; };
const dateLabel = date => { const d = new Date(`${date}T00:00:00`); return `${d.getMonth() + 1}月${d.getDate()}日`; };
const memberColor = name => memberColors[Math.max(0, state.members.indexOf(name)) % memberColors.length];

async function init() {
  const saved = localStorage.getItem(STORAGE_KEY);
  let restored = false;
  if (saved) {
    try { state = JSON.parse(saved); restored = true; } catch (_) { localStorage.removeItem(STORAGE_KEY); }
  }
  if (!restored) {
    try {
      const fixture = await fetch('fixture.json').then(r => { if (!r.ok) throw new Error(); return r.json(); });
      state = { businessDate: fixture.business_date, members: fixture.members, categories: fixture.categories, expenses: fixture.expenses };
      persist();
    } catch (_) {
      showToast('示例账单加载失败，请通过本地服务器打开');
      state = { businessDate: new Date().toISOString().slice(0, 10), members: ['我'], categories: Object.keys(categoryMeta), expenses: [] };
    }
  }
  selectedMonth = monthOf(state.businessDate);
  $('#date').max = state.businessDate;
  populateControls();
  bindEvents();
  renderAll();
}

function persist() { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); }

function populateControls() {
  $('#family-count').textContent = `${state.members.length} 位成员`;
  $('#sidebar-avatars').innerHTML = state.members.map((m, i) => `<i style="background:${memberColors[i % memberColors.length]}">${m.slice(-1)}</i>`).join('');
  $('#member').innerHTML = state.members.map(m => `<option>${m}</option>`).join('');
  $('#member-filter').innerHTML = '<option value="">全部成员</option>' + state.members.map(m => `<option>${m}</option>`).join('');
  $('#category-filter').innerHTML = '<option value="">全部分类</option>' + state.categories.map(c => `<option>${c}</option>`).join('');
  $('#category-picker').innerHTML = state.categories.map(c => {
    const meta = categoryMeta[c] || { icon: c[0] };
    return `<label class="category-choice"><input type="radio" name="category" value="${c}"><span><i>${meta.icon}</i>${c}</span></label>`;
  }).join('');
  updateMonthOptions();
}

function updateMonthOptions() {
  const months = [...new Set([...state.expenses.map(e => monthOf(e.date)), monthOf(state.businessDate)])].sort().reverse();
  const current = $('#month-filter').value;
  $('#month-filter').innerHTML = '<option value="">全部月份</option>' + months.map(m => `<option value="${m}">${monthName(m)}</option>`).join('');
  if (months.includes(current)) $('#month-filter').value = current;
}

function bindEvents() {
  $$('[data-view]').forEach(btn => btn.addEventListener('click', () => switchView(btn.dataset.view)));
  $('#view-all-btn').addEventListener('click', () => { $('#month-filter').value = selectedMonth; switchView('ledger'); renderLedger(); });
  $('#mobile-search-btn').addEventListener('click', () => { switchView('ledger'); setTimeout(() => $('#search-input').focus(), 100); });
  $('#add-expense-btn').addEventListener('click', () => openModal());
  $('#mobile-add-btn').addEventListener('click', () => openModal());
  $('#close-modal').addEventListener('click', closeModal);
  $('#cancel-modal').addEventListener('click', closeModal);
  $('#expense-modal').addEventListener('click', e => { if (e.target.id === 'expense-modal') closeModal(); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && !$('#expense-modal').hidden) closeModal(); });
  $('#expense-form').addEventListener('submit', saveExpense);
  $('#delete-expense').addEventListener('click', deleteExpense);
  $('#prev-month').addEventListener('click', () => shiftMonth(-1));
  $('#next-month').addEventListener('click', () => shiftMonth(1));
  ['search-input', 'month-filter', 'member-filter', 'category-filter'].forEach(id => $('#' + id).addEventListener(id === 'search-input' ? 'input' : 'change', renderLedger));
}

function switchView(view) {
  activeView = view;
  $$('.view').forEach(v => v.classList.toggle('active-view', v.id === `${view}-view`));
  $$('[data-view]').forEach(b => b.classList.toggle('active', b.dataset.view === view));
  $('#page-title').textContent = view === 'overview' ? '这个月，家里花得明明白白' : '每一笔，都找得到';
  if (view === 'ledger') renderLedger();
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function shiftMonth(delta) {
  const [y, m] = selectedMonth.split('-').map(Number);
  const d = new Date(y, m - 1 + delta, 1);
  selectedMonth = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  renderOverview();
}

function renderAll() { renderOverview(); renderLedger(); }

function renderOverview() {
  const list = state.expenses.filter(e => monthOf(e.date) === selectedMonth).sort((a, b) => b.date.localeCompare(a.date));
  const total = list.reduce((s, e) => s + e.amount_fen, 0);
  const isBusinessMonth = selectedMonth === monthOf(state.businessDate);
  const [year, month] = selectedMonth.split('-').map(Number);
  const days = isBusinessMonth ? Number(state.businessDate.slice(-2)) : new Date(year, month, 0).getDate();
  $('#month-label').textContent = monthName(selectedMonth);
  $('#month-caption').textContent = isBusinessMonth ? `数据截至 ${dateLabel(state.businessDate)}` : '整月统计';
  $('#month-total').textContent = yuan(total);
  $('#expense-count').textContent = list.length;
  $('#daily-average').textContent = yuan(days ? Math.round(total / days) : 0);
  renderCategories(list, total);
  renderMembers(list, total);
  renderTransactions($('#recent-list'), list.slice(0, 5));
}

function renderCategories(list, total) {
  const sums = state.categories.map(category => ({ category, amount: list.filter(e => e.category === category).reduce((s, e) => s + e.amount_fen, 0) })).sort((a, b) => b.amount - a.amount);
  let cursor = 0;
  const segments = sums.filter(x => x.amount).map(x => {
    const start = cursor; cursor += x.amount / total * 100;
    return `${(categoryMeta[x.category] || {}).color || '#999'} ${start}% ${cursor}%`;
  });
  $('#category-donut').style.background = total ? `conic-gradient(${segments.join(',')})` : 'conic-gradient(#e8e5dc 0 100%)';
  $('#donut-total').textContent = shortYuan(total);
  $('#top-category-tag').textContent = sums[0]?.amount ? `最高 · ${sums[0].category}` : '暂无支出';
  $('#category-legend').innerHTML = sums.map(x => `<div class="legend-row"><i style="background:${(categoryMeta[x.category] || {}).color}"></i><span>${x.category}</span><b>${total ? Math.round(x.amount / total * 100) : 0}%</b></div>`).join('');
}

function renderMembers(list, total) {
  const sums = state.members.map(member => ({ member, amount: list.filter(e => e.member === member).reduce((s, e) => s + e.amount_fen, 0) })).sort((a, b) => b.amount - a.amount);
  const max = Math.max(...sums.map(x => x.amount), 1);
  $('#member-list').innerHTML = sums.map(x => {
    const color = memberColor(x.member), percent = total ? Math.round(x.amount / total * 100) : 0;
    return `<div class="member-row"><div class="avatar" style="background:${color}">${x.member.slice(-1)}</div><div class="member-info"><div><span>${x.member}</span><b>${yuan(x.amount)}</b></div><div class="progress"><i style="width:${x.amount / max * 100}%;background:${color}"></i></div></div><span class="member-percent">${percent}%</span></div>`;
  }).join('');
}

function renderTransactions(container, list) {
  if (!list.length) {
    container.innerHTML = '<div class="empty-state"><div class="empty-icon">记</div><strong>还没有账单</strong><p>点击“记一笔”，从今天开始记录吧</p></div>';
    return;
  }
  container.innerHTML = list.map(e => {
    const meta = categoryMeta[e.category] || { icon: e.category[0], pale: '#eee', color: '#777' };
    return `<article class="transaction-row"><div class="category-icon" style="background:${meta.pale};color:${meta.color}">${meta.icon}</div><div class="transaction-main"><strong>${escapeHtml(e.note || e.category)}</strong><small>${dateLabel(e.date)} · ${e.member} · ${e.category}</small></div><span class="transaction-amount">-${yuan(e.amount_fen)}</span><button class="edit-btn" data-edit-id="${e.id}" aria-label="编辑${escapeHtml(e.note || e.category)}"><svg><use href="#icon-edit"/></svg></button></article>`;
  }).join('');
  container.querySelectorAll('[data-edit-id]').forEach(btn => btn.addEventListener('click', () => openModal(btn.dataset.editId)));
}

function renderLedger() {
  const q = $('#search-input').value.trim().toLowerCase();
  const month = $('#month-filter').value, member = $('#member-filter').value, category = $('#category-filter').value;
  const list = state.expenses.filter(e => (!month || monthOf(e.date) === month) && (!member || e.member === member) && (!category || e.category === category) && (!q || `${e.note} ${e.member} ${e.category} ${e.date}`.toLowerCase().includes(q))).sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id));
  $('#result-count').textContent = list.length;
  $('#filtered-total').textContent = `合计 ${yuan(list.reduce((s, e) => s + e.amount_fen, 0))}`;
  renderTransactions($('#ledger-list'), list);
}

function openModal(id = '') {
  clearErrors();
  $('#expense-form').reset();
  $('#expense-id').value = id;
  const expense = state.expenses.find(e => e.id === id);
  $('#modal-title').textContent = expense ? '修改这笔支出' : '记一笔支出';
  $('#delete-expense').hidden = !expense;
  if (expense) {
    $('#amount').value = (expense.amount_fen / 100).toFixed(2);
    $('#date').value = expense.date;
    $('#member').value = expense.member;
    $('#note').value = expense.note;
    const radio = $(`input[name="category"][value="${expense.category}"]`); if (radio) radio.checked = true;
  } else {
    $('#date').value = state.businessDate;
    $('#member').value = state.members[0];
  }
  $('#expense-modal').hidden = false;
  document.body.style.overflow = 'hidden';
  setTimeout(() => $('#amount').focus(), 80);
}

function closeModal() { $('#expense-modal').hidden = true; document.body.style.overflow = ''; }
function clearErrors() { $$('.field-error').forEach(el => el.textContent = ''); }

function saveExpense(event) {
  event.preventDefault(); clearErrors();
  const raw = $('#amount').value.trim();
  const amount = Number(raw);
  const date = $('#date').value;
  const category = $('input[name="category"]:checked')?.value;
  let valid = true;
  if (!raw || !Number.isFinite(amount) || amount <= 0 || !/^\d+(\.\d{1,2})?$/.test(raw) || amount > 9999999) { $('#amount-error').textContent = '请输入大于 0、最多两位小数的金额'; valid = false; }
  if (!date) { $('#date-error').textContent = '请选择支出日期'; valid = false; }
  else if (date > state.businessDate) { $('#date-error').textContent = `日期不能晚于 ${dateLabel(state.businessDate)}`; valid = false; }
  if (!category) { $('#category-error').textContent = '请选择一个支出分类'; valid = false; }
  if (!valid) return;
  const amountFen = Math.round(amount * 100);
  const id = $('#expense-id').value;
  const data = { id: id || `E${Date.now()}`, date, member: $('#member').value, category, amount_fen: amountFen, note: $('#note').value.trim() };
  if (id) state.expenses[state.expenses.findIndex(e => e.id === id)] = data; else state.expenses.push(data);
  selectedMonth = monthOf(date);
  persist(); updateMonthOptions(); renderAll(); closeModal();
  showToast(id ? '账单已修改' : '记好啦，账单已保存');
}

function deleteExpense() {
  const id = $('#expense-id').value;
  if (!id || !confirm('确定删除这笔账单吗？删除后无法恢复。')) return;
  state.expenses = state.expenses.filter(e => e.id !== id);
  persist(); updateMonthOptions(); renderAll(); closeModal(); showToast('账单已删除');
}

function showToast(message) {
  const toast = $('#toast'); toast.textContent = message; toast.classList.add('show');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => toast.classList.remove('show'), 2200);
}

function escapeHtml(value = '') { const div = document.createElement('div'); div.textContent = value; return div.innerHTML; }

init();
