(() => {
  'use strict';

  const STORAGE_KEY = 'family-ledger-v1';
  const CATEGORY_META = {
    '餐饮': { icon: '🥢', color: '#ec765f', soft: '#f8d8d0' },
    '日用': { icon: '🧺', color: '#d9a43b', soft: '#f4e7c8' },
    '交通': { icon: '🚙', color: '#668fa0', soft: '#dce8ec' },
    '教育': { icon: '📚', color: '#8877a9', soft: '#e7e0f0' },
    '健康': { icon: '🌿', color: '#5b9278', soft: '#dceadf' },
    '居住': { icon: '🏠', color: '#9b7658', soft: '#eadfd5' }
  };
  const MEMBER_COLORS = ['#ec765f', '#668fa0', '#8877a9', '#d9a43b'];

  let state = { members: [], categories: [], expenses: [], businessDate: '' };
  let selectedMonth = '';
  let currentView = 'overview';
  let toastTimer;

  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
  const yuan = fen => new Intl.NumberFormat('zh-CN', { style: 'currency', currency: 'CNY' }).format(fen / 100);
  const shortYuan = fen => `¥${new Intl.NumberFormat('zh-CN', { maximumFractionDigits: 0 }).format(fen / 100)}`;
  const monthOf = date => date.slice(0, 7);
  const sum = items => items.reduce((total, item) => total + item.amount_fen, 0);
  const escapeHtml = value => String(value ?? '').replace(/[&<>'"]/g, char => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', "'":'&#39;', '"':'&quot;' }[char]));
  const groupSum = (items, key) => items.reduce((map, item) => map.set(item[key], (map.get(item[key]) || 0) + item.amount_fen), new Map());
  const monthLabel = value => {
    const [year, month] = value.split('-');
    return `${year}年${Number(month)}月`;
  };
  const previousMonth = value => {
    const [year, month] = value.split('-').map(Number);
    const date = new Date(year, month - 2, 1);
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
  };
  const shiftMonth = (value, delta) => {
    const [year, month] = value.split('-').map(Number);
    const date = new Date(year, month - 1 + delta, 1);
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
  };
  const selectedExpenses = () => state.expenses.filter(item => monthOf(item.date) === selectedMonth);
  const metaFor = category => CATEGORY_META[category] || { icon: '🧾', color: '#718079', soft: '#e6e8e5' };
  const dateText = value => {
    const date = new Date(`${value}T00:00:00`);
    const weekdays = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
    return `${date.getMonth() + 1}月${date.getDate()}日 ${weekdays[date.getDay()]}`;
  };

  async function loadState() {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed.expenses) && Array.isArray(parsed.members)) {
          state = parsed;
          selectedMonth = monthOf(state.businessDate || new Date().toISOString().slice(0, 10));
          return;
        }
      } catch (error) {
        console.warn('本地账本读取失败，将重新载入初始数据。', error);
      }
    }

    try {
      const response = await fetch('fixture.json', { cache: 'no-store' });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const fixture = await response.json();
      state = {
        members: fixture.members,
        categories: fixture.categories,
        expenses: fixture.expenses,
        businessDate: fixture.business_date
      };
      selectedMonth = monthOf(fixture.business_date);
      persist();
    } catch (error) {
      state = {
        members: ['林岚', '陈宇', '小禾'],
        categories: Object.keys(CATEGORY_META),
        expenses: [],
        businessDate: new Date().toISOString().slice(0, 10)
      };
      selectedMonth = monthOf(state.businessDate);
      console.warn('初始账单载入失败。', error);
    }
  }

  function persist() {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    const status = $('#save-status');
    if (status) {
      status.innerHTML = '<i></i> 正在保存…';
      setTimeout(() => { status.innerHTML = '<i></i> 已保存在本机'; }, 350);
    }
  }

  function render() {
    $('#month-label span').textContent = monthLabel(selectedMonth);
    $('#month-picker').value = selectedMonth;
    $('#month-label small').textContent = selectedMonth === monthOf(state.businessDate) ? '本月账单' : '查看月报';
    renderOverview();
    renderLedger();
  }

  function renderOverview() {
    const expenses = selectedExpenses();
    const total = sum(expenses);
    const priorItems = state.expenses.filter(item => monthOf(item.date) === previousMonth(selectedMonth));
    const priorTotal = sum(priorItems);
    const categories = [...groupSum(expenses, 'category')].sort((a, b) => b[1] - a[1]);
    const members = [...groupSum(expenses, 'member')].sort((a, b) => b[1] - a[1]);

    $('#overview-summary').textContent = expenses.length ? `共记下 ${expenses.length} 笔家庭支出，下面是这个月的消费小结。` : '这个月还没有账单，从第一笔开始记录吧。';
    $('#total-amount').textContent = yuan(total);
    $('#expense-count').textContent = `${expenses.length} 笔支出`;

    let comparison = '上个月暂无账单可供比较';
    if (priorTotal > 0) {
      const diff = total - priorTotal;
      const ratio = Math.abs(diff) / priorTotal * 100;
      comparison = diff === 0 ? '与上个月持平' : `比上个月<strong>${diff < 0 ? '少' : '多'} ${ratio.toFixed(0)}%</strong>，${diff < 0 ? '省下' : '增加'} ${yuan(Math.abs(diff))}`;
    }
    $('#month-comparison').innerHTML = comparison;

    const top = categories[0];
    const insight = $('#top-insight');
    if (top) {
      const pct = total ? Math.round(top[1] / total * 100) : 0;
      const meta = metaFor(top[0]);
      insight.innerHTML = `<div class="insight-icon"><span aria-hidden="true">${meta.icon}</span></div><div><p class="eyebrow">本月提示</p><h3>${escapeHtml(top[0])}是最大一笔支出去向</h3><p>共花了 ${yuan(top[1])}，约占本月全部支出的 ${pct}%。</p></div>`;
    } else {
      insight.innerHTML = '<div class="insight-icon"><span aria-hidden="true">✍️</span></div><div><p class="eyebrow">开始记录</p><h3>记下第一笔，就有月报了</h3><p>每次只需填写金额、分类和成员，月底自然看得明白。</p></div>';
    }

    $('#category-chart').innerHTML = categories.length ? categories.map(([category, value]) => {
      const meta = metaFor(category);
      const pct = total ? Math.round(value / total * 100) : 0;
      const max = categories[0][1] || 1;
      return `<div class="category-row"><span class="category-icon" style="background:${meta.soft}" aria-hidden="true">${meta.icon}</span><div class="category-main"><div class="category-labels"><strong>${escapeHtml(category)}</strong><span>${pct}%</span></div><div class="bar-track"><div class="bar-fill" style="--width:${value / max * 100}%;background:${meta.color}"></div></div></div><span class="category-value">${shortYuan(value)}</span></div>`;
    }).join('') : emptyHtml('📊', '还没有支出去向', '记一笔后，分类占比会显示在这里。', true);

    $('#member-list').innerHTML = state.members.map((member, index) => {
      const value = members.find(([name]) => name === member)?.[1] || 0;
      const count = expenses.filter(item => item.member === member).length;
      return `<div class="member-row"><span class="avatar" style="background:${MEMBER_COLORS[index % MEMBER_COLORS.length]}">${escapeHtml(member.slice(-1))}</span><div><p>${escapeHtml(member)}</p><small>${count} 笔支出</small></div><strong>${shortYuan(value)}</strong></div>`;
    }).join('');

    const recent = [...expenses].sort(sortNewest).slice(0, 5);
    $('#recent-list').innerHTML = recent.length ? recent.map(expenseHtml).join('') : emptyHtml('🧾', '本月还没有账单', '点击“记一笔”添加家庭支出。');
    bindExpenseButtons($('#recent-list'));
  }

  function renderLedger() {
    const query = $('#search-input').value.trim().toLowerCase();
    const member = $('#member-filter').value;
    const category = $('#category-filter').value;
    const monthly = selectedExpenses();
    const filtered = monthly.filter(item => {
      const haystack = `${item.note} ${item.member} ${item.category}`.toLowerCase();
      return (!query || haystack.includes(query)) && (!member || item.member === member) && (!category || item.category === category);
    }).sort(sortNewest);

    $('#ledger-subtitle').textContent = `${monthLabel(selectedMonth)}的家庭支出，可以搜索并点击修改。`;
    $('#result-count').textContent = `找到 ${filtered.length} 笔账单`;
    $('#result-total').textContent = `合计 ${yuan(sum(filtered))}`;
    $('#clear-filters').hidden = !(query || member || category);

    const groups = filtered.reduce((result, item) => {
      (result[item.date] ||= []).push(item);
      return result;
    }, {});
    const ledger = $('#ledger-list');
    ledger.innerHTML = filtered.length ? Object.entries(groups).map(([date, items]) => `<section class="day-group"><div class="day-heading"><h3>${dateText(date)}</h3><span>当日 ${yuan(sum(items))}</span></div><div class="day-card">${items.map(expenseHtml).join('')}</div></section>`).join('') : emptyHtml('🔎', query || member || category ? '没有找到符合条件的账单' : '这个月还没有账单', query || member || category ? '换个关键词，或者清除筛选再看看。' : '点击“记一笔”开始记录。', false, true);
    bindExpenseButtons(ledger);
  }

  function expenseHtml(item) {
    const meta = metaFor(item.category);
    return `<button class="expense-item" data-expense-id="${escapeHtml(item.id)}" aria-label="修改 ${escapeHtml(item.note || item.category)}，${yuan(item.amount_fen)}"><span class="expense-icon" style="background:${meta.soft}" aria-hidden="true">${meta.icon}</span><span><span class="expense-title">${escapeHtml(item.note || item.category)}</span><span class="expense-meta">${escapeHtml(item.category)} · ${escapeHtml(item.member)} · ${dateText(item.date)}</span></span><span class="expense-amount">−${yuan(item.amount_fen)}</span></button>`;
  }

  function emptyHtml(icon, title, text, compact = false, addButton = false) {
    return `<div class="empty-state"${compact ? ' style="padding:30px 10px"' : ''}><div class="empty-icon">${icon}</div><h3>${title}</h3><p>${text}</p>${addButton ? '<button class="primary-button" data-action="add">记第一笔</button>' : ''}</div>`;
  }

  function sortNewest(a, b) {
    return b.date.localeCompare(a.date) || b.id.localeCompare(a.id);
  }

  function setView(view) {
    currentView = view;
    $$('.view').forEach(element => element.classList.toggle('active', element.id === `${view}-view`));
    $$('[data-view]').forEach(button => button.classList.toggle('active', button.dataset.view === view));
    window.scrollTo({ top: 0, behavior: 'smooth' });
    if (view === 'ledger') renderLedger();
  }

  function populateOptions() {
    $('#member-filter').innerHTML = '<option value="">全部成员</option>' + state.members.map(item => `<option>${escapeHtml(item)}</option>`).join('');
    $('#category-filter').innerHTML = '<option value="">全部分类</option>' + state.categories.map(item => `<option>${escapeHtml(item)}</option>`).join('');
    $('#category-options').innerHTML = state.categories.map(item => `<label class="choice"><input type="radio" name="category" value="${escapeHtml(item)}"><span><b>${metaFor(item).icon}</b>${escapeHtml(item)}</span></label>`).join('');
    $('#member-options').innerHTML = state.members.map(item => `<label class="choice"><input type="radio" name="member" value="${escapeHtml(item)}"><span>${escapeHtml(item)}</span></label>`).join('');
  }

  function openExpenseDialog(id = '') {
    const form = $('#expense-form');
    form.reset();
    clearErrors();
    $('#expense-id').value = id;
    $('#note-count').textContent = '0';
    const existing = state.expenses.find(item => item.id === id);

    $('#dialog-eyebrow').textContent = existing ? '修改记录' : '快速记账';
    $('#dialog-title').textContent = existing ? '修改这笔支出' : '记一笔支出';
    $('#delete-button').hidden = !existing;
    if (existing) {
      $('#amount-input').value = (existing.amount_fen / 100).toFixed(2);
      $('#date-input').value = existing.date;
      $('#note-input').value = existing.note;
      $('#note-count').textContent = String(existing.note.length);
      const categoryRadio = $$('input[name="category"]').find(input => input.value === existing.category);
      const memberRadio = $$('input[name="member"]').find(input => input.value === existing.member);
      if (categoryRadio) categoryRadio.checked = true;
      if (memberRadio) memberRadio.checked = true;
    } else {
      const defaultDate = selectedMonth === monthOf(state.businessDate) ? state.businessDate : `${selectedMonth}-01`;
      $('#date-input').value = defaultDate;
      const firstCategory = $('input[name="category"]');
      const firstMember = $('input[name="member"]');
      if (firstCategory) firstCategory.checked = true;
      if (firstMember) firstMember.checked = true;
    }
    $('#expense-dialog').showModal();
    setTimeout(() => $('#amount-input').focus(), 100);
  }

  function closeExpenseDialog() {
    $('#expense-dialog').close();
  }

  function validateForm() {
    clearErrors();
    let valid = true;
    const amountValue = $('#amount-input').value.trim();
    const amount = Number(amountValue);
    if (!/^\d+(\.\d{1,2})?$/.test(amountValue) || !Number.isFinite(amount) || amount <= 0 || amount > 9999999.99) {
      showFieldError('amount', '请输入大于 0 的有效金额，最多保留两位小数。');
      valid = false;
    }
    if (!$('input[name="category"]:checked')) {
      $('#category-error').textContent = '请选择支出分类。';
      valid = false;
    }
    if (!$('input[name="member"]:checked')) {
      $('#member-error').textContent = '请选择家庭成员。';
      valid = false;
    }
    if (!$('#date-input').value || !/^\d{4}-\d{2}-\d{2}$/.test($('#date-input').value)) {
      showFieldError('date', '请选择有效日期。');
      valid = false;
    }
    return valid;
  }

  function showFieldError(field, message) {
    $(`#${field}-error`).textContent = message;
    $(`#${field}-input`).classList.add('invalid');
    if (field === 'amount') $('#amount-input').closest('div').classList.add('invalid');
  }

  function clearErrors() {
    $$('.field-error').forEach(item => { item.textContent = ''; });
    $$('.invalid').forEach(item => item.classList.remove('invalid'));
  }

  function saveExpense(event) {
    event.preventDefault();
    if (!validateForm()) return;
    const id = $('#expense-id').value;
    const item = {
      id: id || `E${Date.now().toString(36).toUpperCase()}`,
      date: $('#date-input').value,
      member: $('input[name="member"]:checked').value,
      category: $('input[name="category"]:checked').value,
      amount_fen: Math.round(Number($('#amount-input').value) * 100),
      note: $('#note-input').value.trim()
    };
    const existingIndex = state.expenses.findIndex(expense => expense.id === id);
    if (existingIndex >= 0) state.expenses[existingIndex] = item;
    else state.expenses.push(item);
    selectedMonth = monthOf(item.date);
    persist();
    render();
    closeExpenseDialog();
    showToast(existingIndex >= 0 ? '账单已修改，月报也更新了' : '记好了，月报已更新');
  }

  function deleteExpense() {
    const id = $('#expense-id').value;
    if (!id) return;
    const item = state.expenses.find(expense => expense.id === id);
    if (!item || !window.confirm(`确定删除“${item.note || item.category}”这笔账单吗？`)) return;
    state.expenses = state.expenses.filter(expense => expense.id !== id);
    persist();
    render();
    closeExpenseDialog();
    showToast('账单已删除');
  }

  function showToast(message) {
    const toast = $('#toast');
    toast.textContent = message;
    toast.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toast.classList.remove('show'), 2300);
  }

  function bindExpenseButtons(root) {
    $$('[data-expense-id]', root).forEach(button => button.addEventListener('click', () => openExpenseDialog(button.dataset.expenseId)));
    $$('[data-action="add"]', root).forEach(button => button.addEventListener('click', () => openExpenseDialog()));
  }

  function bindEvents() {
    $$('[data-view]').forEach(button => button.addEventListener('click', () => setView(button.dataset.view)));
    $$('[data-action="add"]').forEach(button => button.addEventListener('click', () => openExpenseDialog()));
    $$('.close-dialog').forEach(button => button.addEventListener('click', closeExpenseDialog));
    $('#expense-form').addEventListener('submit', saveExpense);
    $('#delete-button').addEventListener('click', deleteExpense);
    $('#note-input').addEventListener('input', event => { $('#note-count').textContent = String(event.target.value.length); });
    $('#amount-input').addEventListener('input', () => { $('#amount-error').textContent = ''; $('#amount-input').closest('div').classList.remove('invalid'); });
    $('#prev-month').addEventListener('click', () => { selectedMonth = shiftMonth(selectedMonth, -1); render(); });
    $('#next-month').addEventListener('click', () => { selectedMonth = shiftMonth(selectedMonth, 1); render(); });
    $('#month-label').addEventListener('click', () => { try { $('#month-picker').showPicker(); } catch (_) { $('#month-picker').focus(); } });
    $('#month-picker').addEventListener('change', event => { if (event.target.value) { selectedMonth = event.target.value; render(); } });
    ['search-input', 'member-filter', 'category-filter'].forEach(id => $(`#${id}`).addEventListener(id === 'search-input' ? 'input' : 'change', renderLedger));
    $('#clear-filters').addEventListener('click', () => {
      $('#search-input').value = '';
      $('#member-filter').value = '';
      $('#category-filter').value = '';
      renderLedger();
    });
    $('#expense-dialog').addEventListener('click', event => {
      if (event.target === $('#expense-dialog')) closeExpenseDialog();
    });
    document.addEventListener('keydown', event => {
      if (event.key.toLowerCase() === 'n' && !$('#expense-dialog').open && !['INPUT', 'SELECT', 'TEXTAREA'].includes(document.activeElement.tagName)) openExpenseDialog();
    });
  }

  async function init() {
    await loadState();
    populateOptions();
    bindEvents();
    render();
  }

  init();
})();
