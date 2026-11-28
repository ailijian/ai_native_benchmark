(() => {
  'use strict';

  const STORAGE_KEY = 'xiaoman-ledger-v1';
  const BUSINESS_DATE = '2026-11-28';
  const MEMBERS = ['林岚', '陈宇', '小禾'];
  const CATEGORIES = ['餐饮', '日用', '交通', '教育', '健康', '居住'];
  const CATEGORY_META = {
    '餐饮': { icon: '🍲', color: '#de774b', soft: '#faeae2' },
    '日用': { icon: '🧺', color: '#d2a94f', soft: '#f8efd8' },
    '交通': { icon: '🚙', color: '#6697a2', soft: '#e5f0f2' },
    '教育': { icon: '📚', color: '#8f7ca8', soft: '#eee9f4' },
    '健康': { icon: '🌿', color: '#5d9a75', soft: '#e3f1e8' },
    '居住': { icon: '🏠', color: '#bd745e', soft: '#f4e7e2' }
  };
  const MEMBER_COLORS = ['#4c8b76', '#d1875d', '#778ba6'];

  let state = {
    expenses: [],
    selectedMonth: BUSINESS_DATE.slice(0, 7),
    activeView: 'overview',
    initialized: false
  };
  let toastTimer;

  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];

  async function init() {
    renderStaticChoices();
    bindEvents();
    setTodayLabel();
    await loadData();
    populateFilters();
    renderAll();
  }

  async function loadData() {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed.expenses)) {
          state.expenses = parsed.expenses;
          state.initialized = true;
          return;
        }
      }
    } catch (error) {
      console.warn('无法读取本地账本，将重新载入示例数据。', error);
    }

    try {
      const response = await fetch('fixture.json', { cache: 'no-store' });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const fixture = await response.json();
      state.expenses = fixture.expenses.map(normalizeExpense);
      state.initialized = true;
      persist();
    } catch (error) {
      console.error('示例账单载入失败。', error);
      state.expenses = [];
      state.initialized = true;
      showToast('示例账单载入失败，请刷新重试');
    }
  }

  function normalizeExpense(expense) {
    return {
      id: String(expense.id),
      date: String(expense.date),
      member: String(expense.member),
      category: String(expense.category),
      amount_fen: Math.round(Number(expense.amount_fen)),
      note: String(expense.note || '')
    };
  }

  function persist() {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ expenses: state.expenses }));
  }

  function setTodayLabel() {
    const date = parseDate(BUSINESS_DATE);
    const weekdays = ['星期日', '星期一', '星期二', '星期三', '星期四', '星期五', '星期六'];
    $('#todayText').textContent = `${date.getMonth() + 1}月${date.getDate()}日 · ${weekdays[date.getDay()]}`;
  }

  function renderStaticChoices() {
    $('#categoryChoices').innerHTML = CATEGORIES.map(category => `
      <label class="choice-option">
        <input type="radio" name="category" value="${category}">
        <span><i>${CATEGORY_META[category].icon}</i>${category}</span>
      </label>`).join('');
    $('#memberChoices').innerHTML = MEMBERS.map(member => `
      <label class="choice-option">
        <input type="radio" name="member" value="${member}">
        <span>${escapeHtml(member)}</span>
      </label>`).join('');
  }

  function bindEvents() {
    $$('.nav-item, .bottom-item').forEach(button => button.addEventListener('click', () => switchView(button.dataset.view)));
    $$('.add-expense-trigger').forEach(button => button.addEventListener('click', () => openExpenseModal()));
    $('#viewAllRecords').addEventListener('click', () => switchView('records'));
    $('#prevMonth').addEventListener('click', () => changeMonth(-1));
    $('#nextMonth').addEventListener('click', () => changeMonth(1));
    $('#monthLabel').addEventListener('click', () => {
      const picker = $('#monthPicker');
      picker.value = state.selectedMonth;
      if (typeof picker.showPicker === 'function') picker.showPicker();
      else picker.click();
    });
    $('#monthPicker').addEventListener('change', event => {
      if (event.target.value) {
        state.selectedMonth = event.target.value;
        renderOverview();
      }
    });
    $('#closeModal').addEventListener('click', closeExpenseModal);
    $('#expenseModal').addEventListener('click', event => {
      if (event.target === $('#expenseModal')) closeExpenseModal();
    });
    document.addEventListener('keydown', event => {
      if (event.key === 'Escape' && !$('#expenseModal').hidden) closeExpenseModal();
    });
    $('#expenseForm').addEventListener('submit', saveExpense);
    $('#deleteExpense').addEventListener('click', deleteExpense);
    $('#amountInput').addEventListener('input', () => clearError('amount'));
    $$('input[name="category"]').forEach(input => input.addEventListener('change', () => clearError('category')));
    $$('input[name="member"]').forEach(input => input.addEventListener('change', () => clearError('member')));
    $('#dateInput').addEventListener('change', () => clearError('date'));
    $('#searchInput').addEventListener('input', renderRecords);
    ['recordMonthFilter', 'memberFilter', 'categoryFilter'].forEach(id => $(('#' + id)).addEventListener('change', renderRecords));
    $('#filterToggle').addEventListener('click', () => {
      const open = $('#filters').classList.toggle('is-open');
      $('#filterToggle').setAttribute('aria-expanded', String(open));
    });
    $('#clearFilters').addEventListener('click', () => {
      $('#searchInput').value = '';
      $('#recordMonthFilter').value = 'all';
      $('#memberFilter').value = 'all';
      $('#categoryFilter').value = 'all';
      renderRecords();
    });
  }

  function renderAll() {
    renderOverview();
    renderRecords();
  }

  function switchView(view) {
    state.activeView = view;
    $$('.view').forEach(section => section.classList.toggle('is-active', section.id === `${view}View`));
    $$('.nav-item, .bottom-item').forEach(button => button.classList.toggle('is-active', button.dataset.view === view));
    $('#pageTitle').textContent = view === 'overview' ? '家里的这个月' : '每一笔，都找得到';
    if (view === 'records') renderRecords();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function renderOverview() {
    const monthly = expensesForMonth(state.selectedMonth);
    const previousMonth = addMonths(state.selectedMonth, -1);
    const previous = expensesForMonth(previousMonth);
    const total = sumExpenses(monthly);
    const previousTotal = sumExpenses(previous);
    const monthDate = parseDate(`${state.selectedMonth}-01`);
    const businessMonth = BUSINESS_DATE.slice(0, 7);

    $('#monthLabel').textContent = `${monthDate.getFullYear()}年 ${monthDate.getMonth() + 1}月`;
    $('#monthTotal').textContent = formatFen(total, false);
    $('#expenseCount').textContent = `${monthly.length} 笔支出`;
    $('#monthPicker').max = businessMonth;
    $('#nextMonth').disabled = state.selectedMonth >= businessMonth;
    renderComparison(total, previousTotal, previous.length);
    renderCategories(monthly, total);
    renderMembers(monthly, total);
    renderTransactionList($('#recentList'), monthly.slice().sort(sortNewest).slice(0, 6), false);
  }

  function renderComparison(total, previousTotal, previousCount) {
    const el = $('#monthComparison');
    if (!previousCount) {
      el.textContent = '暂无上月对比';
      return;
    }
    const delta = total - previousTotal;
    if (delta === 0) {
      el.textContent = '与上月持平';
      return;
    }
    const percent = Math.round(Math.abs(delta) / previousTotal * 100);
    el.textContent = `比上月${delta > 0 ? '多' : '少'} ${percent}%`;
  }

  function renderCategories(expenses, total) {
    const stats = CATEGORIES.map(category => ({
      category,
      amount: sumExpenses(expenses.filter(item => item.category === category))
    })).filter(item => item.amount > 0).sort((a, b) => b.amount - a.amount);

    $('#categoryCount').textContent = stats.length;
    $('#topCategory').textContent = stats.length ? `${stats[0].category}最多` : '暂无支出';
    $('#categoryList').innerHTML = stats.length ? stats.map(item => {
      const percent = total ? item.amount / total * 100 : 0;
      const meta = CATEGORY_META[item.category];
      return `<div class="category-line">
        <span class="category-name"><i class="color-dot" style="background:${meta.color}"></i>${item.category}</span>
        <span class="bar-track"><span class="bar-fill" style="width:${percent}%;background:${meta.color}"></span></span>
        <span class="category-value">${formatFen(item.amount)}</span>
      </div>`;
    }).join('') : emptyState('还没有支出', '记下第一笔后，这里会自动分类');

    if (!stats.length) {
      $('#categoryDonut').style.background = '#e8e5de';
      return;
    }
    let cursor = 0;
    const stops = stats.map(item => {
      const start = cursor;
      cursor += item.amount / total * 100;
      return `${CATEGORY_META[item.category].color} ${start}% ${cursor}%`;
    });
    $('#categoryDonut').style.background = `conic-gradient(${stops.join(',')})`;
  }

  function renderMembers(expenses, total) {
    const stats = MEMBERS.map((member, index) => ({
      member,
      index,
      count: expenses.filter(item => item.member === member).length,
      amount: sumExpenses(expenses.filter(item => item.member === member))
    })).sort((a, b) => b.amount - a.amount);

    $('#memberList').innerHTML = stats.map(item => `
      <div class="member-row">
        <span class="avatar" style="background:${MEMBER_COLORS[item.index]}">${item.member.slice(-1)}</span>
        <span class="member-info"><strong>${item.member}</strong><span>${item.count} 笔支出</span></span>
        <span class="member-amount">${formatFen(item.amount)}<small>${total ? Math.round(item.amount / total * 100) : 0}%</small></span>
      </div>`).join('');
  }

  function populateFilters() {
    const months = [...new Set(state.expenses.map(item => item.date.slice(0, 7)))].sort().reverse();
    $('#recordMonthFilter').innerHTML = '<option value="all">全部月份</option>' + months.map(month => `<option value="${month}">${formatMonth(month)}</option>`).join('');
    $('#memberFilter').innerHTML = '<option value="all">全部成员</option>' + MEMBERS.map(member => `<option value="${member}">${member}</option>`).join('');
    $('#categoryFilter').innerHTML = '<option value="all">全部分类</option>' + CATEGORIES.map(category => `<option value="${category}">${category}</option>`).join('');
  }

  function renderRecords() {
    const keyword = $('#searchInput').value.trim().toLowerCase();
    const month = $('#recordMonthFilter').value;
    const member = $('#memberFilter').value;
    const category = $('#categoryFilter').value;
    const filtered = state.expenses.filter(item => {
      const searchable = `${item.note} ${item.member} ${item.category}`.toLowerCase();
      return (!keyword || searchable.includes(keyword)) &&
        (month === 'all' || item.date.startsWith(month)) &&
        (member === 'all' || item.member === member) &&
        (category === 'all' || item.category === category);
    }).sort(sortNewest);

    $('#filteredTotal').textContent = formatFen(sumExpenses(filtered));
    $('#filteredCount').textContent = `${filtered.length} 笔账单`;
    const activeCount = [month, member, category].filter(value => value !== 'all').length;
    $('#activeFilterCount').hidden = !activeCount;
    $('#activeFilterCount').textContent = activeCount;

    if (!filtered.length) {
      $('#recordsList').innerHTML = emptyState('没有找到相符的账单', '换个关键词或清除筛选试试');
      return;
    }
    const grouped = groupBy(filtered, item => item.date);
    $('#recordsList').innerHTML = Object.entries(grouped).map(([date, items]) => `
      <section class="date-group">
        <div class="date-heading"><strong>${formatDateHeading(date)}</strong><span>${formatFen(sumExpenses(items))}</span></div>
        ${items.map(transactionMarkup).join('')}
      </section>`).join('');
    bindTransactionButtons($('#recordsList'));
  }

  function renderTransactionList(container, expenses) {
    if (!expenses.length) {
      container.innerHTML = emptyState('这个月还没有账单', '点“记一笔”开始记录吧');
      return;
    }
    container.innerHTML = expenses.map(transactionMarkup).join('');
    bindTransactionButtons(container);
  }

  function transactionMarkup(item) {
    const meta = CATEGORY_META[item.category] || { icon: '•', soft: '#eee' };
    return `<button class="transaction-item" data-expense-id="${escapeHtml(item.id)}" aria-label="编辑 ${escapeHtml(item.note || item.category)} ${formatFen(item.amount_fen)}">
      <span class="category-icon" style="background:${meta.soft}">${meta.icon}</span>
      <span><strong class="transaction-title">${escapeHtml(item.note || item.category)}</strong><span class="transaction-meta">${item.category} · ${item.member} · ${formatShortDate(item.date)}</span></span>
      <span class="transaction-amount">−${formatFen(item.amount_fen)}</span>
    </button>`;
  }

  function bindTransactionButtons(root) {
    $$('[data-expense-id]', root).forEach(button => button.addEventListener('click', () => openExpenseModal(button.dataset.expenseId)));
  }

  function openExpenseModal(id = null) {
    resetFormErrors();
    $('#expenseForm').reset();
    $('#expenseId').value = '';
    $('#deleteExpense').hidden = true;
    $('#modalKicker').textContent = '新增账单';
    $('#modalTitle').textContent = '记一笔支出';
    $('#saveExpense').textContent = '保存账单';
    $('#dateInput').value = BUSINESS_DATE;
    const defaultMember = MEMBERS[0];
    const memberRadio = $(`input[name="member"][value="${defaultMember}"]`);
    if (memberRadio) memberRadio.checked = true;

    if (id) {
      const expense = state.expenses.find(item => item.id === id);
      if (!expense) return;
      $('#expenseId').value = expense.id;
      $('#amountInput').value = formatFen(expense.amount_fen, false);
      $('#dateInput').value = expense.date;
      $('#noteInput').value = expense.note;
      const categoryRadio = $(`input[name="category"][value="${expense.category}"]`);
      const editMemberRadio = $(`input[name="member"][value="${expense.member}"]`);
      if (categoryRadio) categoryRadio.checked = true;
      if (editMemberRadio) editMemberRadio.checked = true;
      $('#deleteExpense').hidden = false;
      $('#modalKicker').textContent = '修改账单';
      $('#modalTitle').textContent = '把这一笔改准确';
      $('#saveExpense').textContent = '保存修改';
    }

    const modal = $('#expenseModal');
    modal.hidden = false;
    requestAnimationFrame(() => modal.classList.add('is-open'));
    document.body.style.overflow = 'hidden';
    setTimeout(() => $('#amountInput').focus(), 150);
  }

  function closeExpenseModal() {
    const modal = $('#expenseModal');
    modal.classList.remove('is-open');
    modal.hidden = true;
    document.body.style.overflow = '';
  }

  function saveExpense(event) {
    event.preventDefault();
    resetFormErrors();
    const id = $('#expenseId').value;
    const amountFen = parseAmountToFen($('#amountInput').value);
    const category = $('input[name="category"]:checked')?.value;
    const member = $('input[name="member"]:checked')?.value;
    const date = $('#dateInput').value;
    let valid = true;

    if (amountFen === null || amountFen <= 0) {
      showFieldError('amount', '请输入大于 0 的正确金额，最多保留两位小数');
      valid = false;
    } else if (amountFen > 999999999) {
      showFieldError('amount', '单笔金额不能超过 999 万元');
      valid = false;
    }
    if (!category) { showFieldError('category', '请选择一个支出分类'); valid = false; }
    if (!member) { showFieldError('member', '请选择付款成员'); valid = false; }
    if (!date) { showFieldError('date', '请选择支出日期'); valid = false; }
    else if (date > BUSINESS_DATE) { showFieldError('date', '支出日期不能晚于今天'); valid = false; }
    if (!valid) return;

    const expense = {
      id: id || createId(),
      date,
      member,
      category,
      amount_fen: amountFen,
      note: $('#noteInput').value.trim()
    };

    if (id) {
      const index = state.expenses.findIndex(item => item.id === id);
      if (index < 0) return;
      state.expenses[index] = expense;
    } else {
      state.expenses.push(expense);
    }
    state.selectedMonth = date.slice(0, 7);
    persist();
    populateFilters();
    renderAll();
    closeExpenseModal();
    showToast(id ? '账单已修改' : '已记下这笔支出');
  }

  function deleteExpense() {
    const id = $('#expenseId').value;
    if (!id) return;
    if (!window.confirm('确定删除这笔账单吗？删除后无法恢复。')) return;
    state.expenses = state.expenses.filter(item => item.id !== id);
    persist();
    populateFilters();
    renderAll();
    closeExpenseModal();
    showToast('这笔账单已删除');
  }

  function showFieldError(field, message) {
    $(`#${field}Error`).textContent = message;
    if (field === 'amount') $('#amountField').classList.add('has-error');
  }

  function clearError(field) {
    $(`#${field}Error`).textContent = '';
    if (field === 'amount') $('#amountField').classList.remove('has-error');
  }

  function resetFormErrors() {
    ['amount', 'category', 'member', 'date'].forEach(clearError);
  }

  function showToast(message) {
    const toast = $('#toast');
    clearTimeout(toastTimer);
    toast.textContent = message;
    toast.classList.add('is-visible');
    toastTimer = setTimeout(() => toast.classList.remove('is-visible'), 2200);
  }

  function expensesForMonth(month) {
    return state.expenses.filter(item => item.date.startsWith(month));
  }

  function changeMonth(delta) {
    const next = addMonths(state.selectedMonth, delta);
    if (next > BUSINESS_DATE.slice(0, 7)) return;
    state.selectedMonth = next;
    renderOverview();
  }

  function addMonths(month, delta) {
    const [year, monthNumber] = month.split('-').map(Number);
    const date = new Date(year, monthNumber - 1 + delta, 1);
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
  }

  function parseAmountToFen(value) {
    const normalized = String(value).trim().replace(/,/g, '');
    if (!/^\d+(\.\d{1,2})?$/.test(normalized)) return null;
    const [yuan, decimals = ''] = normalized.split('.');
    return Number(yuan) * 100 + Number(decimals.padEnd(2, '0'));
  }

  function formatFen(fen, symbol = true) {
    const value = (Number(fen) / 100).toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    return `${symbol ? '¥' : ''}${value}`;
  }

  function sumExpenses(expenses) {
    return expenses.reduce((sum, item) => sum + Number(item.amount_fen), 0);
  }

  function sortNewest(a, b) {
    return b.date.localeCompare(a.date) || b.id.localeCompare(a.id);
  }

  function groupBy(items, selector) {
    return items.reduce((groups, item) => {
      const key = selector(item);
      (groups[key] ||= []).push(item);
      return groups;
    }, {});
  }

  function parseDate(dateString) {
    const [year, month, day] = dateString.split('-').map(Number);
    return new Date(year, month - 1, day);
  }

  function formatMonth(month) {
    const [year, monthNumber] = month.split('-');
    return `${year}年${Number(monthNumber)}月`;
  }

  function formatShortDate(dateString) {
    const date = parseDate(dateString);
    return `${date.getMonth() + 1}月${date.getDate()}日`;
  }

  function formatDateHeading(dateString) {
    const date = parseDate(dateString);
    const weekdays = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
    return `${date.getMonth() + 1}月${date.getDate()}日 · ${weekdays[date.getDay()]}`;
  }

  function createId() {
    return `E${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  }

  function emptyState(title, description) {
    return `<div class="empty-state"><span>⌁</span><strong>${title}</strong><p>${description}</p></div>`;
  }

  function escapeHtml(value) {
    return String(value).replace(/[&<>'"]/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;' }[character]));
  }

  init();
})();
