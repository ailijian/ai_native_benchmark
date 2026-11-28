(function () {
  'use strict';

  const STORAGE_KEY = 'heji-family-ledger-v1';
  const BUSINESS_DATE = '2026-11-28';
  const categoryMeta = {
    '餐饮': { icon: '🍜', color: '#e58c59', soft: '#f9e8dc' },
    '日用': { icon: '🧴', color: '#75a58f', soft: '#e2efe8' },
    '交通': { icon: '🚙', color: '#6f91ad', soft: '#e2ebf1' },
    '教育': { icon: '📚', color: '#b28b61', soft: '#f2e8db' },
    '健康': { icon: '💊', color: '#c67373', soft: '#f5e2e1' },
    '居住': { icon: '🏠', color: '#7d7a9d', soft: '#e8e6ef' }
  };
  const memberColors = ['#39735d', '#cf8658', '#708aa0', '#8a7598'];
  const defaultData = {
    business_date: BUSINESS_DATE,
    currency: 'CNY',
    members: ['林岚', '陈宇', '小禾'],
    categories: ['餐饮', '日用', '交通', '教育', '健康', '居住'],
    expenses: [
      ['E001','2026-10-02','林岚','餐饮',3250,'早餐'],['E002','2026-10-04','陈宇','日用',8620,'家庭日用品'],
      ['E003','2026-10-05','小禾','交通',1200,'公交充值'],['E004','2026-10-08','小禾','教育',18900,'绘画课程'],
      ['E005','2026-10-11','林岚','健康',6850,'门诊'],['E006','2026-10-12','陈宇','居住',21680,'水电费'],
      ['E007','2026-10-15','陈宇','餐饮',14650,'周末聚餐'],['E008','2026-10-18','林岚','日用',4399,'清洁用品'],
      ['E009','2026-10-21','陈宇','交通',5600,'加油'],['E010','2026-10-24','小禾','教育',3580,'练习册'],
      ['E011','2026-10-26','林岚','餐饮',9735,'蔬菜采购'],['E012','2026-10-30','陈宇','居住',12000,'网络费'],
      ['E013','2026-11-01','林岚','日用',5680,'纸巾补货'],['E014','2026-11-03','陈宇','餐饮',4835,'周二晚餐'],
      ['E015','2026-11-04','小禾','交通',1800,'交通卡'],['E016','2026-11-06','林岚','健康',9750,'配药'],
      ['E017','2026-11-07','小禾','教育',26800,'游泳课'],['E018','2026-11-10','陈宇','居住',23860,'水电费'],
      ['E019','2026-11-12','林岚','餐饮',12345,'家庭买菜'],['E020','2026-11-15','陈宇','交通',8800,'加油'],
      ['E021','2026-11-18','小禾','教育',6580,'故事书'],['E022','2026-11-20','林岚','日用',7450,'厨具'],
      ['E023','2026-11-23','陈宇','餐饮',17590,'家庭聚餐'],['E024','2026-11-26','林岚','居住',9900,'物业维修']
    ].map(([id,date,member,category,amount_fen,note]) => ({id,date,member,category,amount_fen,note}))
  };

  const clone = value => JSON.parse(JSON.stringify(value));
  let state = loadState();
  let selectedCategory = '';
  let toastTimer;

  const $ = selector => document.querySelector(selector);
  const $$ = selector => Array.from(document.querySelectorAll(selector));
  const formatMoney = fen => new Intl.NumberFormat('zh-CN', { style: 'currency', currency: 'CNY', minimumFractionDigits: 2 }).format((fen || 0) / 100);
  const formatCompactMoney = fen => fen >= 100000 ? `¥${(fen / 10000).toFixed(1)}k` : formatMoney(fen);
  const monthOf = date => date.slice(0, 7);
  const sum = list => list.reduce((total, item) => total + item.amount_fen, 0);
  const escapeHtml = text => String(text || '').replace(/[&<>'"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;',"'":'&#39;','"':'&quot;'}[c]));

  function loadState() {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed.expenses) && Array.isArray(parsed.members) && Array.isArray(parsed.categories)) return parsed;
      }
    } catch (error) { console.warn('本地账本读取失败，将使用初始数据。', error); }
    return clone(defaultData);
  }

  function saveState() {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); }
    catch (error) { showToast('保存失败，请检查浏览器存储空间', false); }
  }

  function init() {
    $('#overviewMonth').value = BUSINESS_DATE.slice(0, 7);
    setGreeting();
    renderStaticOptions();
    bindEvents();
    renderAll();
  }

  function setGreeting() {
    const hour = new Date().getHours();
    $('#greeting').textContent = hour < 11 ? '早上好' : hour < 14 ? '中午好' : hour < 18 ? '下午好' : '晚上好';
  }

  function renderStaticOptions() {
    $('#sidebarAvatars').innerHTML = state.members.map((m, i) => `<span class="mini-avatar" style="background:${memberColors[i % memberColors.length]}">${escapeHtml(m[0])}</span>`).join('');
    $('#sidebarFamilyMeta').textContent = `${state.members.length} 位成员`;
    $('#expenseMember').innerHTML = state.members.map(m => `<option value="${escapeHtml(m)}">${escapeHtml(m)}</option>`).join('');
    $('#categoryOptions').innerHTML = state.categories.map(c => {
      const meta = categoryMeta[c] || {icon:'•',soft:'#eee'};
      return `<button type="button" class="category-choice" data-category="${escapeHtml(c)}"><i style="background:${meta.soft}">${meta.icon}</i><span>${escapeHtml(c)}</span></button>`;
    }).join('');
    populateFilters();
  }

  function populateFilters() {
    const currentMonth = $('#recordMonth').value;
    const currentMember = $('#recordMember').value;
    const currentCategory = $('#recordCategory').value;
    const months = [...new Set(state.expenses.map(e => monthOf(e.date)))].sort().reverse();
    $('#recordMonth').innerHTML = `<option value="">全部月份</option>${months.map(m => `<option value="${m}">${formatMonth(m)}</option>`).join('')}`;
    if (months.includes(currentMonth)) $('#recordMonth').value = currentMonth;
    $('#recordMember').innerHTML = `<option value="">全部成员</option>${state.members.map(m => `<option value="${escapeHtml(m)}">${escapeHtml(m)}</option>`).join('')}`;
    $('#recordCategory').innerHTML = `<option value="">全部分类</option>${state.categories.map(c => `<option value="${escapeHtml(c)}">${escapeHtml(c)}</option>`).join('')}`;
    if (state.members.includes(currentMember)) $('#recordMember').value = currentMember;
    if (state.categories.includes(currentCategory)) $('#recordCategory').value = currentCategory;
  }

  function bindEvents() {
    $$('[data-view]').forEach(button => button.addEventListener('click', () => switchView(button.dataset.view)));
    $$('[data-open-entry]').forEach(button => button.addEventListener('click', () => openEntry()));
    $$('[data-close-dialog]').forEach(button => button.addEventListener('click', closeEntry));
    $('#entryDialog').addEventListener('click', event => { if (event.target === $('#entryDialog')) closeEntry(); });
    $('#overviewMonth').addEventListener('change', renderOverview);
    $('#categoryOptions').addEventListener('click', event => {
      const button = event.target.closest('[data-category]');
      if (!button) return;
      selectedCategory = button.dataset.category;
      $$('.category-choice').forEach(item => item.classList.toggle('selected', item === button));
      clearError('category');
    });
    $('#expenseAmount').addEventListener('input', event => {
      event.target.value = event.target.value.replace(/[^\d.]/g, '').replace(/(\..*)\./g, '$1');
      clearError('amount');
    });
    $('#expenseDate').addEventListener('input', () => clearError('date'));
    $('#expenseMember').addEventListener('change', () => clearError('member'));
    $('#expenseForm').addEventListener('submit', saveExpense);
    $('#deleteExpense').addEventListener('click', () => $('#confirmDialog').showModal());
    $('#cancelDelete').addEventListener('click', () => $('#confirmDialog').close());
    $('#confirmDelete').addEventListener('click', deleteExpense);
    ['recordSearch','recordMonth','recordMember','recordCategory'].forEach(id => {
      $("#" + id).addEventListener(id === 'recordSearch' ? 'input' : 'change', renderRecords);
    });
    document.addEventListener('click', event => {
      const edit = event.target.closest('[data-edit-id]');
      if (edit) openEntry(edit.dataset.editId);
    });
  }

  function switchView(viewName) {
    const name = viewName === 'records' ? 'records' : 'overview';
    $$('.view').forEach(view => view.classList.toggle('active', view.id === `${name}View`));
    $$('.nav-item, .mobile-nav-item').forEach(item => item.classList.toggle('active', item.dataset.view === name));
    if (name === 'records') renderRecords();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function renderAll() {
    renderOverview();
    populateFilters();
    renderRecords();
  }

  function renderOverview() {
    const month = $('#overviewMonth').value || BUSINESS_DATE.slice(0, 7);
    const expenses = state.expenses.filter(e => monthOf(e.date) === month).sort((a,b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id));
    const total = sum(expenses);
    const previousMonth = shiftMonth(month, -1);
    const previousTotal = sum(state.expenses.filter(e => monthOf(e.date) === previousMonth));
    $('#monthTotal').textContent = formatMoney(total);
    $('#monthCount').textContent = `${expenses.length} 笔`;
    const days = month === BUSINESS_DATE.slice(0,7) ? Number(BUSINESS_DATE.slice(8,10)) : daysInMonth(month);
    $('#dailyAverage').textContent = formatMoney(Math.round(total / Math.max(days, 1)));
    const comparison = $('#monthComparison');
    if (!previousTotal) comparison.innerHTML = '<span>还没有上月数据可对比</span>';
    else {
      const rate = Math.round(Math.abs(total - previousTotal) / previousTotal * 100);
      const word = total <= previousTotal ? '少了' : '多了';
      comparison.innerHTML = `<span>比上月${word}</span><b>${rate}%</b>`;
    }
    renderCategories(expenses, total);
    renderMembers(expenses, total);
    renderExpenseList($('#recentList'), expenses.slice(0, 5), true);
  }

  function renderCategories(expenses, total) {
    const values = state.categories.map(category => ({ category, amount: sum(expenses.filter(e => e.category === category)) })).sort((a,b) => b.amount - a.amount);
    const active = values.filter(v => v.amount > 0);
    $('#topCategory').textContent = active[0]?.category || '暂无';
    let cursor = 0;
    const segments = active.map(item => {
      const start = cursor;
      cursor += total ? item.amount / total * 100 : 0;
      return `${(categoryMeta[item.category] || {}).color || '#aaa'} ${start.toFixed(1)}% ${cursor.toFixed(1)}%`;
    });
    $('#categoryDonut').style.background = active.length ? `conic-gradient(${segments.join(',')})` : 'conic-gradient(#e9e4db 0 100%)';
    $('#categoryRank').innerHTML = active.length ? active.map(item => {
      const meta = categoryMeta[item.category] || {color:'#aaa'};
      const percent = total ? item.amount / total * 100 : 0;
      return `<div class="rank-row"><i class="rank-dot" style="background:${meta.color}"></i><span>${escapeHtml(item.category)}</span><span class="rank-track"><i style="width:${percent}%;background:${meta.color}"></i></span><strong>${formatMoney(item.amount)}</strong></div>`;
    }).join('') : emptyInline('这个月还没有支出');
  }

  function renderMembers(expenses, total) {
    const values = state.members.map((member, i) => ({ member, index:i, amount:sum(expenses.filter(e => e.member === member)), count:expenses.filter(e => e.member === member).length })).sort((a,b) => b.amount - a.amount);
    const max = Math.max(...values.map(v => v.amount), 1);
    $('#memberList').innerHTML = values.map(item => `<div class="member-row">
      <span class="member-avatar" style="background:${memberColors[item.index % memberColors.length]}">${escapeHtml(item.member[0])}</span>
      <div class="member-info"><div><b>${escapeHtml(item.member)}</b><span>${item.count} 笔 · ${total ? Math.round(item.amount/total*100) : 0}%</span></div><div class="member-track"><i style="width:${item.amount/max*100}%"></i></div></div>
      <strong>${formatCompactMoney(item.amount)}</strong></div>`).join('');
  }

  function getFilteredExpenses() {
    const query = $('#recordSearch').value.trim().toLowerCase();
    const month = $('#recordMonth').value;
    const member = $('#recordMember').value;
    const category = $('#recordCategory').value;
    return state.expenses.filter(e => {
      const searchText = `${e.note} ${e.member} ${e.category}`.toLowerCase();
      return (!query || searchText.includes(query)) && (!month || monthOf(e.date) === month) && (!member || e.member === member) && (!category || e.category === category);
    }).sort((a,b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id));
  }

  function renderRecords() {
    const list = getFilteredExpenses();
    const hasFilter = $('#recordSearch').value || $('#recordMonth').value || $('#recordMember').value || $('#recordCategory').value;
    $('#resultLabel').textContent = `${hasFilter ? '筛选结果' : '全部账单'} · ${list.length} 笔`;
    $('#resultTotal').textContent = formatMoney(sum(list));
    if (!list.length) {
      $('#recordsList').innerHTML = `<div class="panel">${emptyState(hasFilter ? '没有找到符合条件的账单' : '还没有账单，记下第一笔吧')}</div>`;
      return;
    }
    const groups = list.reduce((map, item) => { (map[item.date] ||= []).push(item); return map; }, {});
    $('#recordsList').innerHTML = Object.entries(groups).map(([date, expenses]) => `<section class="date-group"><div class="date-heading"><span>${formatFullDate(date)}</span><strong>${formatMoney(sum(expenses))}</strong></div>${expenses.map(expenseItemHtml).join('')}</section>`).join('');
  }

  function renderExpenseList(container, expenses) {
    container.innerHTML = expenses.length ? expenses.map(expenseItemHtml).join('') : emptyState('这个月还没有账单，记下第一笔吧');
  }

  function expenseItemHtml(expense) {
    const meta = categoryMeta[expense.category] || {icon:'•',soft:'#eee'};
    return `<article class="expense-item">
      <span class="category-icon" style="background:${meta.soft}">${meta.icon}</span>
      <div class="expense-detail"><b>${escapeHtml(expense.note || expense.category)}</b><span>${escapeHtml(expense.category)}</span></div>
      <span class="expense-member">${escapeHtml(expense.member)}</span>
      <span class="expense-date">${formatShortDate(expense.date)}</span>
      <strong class="expense-amount">${formatMoney(expense.amount_fen)}</strong>
      <button class="edit-button" data-edit-id="${escapeHtml(expense.id)}" aria-label="修改 ${escapeHtml(expense.note || expense.category)}"><svg><use href="#i-edit"/></svg></button>
    </article>`;
  }

  function openEntry(id) {
    clearAllErrors();
    const expense = id ? state.expenses.find(item => item.id === id) : null;
    $('#expenseId').value = expense?.id || '';
    $('#expenseAmount').value = expense ? (expense.amount_fen / 100).toFixed(2) : '';
    $('#expenseMember').value = expense?.member || state.members[0];
    $('#expenseDate').value = expense?.date || BUSINESS_DATE;
    $('#expenseNote').value = expense?.note || '';
    selectedCategory = expense?.category || '';
    $$('.category-choice').forEach(item => item.classList.toggle('selected', item.dataset.category === selectedCategory));
    $('#dialogEyebrow').textContent = expense ? '修改记录' : '添加支出';
    $('#dialogTitle').textContent = expense ? '编辑账单' : '记一笔';
    $('#saveExpense').textContent = expense ? '保存修改' : '保存账单';
    $('#deleteExpense').classList.toggle('hidden', !expense);
    $('#entryDialog').showModal();
    setTimeout(() => $('#expenseAmount').focus(), 80);
  }

  function closeEntry() { $('#entryDialog').close(); }

  function parseAmountToFen(value) {
    if (!/^\d+(\.\d{1,2})?$/.test(value)) return null;
    const [whole, decimal = ''] = value.split('.');
    const fen = Number(whole) * 100 + Number(decimal.padEnd(2, '0'));
    return Number.isSafeInteger(fen) ? fen : null;
  }

  function saveExpense(event) {
    event.preventDefault();
    clearAllErrors();
    const amountFen = parseAmountToFen($('#expenseAmount').value.trim());
    const member = $('#expenseMember').value;
    const date = $('#expenseDate').value;
    let valid = true;
    if (!amountFen || amountFen <= 0) { setError('amount', '请输入大于 0 的金额，最多保留两位小数'); valid = false; }
    else if (amountFen > 999999999) { setError('amount', '单笔金额不能超过 9,999,999.99 元'); valid = false; }
    if (!selectedCategory || !state.categories.includes(selectedCategory)) { setError('category', '请选择一个支出分类'); valid = false; }
    if (!member || !state.members.includes(member)) { setError('member', '请选择家庭成员'); valid = false; }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(new Date(`${date}T00:00:00`).getTime())) { setError('date', '请选择有效日期'); valid = false; }
    if (!valid) return;
    const id = $('#expenseId').value;
    const record = { id: id || nextId(), date, member, category: selectedCategory, amount_fen: amountFen, note: $('#expenseNote').value.trim() };
    if (id) state.expenses = state.expenses.map(item => item.id === id ? record : item);
    else state.expenses.push(record);
    saveState();
    closeEntry();
    renderAll();
    if (monthOf(date) !== $('#overviewMonth').value) $('#overviewMonth').value = monthOf(date);
    renderOverview();
    showToast(id ? '账单已更新' : '记账成功，统计已更新');
  }

  function deleteExpense() {
    const id = $('#expenseId').value;
    if (!id) return;
    state.expenses = state.expenses.filter(item => item.id !== id);
    saveState();
    $('#confirmDialog').close();
    closeEntry();
    renderAll();
    showToast('账单已删除');
  }

  function nextId() {
    const max = state.expenses.reduce((value, item) => Math.max(value, Number(String(item.id).replace(/\D/g,'')) || 0), 0);
    return `E${String(max + 1).padStart(3, '0')}`;
  }

  function setError(field, message) { const el = $(`#${field}Error`); el.textContent = message; el.classList.add('visible'); }
  function clearError(field) { $(`#${field}Error`)?.classList.remove('visible'); }
  function clearAllErrors() { ['amount','category','member','date'].forEach(clearError); }
  function showToast(message, success = true) {
    clearTimeout(toastTimer);
    $('#toast span').textContent = success ? '✓' : '!';
    $('#toast p').textContent = message;
    $('#toast').classList.add('show');
    toastTimer = setTimeout(() => $('#toast').classList.remove('show'), 2400);
  }

  function shiftMonth(month, delta) { const [year, mon] = month.split('-').map(Number); const d = new Date(year, mon - 1 + delta, 1); return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}`; }
  function daysInMonth(month) { const [year, mon] = month.split('-').map(Number); return new Date(year, mon, 0).getDate(); }
  function formatMonth(month) { const [year, mon] = month.split('-'); return `${year}年${Number(mon)}月`; }
  function formatShortDate(date) { const [,m,d] = date.split('-'); return `${Number(m)}月${Number(d)}日`; }
  function formatFullDate(date) { const [y,m,d] = date.split('-'); const week = ['日','一','二','三','四','五','六'][new Date(`${date}T00:00:00`).getDay()]; return `${y}年${Number(m)}月${Number(d)}日 · 周${week}`; }
  function emptyInline(text) { return `<div class="empty-state" style="min-height:120px"><p>${text}</p></div>`; }
  function emptyState(text) { return `<div class="empty-state"><span class="empty-icon"><svg><use href="#i-wallet"/></svg></span><p>${text}</p></div>`; }

  init();
})();
