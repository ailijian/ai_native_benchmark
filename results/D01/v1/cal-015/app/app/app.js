(function () {
  'use strict';
  var C = window.LedgerCore;
  var STORAGE_KEY = 'family-ledger.v1';

  var CATEGORY_COLORS = {
    '\u9910\u996e': '#e8834e',
    '\u65e5\u7528': '#5b8db8',
    '\u4ea4\u901a': '#7c6bc9',
    '\u6559\u80b2': '#d9a441',
    '\u5065\u5eb7': '#4fa98b',
    '\u5c45\u4f4f': '#c46a7a'
  };
  var FALLBACK_COLORS = ['#8a9a5b', '#5f9ea0', '#cd853f', '#9370db', '#20b2aa', '#d2691e'];

  var state = {
    data: null,
    view: 'add',
    editingId: null,
    draft: { amount: '', date: '', member: '', category: '', note: '' },
    listFilter: { month: '', member: '', category: '', keyword: '' },
    reportMonth: ''
  };

  function catColor(name) {
    if (CATEGORY_COLORS[name]) { return CATEGORY_COLORS[name]; }
    var cats = state.data.categories;
    var idx = cats.indexOf(name);
    return FALLBACK_COLORS[(idx < 0 ? 0 : idx) % FALLBACK_COLORS.length];
  }

  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (ch) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch];
    });
  }

  function $(id) { return document.getElementById(id); }

  /* ---------- 数据加载与保存 ---------- */
  function loadData() {
    var raw = null;
    try { raw = window.localStorage.getItem(STORAGE_KEY); } catch (e) { /* 隐私模式下可能不可用 */ }
    if (raw) {
      var parsed = JSON.parse(raw);
      if (parsed && Array.isArray(parsed.expenses)) { return Promise.resolve(parsed); }
    }
    return fetch('fixture.json').then(function (res) {
      if (!res.ok) { throw new Error('HTTP ' + res.status); }
      return res.json();
    }).then(function (fx) {
      return {
        version: 1,
        businessDate: fx.business_date,
        seededFrom: 'fixture.json',
        members: fx.members,
        categories: fx.categories,
        expenses: fx.expenses
      };
    });
  }

  function saveData() {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state.data));
  }

  /* ---------- 导航 ---------- */
  function switchView(name, opts) {
    state.view = name;
    ['add', 'list', 'report'].forEach(function (v) {
      $('view-' + v).hidden = v !== name;
    });
    document.querySelectorAll('.tab').forEach(function (t) {
      if (t.dataset.view === name) { t.setAttribute('aria-current', 'page'); }
      else { t.removeAttribute('aria-current'); }
    });
    if (name === 'list') { renderList(); }
    if (name === 'report') { renderReport(); }
    if (name === 'add' && !(opts && opts.keepForm)) { /* 表单由调用方准备 */ }
    window.scrollTo(0, 0);
  }

  /* ---------- 记一笔 / 编辑 ---------- */
  function renderChips() {
    var mRow = $('f-members');
    mRow.innerHTML = state.data.members.map(function (m) {
      return '<button type="button" class="chip" role="radio" data-member="' + esc(m) + '" aria-checked="' + (state.draft.member === m) + '">' + esc(m) + '</button>';
    }).join('');
    var cRow = $('f-categories');
    cRow.innerHTML = state.data.categories.map(function (c) {
      return '<button type="button" class="chip" role="radio" data-category="' + esc(c) + '" aria-checked="' + (state.draft.category === c) + '">' +
        '<span class="dot" style="background:' + catColor(c) + '"></span>' + esc(c) + '</button>';
    }).join('');
  }

  function renderForm() {
    $('form-title').textContent = state.editingId ? '\u7f16\u8f91\u8d26\u5355' : '\u8bb0\u4e00\u7b14';
    $('f-amount').value = state.draft.amount;
    $('f-date').value = state.draft.date;
    $('f-date').max = state.data.businessDate;
    $('f-note').value = state.draft.note;
    $('btn-delete').hidden = !state.editingId;
    renderChips();
    renderErrors({});
  }

  function renderErrors(errors) {
    ['amount', 'date', 'member', 'category', 'note'].forEach(function (k) {
      var el = $('err-' + k);
      if (errors[k]) { el.textContent = errors[k]; el.hidden = false; }
      else { el.textContent = ''; el.hidden = true; }
    });
    $('amount-wrap').classList.toggle('invalid', !!errors.amount);
  }

  function resetDraftForNew() {
    state.editingId = null;
    state.draft = { amount: '', date: state.data.businessDate, member: '', category: '', note: '' };
  }

  function openNew() {
    resetDraftForNew();
    renderForm();
    switchView('add', { keepForm: true });
    setTimeout(function () { $('f-amount').focus(); }, 50);
  }

  function openEdit(id) {
    var e = state.data.expenses.filter(function (x) { return x.id === id; })[0];
    if (!e) { return; }
    state.editingId = e.id;
    state.draft = {
      amount: (Math.floor(e.amount_fen / 100) + '.' + String(e.amount_fen % 100).padStart(2, '0')).replace(/\.00$/, ''),
      date: e.date,
      member: e.member,
      category: e.category,
      note: e.note || ''
    };
    renderForm();
    switchView('add', { keepForm: true });
  }

  function showToast(msg) {
    var t = $('save-toast');
    t.textContent = msg;
    t.hidden = false;
    clearTimeout(showToast._timer);
    showToast._timer = setTimeout(function () { t.hidden = true; }, 2200);
  }

  function onSave() {
    var v = C.validateExpense(state.draft, {
      businessDate: state.data.businessDate,
      members: state.data.members,
      categories: state.data.categories
    });
    renderErrors(v.errors);
    if (!v.valid) { return; }
    if (state.editingId) {
      var idx = state.data.expenses.findIndex(function (x) { return x.id === state.editingId; });
      state.data.expenses[idx] = {
        id: state.editingId,
        date: state.draft.date,
        member: state.draft.member,
        category: state.draft.category,
        amount_fen: v.fen,
        note: state.draft.note.trim()
      };
      saveData();
      showToast('\u5df2\u4fee\u6539\uff0c\u91d1\u989d ' + C.formatFen(v.fen));
      state.editingId = null;
      resetDraftForNew();
      renderForm();
      switchView('list');
    } else {
      state.data.expenses.push({
        id: C.nextId(state.data.expenses),
        date: state.draft.date,
        member: state.draft.member,
        category: state.draft.category,
        amount_fen: v.fen,
        note: state.draft.note.trim()
      });
      saveData();
      showToast('\u5df2\u8bb0\u4e00\u7b14 ' + C.formatFen(v.fen));
      resetDraftForNew();
      renderForm();
      $('f-amount').focus();
    }
  }

  function onDelete() {
    if (!state.editingId) { return; }
    var e = state.data.expenses.filter(function (x) { return x.id === state.editingId; })[0];
    var label = e ? (C.formatDateCN(e.date) + ' \u300c' + (e.note || e.category) + '\u300d' + C.formatFen(e.amount_fen)) : '\u8fd9\u7b14\u8d26\u5355';
    if (!window.confirm('\u786e\u5b9a\u5220\u9664' + label + '\u5417\uff1f')) { return; }
    state.data.expenses = state.data.expenses.filter(function (x) { return x.id !== state.editingId; });
    saveData();
    state.editingId = null;
    resetDraftForNew();
    renderForm();
    switchView('list');
  }

  /* ---------- 账单 ---------- */
  function fillSelect(el, options, allLabel, current) {
    var html = '<option value="">' + allLabel + '</option>' + options.map(function (o) {
      return '<option value="' + esc(o.value) + '">' + esc(o.label) + '</option>';
    }).join('');
    el.innerHTML = html;
    el.value = current || '';
  }

  function refreshFilterOptions() {
    var months = C.availableMonths(state.data.expenses);
    fillSelect($('q-month'), months.map(function (m) { return { value: m, label: C.formatMonthCN(m) }; }), '\u5168\u90e8\u6708\u4efd', state.listFilter.month);
    fillSelect($('q-member'), state.data.members.map(function (m) { return { value: m, label: m }; }), '\u5168\u90e8\u6210\u5458', state.listFilter.member);
    fillSelect($('q-category'), state.data.categories.map(function (c) { return { value: c, label: c }; }), '\u5168\u90e8\u7c7b\u522b', state.listFilter.category);
    $('q-keyword').value = state.listFilter.keyword;
  }

  function renderList() {
    refreshFilterOptions();
    var f = state.listFilter;
    var items = C.filterExpenses(state.data.expenses, f);
    var groups = C.groupByDate(items);
    var total = C.sumFen(items);

    var monthLabel = f.month ? C.formatMonthCN(f.month) : '\u5168\u90e8';
    $('list-summary').innerHTML = monthLabel + ' \u5171 <strong>' + items.length + '</strong> \u7b14\uff0c\u5408\u8ba1 <strong>' + esc(C.formatFen(total)) + '</strong>';

    $('bill-empty').hidden = items.length > 0;
    $('bill-groups').innerHTML = groups.map(function (g) {
      var rows = g.items.map(function (e) {
        return '<button type="button" class="bill-item" data-id="' + esc(e.id) + '">' +
          '<span class="bill-cat-dot" style="background:' + catColor(e.category) + '"></span>' +
          '<span class="bill-main">' +
            '<span class="bill-note">' + esc(e.note || e.category) + '</span>' +
            '<span class="bill-meta">' + esc(e.category) + ' \u00b7 ' + esc(e.member) + '</span>' +
          '</span>' +
          '<span class="bill-amount">' + esc(C.formatFen(e.amount_fen)) + '</span>' +
        '</button>';
      }).join('');
      return '<div class="day-group">' +
        '<div class="day-head"><span>' + esc(C.formatDateCN(g.date)) + '</span><span class="day-subtotal">' + esc(C.formatFen(g.subtotal)) + '</span></div>' +
        rows + '</div>';
    }).join('');
  }

  /* ---------- 月报 ---------- */
  function prevMonth(m) {
    var p = m.split('-');
    var y = parseInt(p[0], 10), mo = parseInt(p[1], 10) - 1;
    if (mo === 0) { mo = 12; y -= 1; }
    return y + '-' + String(mo).padStart(2, '0');
  }

  function barRows(agg, total) {
    var max = agg.length ? agg[0].total : 0;
    return agg.map(function (a) {
      var pct = total > 0 ? Math.round(a.total * 1000 / total) / 10 : 0;
      return '<div class="bar-row">' +
        '<div class="bar-top">' +
          '<span class="bar-name"><span class="dot" style="background:' + catColor(a.name) + '"></span>' + esc(a.name) + '<span class="bar-count">' + a.count + '\u7b14</span></span>' +
          '<span class="bar-value">' + esc(C.formatFen(a.total)) + '<span class="bar-pct">' + pct + '%</span></span>' +
        '</div>' +
        '<div class="bar-track"><div class="bar-fill" style="width:' + (max > 0 ? Math.round(a.total * 100 / max) : 0) + '%;background:' + catColor(a.name) + '"></div></div>' +
      '</div>';
    }).join('');
  }

  function renderReport() {
    var months = C.availableMonths(state.data.expenses);
    if (!months.length) {
      $('r-month').innerHTML = '';
      $('report-body').innerHTML = '<div class="empty"><p>还没有账单，先去记一笔吧</p></div>';
      return;
    }
    if (!state.reportMonth || months.indexOf(state.reportMonth) === -1) {
      state.reportMonth = months[0];
    }
    fillSelect($('r-month'), months.map(function (m) { return { value: m, label: C.formatMonthCN(m) }; }), '\u9009\u62e9\u6708\u4efd', state.reportMonth);

    var m = state.reportMonth;
    var monthItems = C.filterExpenses(state.data.expenses, { month: m });
    var total = C.sumFen(monthItems);
    var prevItems = C.filterExpenses(state.data.expenses, { month: prevMonth(m) });
    var prevTotal = C.sumFen(prevItems);

    var compare = '';
    if (prevItems.length) {
      var diff = total - prevTotal;
      var diffPct = Math.round(Math.abs(diff) * 1000 / prevTotal) / 10;
      compare = diff === 0
        ? '\u4e0e\u4e0a\u6708\u6301\u5e73'
        : '\u6bd4\u4e0a\u6708' + (diff > 0 ? '<span class="up">\u591a\u82b1 ' + esc(C.formatFen(diff)) + '\uff08+' + diffPct + '%\uff09</span>'
                                    : '<span class="down">\u5c11\u82b1 ' + esc(C.formatFen(-diff)) + '\uff08-' + diffPct + '%\uff09</span>');
    }

    var byCat = C.aggregateBy(monthItems, 'category');
    var byMember = C.aggregateBy(monthItems, 'member');
    var topCat = byCat.length ? byCat[0] : null;

    $('report-body').innerHTML =
      '<div class="report-total">' +
        '<div class="label">' + esc(C.formatMonthCN(m)) + '\u603b\u652f\u51fa</div>' +
        '<div class="value">' + esc(C.formatFen(total)) + '</div>' +
        '<div class="compare">' + (compare || '\u672c\u6708\u5171 ' + monthItems.length + ' \u7b14') + '</div>' +
      '</div>' +
      (monthItems.length ? '' : '<div class="empty"><p>本月还没有支出</p></div>') +
      (byCat.length ? '<div class="report-section"><h3>\u82b1\u5728\u54ea\u91cc</h3>' + barRows(byCat, total) + '</div>' : '') +
      (byMember.length ? '<div class="report-section"><h3>\u8c01\u82b1\u7684</h3>' + barRows(byMember, total) + '</div>' : '') +
      (monthItems.length ? '<div class="report-foot"><span>\u5171 ' + monthItems.length + ' \u7b14</span><span>' +
        (topCat ? '\u6700\u591a\uff1a' + esc(topCat.name) + ' ' + esc(C.formatFen(topCat.total)) : '') + '</span></div>' : '');
  }

  /* ---------- 事件绑定 ---------- */
  function bindEvents() {
    document.querySelectorAll('.tab').forEach(function (t) {
      t.addEventListener('click', function () {
        if (t.dataset.view === 'add') { openNew(); }
        else { switchView(t.dataset.view); }
      });
    });

    $('f-amount').addEventListener('input', function () { state.draft.amount = this.value; });
    $('f-date').addEventListener('change', function () { state.draft.date = this.value; });
    $('f-note').addEventListener('input', function () { state.draft.note = this.value; });

    $('f-members').addEventListener('click', function (ev) {
      var btn = ev.target.closest('[data-member]');
      if (!btn) { return; }
      state.draft.member = btn.dataset.member;
      renderChips();
    });
    $('f-categories').addEventListener('click', function (ev) {
      var btn = ev.target.closest('[data-category]');
      if (!btn) { return; }
      state.draft.category = btn.dataset.category;
      renderChips();
    });

    $('btn-save').addEventListener('click', onSave);
    $('btn-delete').addEventListener('click', onDelete);
    $('f-amount').addEventListener('keydown', function (ev) {
      if (ev.key === 'Enter') { onSave(); }
    });

    ['q-month', 'q-member', 'q-category'].forEach(function (id) {
      $(id).addEventListener('change', function () {
        state.listFilter[id.slice(2)] = this.value;
        renderList();
      });
    });
    $('q-keyword').addEventListener('input', function () {
      state.listFilter.keyword = this.value;
      renderList();
    });
    $('bill-groups').addEventListener('click', function (ev) {
      var item = ev.target.closest('.bill-item');
      if (item) { openEdit(item.dataset.id); }
    });
    $('r-month').addEventListener('change', function () {
      state.reportMonth = this.value;
      renderReport();
    });
  }

  /* ---------- 启动 ---------- */
  function boot() {
    loadData().then(function (data) {
      state.data = data;
      try { saveData(); } catch (e) { /* 保存失败不阻断使用 */ }
      $('boot').hidden = true;
      $('app').hidden = false;
      $('today-label').textContent = C.formatDateCN(data.businessDate);
      bindEvents();
      resetDraftForNew();
      renderForm();
      switchView('add', { keepForm: true });
    }).catch(function (err) {
      var el = $('boot');
      el.classList.add('error');
      el.innerHTML = '<p>\u65e0\u6cd5\u52a0\u8f7d\u8d26\u672c\u6570\u636e\uff08' + esc(err.message) + '\uff09\u3002<br>\u8bf7\u5728\u9879\u76ee\u76ee\u5f55\u8fd0\u884c <code>python3 -m http.server</code>\uff0c\u518d\u6253\u5f00 http://localhost:8000</p>';
    });
  }

  boot();
})();
