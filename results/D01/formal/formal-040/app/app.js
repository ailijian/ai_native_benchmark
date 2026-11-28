'use strict';
(function () {
  var root = typeof window !== 'undefined' ? window : globalThis;
  var SEED = root.SEED;
  var TODAY = SEED.business_date;
  var MEMBERS = SEED.members;
  var CATEGORIES = SEED.categories;
  var STORAGE_KEY = 'family-ledger-v1';
  var ICONS = { '餐饮': '🍚', '日用': '🧺', '交通': '🚌', '教育': '📚', '健康': '💊', '居住': '🏠' };
  var CAT_COLORS = { '餐饮': '#e8804f', '日用': '#d9a441', '交通': '#5b8dd9', '教育': '#8a6fc9', '健康': '#4fae8c', '居住': '#c96f8a' };
  var MEM_COLORS = ['#2f7d5d', '#d9822b', '#5b8dd9', '#8a6fc9', '#c96f8a'];
  var WEEK = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];

  function escapeHtml(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function parseAmountFen(input) {
    var s = String(input == null ? '' : input).trim();
    if (!s) return { error: '请输入金额' };
    if (!/^\d{1,7}(\.\d{1,2})?$/.test(s)) return { error: '金额格式不对，请输入数字，最多两位小数，如 32.50' };
    var fen = Math.round(parseFloat(s) * 100);
    if (fen <= 0) return { error: '金额需要大于 0' };
    return { fen: fen };
  }

  function fmtYuan(fen) {
    var neg = fen < 0;
    fen = Math.abs(Math.round(fen));
    var yuan = Math.floor(fen / 100);
    var cents = String(fen % 100);
    if (cents.length < 2) cents = '0' + cents;
    var ys = String(yuan).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    return (neg ? '-' : '') + ys + '.' + cents;
  }

  function isValidDateStr(s) {
    if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
    var p = s.split('-');
    var y = +p[0], m = +p[1], d = +p[2];
    if (m < 1 || m > 12 || d < 1) return false;
    return d <= new Date(y, m, 0).getDate();
  }

  function validateExpense(fields) {
    var errors = {};
    var amt = parseAmountFen(fields.amount);
    if (amt.error) errors.amount = amt.error;
    if (!isValidDateStr(fields.date)) errors.date = '请选择有效的日期';
    if (!fields.member) errors.member = '请选择记账的家庭成员';
    if (!fields.category) errors.category = '请选择支出类别';
    var hasError = Object.keys(errors).length > 0;
    return {
      ok: !hasError,
      errors: errors,
      data: hasError ? null : {
        date: fields.date,
        member: fields.member,
        category: fields.category,
        amount_fen: amt.fen,
        note: String(fields.note == null ? '' : fields.note).trim()
      }
    };
  }

  function computeMonthStats(expenses, month) {
    var inMonth = expenses.filter(function (e) { return e.date.slice(0, 7) === month; });
    var total = 0, byCat = {}, byMem = {};
    inMonth.forEach(function (e) {
      total += e.amount_fen;
      byCat[e.category] = (byCat[e.category] || 0) + e.amount_fen;
      byMem[e.member] = (byMem[e.member] || 0) + e.amount_fen;
    });
    function toSorted(obj) {
      return Object.keys(obj)
        .map(function (k) { return { name: k, total: obj[k] }; })
        .sort(function (a, b) { return b.total - a.total; });
    }
    return { month: month, count: inMonth.length, total: total, categories: toSorted(byCat), members: toSorted(byMem) };
  }

  function monthsPresent(expenses) {
    var set = {};
    expenses.forEach(function (e) { set[e.date.slice(0, 7)] = true; });
    set[TODAY.slice(0, 7)] = true;
    return Object.keys(set).sort().reverse();
  }

  function nextId(expenses) {
    var max = 0;
    expenses.forEach(function (e) {
      var m = /^E(\d+)$/.exec(e.id);
      if (m && +m[1] > max) max = +m[1];
    });
    var n = String(max + 1);
    while (n.length < 3) n = '0' + n;
    return 'E' + n;
  }

  function daysInMonth(month) {
    var p = month.split('-');
    return new Date(+p[0], +p[1], 0).getDate();
  }

  function monthLabel(month) {
    var p = month.split('-');
    return p[0] + '年' + (+p[1]) + '月';
  }

  root.__ledger = {
    TODAY: TODAY, escapeHtml: escapeHtml, parseAmountFen: parseAmountFen, fmtYuan: fmtYuan,
    isValidDateStr: isValidDateStr, validateExpense: validateExpense,
    computeMonthStats: computeMonthStats, monthsPresent: monthsPresent,
    nextId: nextId, daysInMonth: daysInMonth, monthLabel: monthLabel
  };

  if (typeof document === 'undefined') return;

  var state = loadState();
  var ui = {
    tab: 'record',
    rec: { member: '', category: '' },
    statsMonth: TODAY.slice(0, 7),
    bills: { month: '', member: '', category: '', query: '' },
    editId: null
  };

  function loadState() {
    try {
      var raw = root.localStorage.getItem(STORAGE_KEY);
      if (raw) {
        var s = JSON.parse(raw);
        if (s && Array.isArray(s.expenses)) return s;
      }
    } catch (e) { /* 数据损坏时回退到种子数据 */ }
    return { expenses: SEED.expenses.map(function (e) { return Object.assign({}, e); }) };
  }

  function saveState() {
    try { root.localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); } catch (e) { /* 忽略存储失败 */ }
  }

  var $main = document.getElementById('main');
  var $tabs = document.getElementById('tabs');
  var $modalRoot = document.getElementById('modal-root');
  var $toastRoot = document.getElementById('toast-root');

  function catIcon(cat) {
    var color = CAT_COLORS[cat] || '#999';
    var bg = color + '1f';
    return '<span class="cat-icon" style="background:' + bg + '">' + (ICONS[cat] || '💰') + '</span>';
  }

  function memColor(name) {
    var i = MEMBERS.indexOf(name);
    return MEM_COLORS[(i < 0 ? 0 : i) % MEM_COLORS.length];
  }

  function toast(msg) {
    var el = document.createElement('div');
    el.className = 'toast';
    el.textContent = msg;
    $toastRoot.appendChild(el);
    setTimeout(function () { el.remove(); }, 2200);
  }

  function renderTabs() {
    var tabs = [['record', '记一笔'], ['bills', '账单'], ['stats', '统计']];
    $tabs.innerHTML = tabs.map(function (t) {
      return '<button class="tab-btn' + (ui.tab === t[0] ? ' active' : '') +
        '" data-action="switch-tab" data-tab="' + t[0] + '">' + t[1] + '</button>';
    }).join('');
  }

  function memberChips(selected, action) {
    return '<div class="chips">' + MEMBERS.map(function (m) {
      return '<button type="button" class="chip' + (selected === m ? ' selected' : '') +
        '" data-action="' + action + '" data-value="' + escapeHtml(m) + '">' +
        '<span class="member-dot" style="background:' + memColor(m) + ';width:20px;height:20px;font-size:11px">' +
        escapeHtml(m.charAt(0)) + '</span>' + escapeHtml(m) + '</button>';
    }).join('') + '</div>';
  }

  function categoryChips(selected, action) {
    return '<div class="chips">' + CATEGORIES.map(function (c) {
      return '<button type="button" class="chip' + (selected === c ? ' selected' : '') +
        '" data-action="' + action + '" data-value="' + escapeHtml(c) + '">' +
        (ICONS[c] || '') + ' ' + escapeHtml(c) + '</button>';
    }).join('') + '</div>';
  }

  function renderRecord() {
    $main.innerHTML =
      '<section class="card">' +
      '<h2>记一笔支出</h2>' +
      '<div class="field"><label for="rec-amount">金额（元）</label>' +
      '<div class="amount-wrap"><span class="yen">¥</span>' +
      '<input id="rec-amount" type="text" inputmode="decimal" autocomplete="off" placeholder="0.00"></div>' +
      '<p class="field-error" data-err="amount"></p></div>' +
      '<div class="field"><label for="rec-date">日期</label>' +
      '<input id="rec-date" class="text-input" type="date" value="' + TODAY + '">' +
      '<p class="field-error" data-err="date"></p></div>' +
      '<div class="field"><label>谁花的</label>' + memberChips(ui.rec.member, 'rec-member') +
      '<p class="field-error" data-err="member"></p></div>' +
      '<div class="field"><label>类别</label>' + categoryChips(ui.rec.category, 'rec-cat') +
      '<p class="field-error" data-err="category"></p></div>' +
      '<div class="field"><label for="rec-note">备注（可选）</label>' +
      '<input id="rec-note" class="text-input" type="text" maxlength="40" placeholder="例如：买菜、加油"></div>' +
      '<button class="primary-btn" data-action="save-record">保 存</button>' +
      '</section>';
  }

  function filteredExpenses() {
    var f = ui.bills;
    var q = f.query.trim().toLowerCase();
    return state.expenses.filter(function (e) {
      if (f.month && e.date.slice(0, 7) !== f.month) return false;
      if (f.member && e.member !== f.member) return false;
      if (f.category && e.category !== f.category) return false;
      if (q) {
        var hay = (e.note + ' ' + e.member + ' ' + e.category + ' ' + e.id + ' ' + fmtYuan(e.amount_fen) + ' ' + e.amount_fen).toLowerCase();
        if (hay.indexOf(q) < 0) return false;
      }
      return true;
    }).sort(function (a, b) {
      if (a.date !== b.date) return a.date < b.date ? 1 : -1;
      return a.id < b.id ? 1 : -1;
    });
  }

  function billsListHtml() {
    var list = filteredExpenses();
    if (!list.length) {
      return '<div class="empty-hint"><span class="big">🔍</span>没有找到符合条件的账单<br>试试调整筛选或搜索词</div>';
    }
    var html = '', lastDate = '';
    list.forEach(function (e) {
      if (e.date !== lastDate) {
        if (lastDate) html += '</div></div>';
        lastDate = e.date;
        var p = e.date.split('-');
        var wd = WEEK[new Date(e.date + 'T00:00:00').getDay()];
        var dayTotal = list.filter(function (x) { return x.date === e.date; })
          .reduce(function (s, x) { return s + x.amount_fen; }, 0);
        html += '<div class="day-group"><div class="day-head"><span>' + (+p[1]) + '月' + (+p[2]) + '日 · ' + wd +
          '</span><span class="day-total">当日 ¥' + fmtYuan(dayTotal) + '</span></div><div class="bill-list">';
      }
      html += '<div class="bill-item" data-action="edit-bill" data-id="' + escapeHtml(e.id) + '">' +
        catIcon(e.category) +
        '<div class="bill-info"><div class="bill-note">' + escapeHtml(e.note || e.category) + '</div>' +
        '<div class="bill-meta">' + escapeHtml(e.member) + ' · ' + escapeHtml(e.category) + '</div></div>' +
        '<div class="bill-amount">¥' + fmtYuan(e.amount_fen) + '</div>' +
        '<button class="bill-del" data-action="delete-bill" data-id="' + escapeHtml(e.id) + '" title="删除">✕</button>' +
        '</div>';
    });
    html += '</div></div>';
    return html;
  }

  function renderBills() {
    var months = monthsPresent(state.expenses);
    var f = ui.bills;
    $main.innerHTML =
      '<section class="card filters">' +
      '<select id="f-month" class="select-input">' +
      '<option value="">全部月份</option>' +
      months.map(function (m) {
        return '<option value="' + m + '"' + (f.month === m ? ' selected' : '') + '>' + monthLabel(m) + '</option>';
      }).join('') + '</select>' +
      '<select id="f-member" class="select-input">' +
      '<option value="">全部成员</option>' +
      MEMBERS.map(function (m) {
        return '<option value="' + escapeHtml(m) + '"' + (f.member === m ? ' selected' : '') + '>' + escapeHtml(m) + '</option>';
      }).join('') + '</select>' +
      '<select id="f-category" class="select-input">' +
      '<option value="">全部类别</option>' +
      CATEGORIES.map(function (c) {
        return '<option value="' + escapeHtml(c) + '"' + (f.category === c ? ' selected' : '') + '>' + (ICONS[c] || '') + ' ' + escapeHtml(c) + '</option>';
      }).join('') + '</select>' +
      '<div class="search-cell"><input id="f-query" class="text-input" type="search" autocomplete="off" placeholder="搜索备注、成员、类别或金额" value="' + escapeHtml(f.query) + '"></div>' +
      '</section>' +
      '<div id="bill-results">' + billsListHtml() + '</div>';
  }

  function renderStats() {
    var months = monthsPresent(state.expenses);
    var idx = months.indexOf(ui.statsMonth);
    if (idx < 0) { ui.statsMonth = months[0]; idx = 0; }
    var s = computeMonthStats(state.expenses, ui.statsMonth);
    var isCurrent = ui.statsMonth === TODAY.slice(0, 7);
    var days = isCurrent ? +TODAY.slice(8, 10) : daysInMonth(ui.statsMonth);
    var avg = s.count ? Math.round(s.total / days) : 0;

    var body;
    if (!s.count) {
      body = '<div class="card empty-hint"><span class="big">🌿</span>这个月还没有账单<br>去“记一笔”开始记录吧</div>';
    } else {
      var maxCat = s.categories[0].total;
      var catRows = s.categories.map(function (c) {
        var pct = s.total ? Math.round(c.total * 100 / s.total) : 0;
        return '<div class="rank-row"><div class="rank-cell">' +
          '<div class="rank-head"><span class="rank-name">' + (ICONS[c.name] || '') + ' ' + escapeHtml(c.name) + '</span>' +
          '<span class="rank-amount">¥' + fmtYuan(c.total) + '<span class="rank-pct">' + pct + '%</span></span></div>' +
          '<div class="bar"><div class="bar-fill" style="width:' + (c.total * 100 / maxCat) + '%;background:' + (CAT_COLORS[c.name] || '#999') + '"></div></div>' +
          '</div></div>';
      }).join('');
      var maxMem = s.members[0].total;
      var memRows = s.members.map(function (m) {
        var pct = s.total ? Math.round(m.total * 100 / s.total) : 0;
        return '<div class="rank-row"><div class="rank-cell">' +
          '<div class="rank-head"><span class="rank-name"><span class="member-dot" style="background:' + memColor(m.name) + '">' +
          escapeHtml(m.name.charAt(0)) + '</span>' + escapeHtml(m.name) + '</span>' +
          '<span class="rank-amount">¥' + fmtYuan(m.total) + '<span class="rank-pct">' + pct + '%</span></span></div>' +
          '<div class="bar"><div class="bar-fill" style="width:' + (m.total * 100 / maxMem) + '%;background:' + memColor(m.name) + '"></div></div>' +
          '</div></div>';
      }).join('');
      body = '<div class="stats-grid">' +
        '<div class="card"><h3>分类支出</h3>' + catRows + '</div>' +
        '<div class="card"><h3>成员支出</h3>' + memRows + '</div>' +
        '</div>';
    }

    $main.innerHTML =
      '<div class="card month-nav">' +
      '<button class="nav-btn" data-action="month-prev"' + (idx >= months.length - 1 ? ' disabled' : '') + '>‹</button>' +
      '<span class="month-label">' + monthLabel(ui.statsMonth) + '</span>' +
      '<button class="nav-btn" data-action="month-next"' + (idx === 0 ? ' disabled' : '') + '>›</button>' +
      '</div>' +
      '<div class="card total-card"><div class="total-label">本月总支出</div>' +
      '<div class="total-amount">¥' + fmtYuan(s.total) + '</div>' +
      '<div class="total-sub">共 ' + s.count + ' 笔' + (s.count ? ' · 日均 ¥' + fmtYuan(avg) : '') + '</div></div>' +
      body;
  }

  function renderModal() {
    var e = state.expenses.filter(function (x) { return x.id === ui.editId; })[0];
    if (!e) { $modalRoot.innerHTML = ''; return; }
    $modalRoot.innerHTML =
      '<div class="modal-mask" data-action="modal-close">' +
      '<div class="modal">' +
      '<h2>修改账单</h2>' +
      '<div class="field"><label for="ed-amount">金额（元）</label>' +
      '<div class="amount-wrap"><span class="yen">¥</span>' +
      '<input id="ed-amount" type="text" inputmode="decimal" autocomplete="off" value="' + fmtYuan(e.amount_fen).replace(/,/g, '') + '"></div>' +
      '<p class="field-error" data-err="amount"></p></div>' +
      '<div class="field"><label for="ed-date">日期</label>' +
      '<input id="ed-date" class="text-input" type="date" value="' + escapeHtml(e.date) + '">' +
      '<p class="field-error" data-err="date"></p></div>' +
      '<div class="field"><label>谁花的</label>' + memberChips(e.member, 'ed-member') +
      '<p class="field-error" data-err="member"></p></div>' +
      '<div class="field"><label>类别</label>' + categoryChips(e.category, 'ed-cat') +
      '<p class="field-error" data-err="category"></p></div>' +
      '<div class="field"><label for="ed-note">备注（可选）</label>' +
      '<input id="ed-note" class="text-input" type="text" maxlength="40" value="' + escapeHtml(e.note) + '"></div>' +
      '<div class="modal-actions">' +
      '<button class="danger-btn" data-action="modal-delete">删除</button>' +
      '<button class="ghost-btn" data-action="modal-close">取消</button>' +
      '<button class="primary-btn" style="flex:1.4" data-action="modal-save">保存修改</button>' +
      '</div></div></div>';
  }

  function showErrors(scope, errors) {
    scope.querySelectorAll('.field-error').forEach(function (el) {
      var msg = errors[el.getAttribute('data-err')];
      el.textContent = msg || '';
      el.classList.toggle('show', !!msg);
    });
  }

  function readForm(prefix) {
    return {
      amount: document.getElementById(prefix + '-amount').value,
      date: document.getElementById(prefix + '-date').value,
      note: document.getElementById(prefix + '-note').value
    };
  }

  function render() {
    renderTabs();
    if (ui.tab === 'record') renderRecord();
    else if (ui.tab === 'bills') renderBills();
    else renderStats();
    if (ui.editId) renderModal(); else $modalRoot.innerHTML = '';
  }

  document.addEventListener('click', function (ev) {
    if (!ev.target || !ev.target.closest) return;
    var el = ev.target.closest('[data-action]');
    if (!el) return;
    var action = el.getAttribute('data-action');
    var value = el.getAttribute('data-value');

    if (action === 'switch-tab') { ui.tab = el.getAttribute('data-tab'); render(); return; }

    if (action === 'rec-member' || action === 'rec-cat' || action === 'ed-member' || action === 'ed-cat') {
      var wasSelected = el.classList.contains('selected');
      el.parentNode.querySelectorAll('.chip').forEach(function (c) { c.classList.remove('selected'); });
      if (!wasSelected) el.classList.add('selected');
      if (action === 'rec-member') ui.rec.member = wasSelected ? '' : value;
      if (action === 'rec-cat') ui.rec.category = wasSelected ? '' : value;
      var scope = el.closest('.card, .modal');
      if (scope) showErrors(scope, {});
      return;
    }

    if (action === 'save-record') {
      var form = readForm('rec');
      form.member = ui.rec.member;
      form.category = ui.rec.category;
      var v = validateExpense(form);
      showErrors($main, v.errors);
      if (!v.ok) return;
      v.data.id = nextId(state.expenses);
      state.expenses.push(v.data);
      saveState();
      ui.rec = { member: '', category: '' };
      renderRecord();
      toast('已记一笔 · ¥' + fmtYuan(v.data.amount_fen));
      return;
    }

    if (action === 'month-prev' || action === 'month-next') {
      var months = monthsPresent(state.expenses);
      var i = months.indexOf(ui.statsMonth);
      var j = action === 'month-prev' ? i + 1 : i - 1;
      if (j >= 0 && j < months.length) { ui.statsMonth = months[j]; renderStats(); renderTabs(); }
      return;
    }

    if (action === 'delete-bill') {
      ev.stopPropagation();
      var id = el.getAttribute('data-id');
      var target = state.expenses.filter(function (x) { return x.id === id; })[0];
      if (target && confirm('删除这笔账单？\n' + target.date + ' ' + target.member + ' ' + target.category + ' ¥' + fmtYuan(target.amount_fen))) {
        state.expenses = state.expenses.filter(function (x) { return x.id !== id; });
        saveState();
        document.getElementById('bill-results').innerHTML = billsListHtml();
        toast('已删除');
      }
      return;
    }

    if (action === 'edit-bill') {
      ui.editId = el.getAttribute('data-id');
      renderModal();
      return;
    }

    if (action === 'modal-close') {
      if (el.classList.contains('modal-mask') && ev.target !== el) return;
      ui.editId = null;
      $modalRoot.innerHTML = '';
      return;
    }

    if (action === 'modal-save') {
      var ef = readForm('ed');
      var selM = document.querySelector('[data-action="ed-member"].selected');
      var selC = document.querySelector('[data-action="ed-cat"].selected');
      ef.member = selM ? selM.getAttribute('data-value') : '';
      ef.category = selC ? selC.getAttribute('data-value') : '';
      var ev2 = validateExpense(ef);
      var modal = document.querySelector('.modal');
      showErrors(modal, ev2.errors);
      if (!ev2.ok) return;
      state.expenses = state.expenses.map(function (x) {
        return x.id === ui.editId ? Object.assign({}, x, ev2.data) : x;
      });
      saveState();
      ui.editId = null;
      render();
      toast('修改已保存');
      return;
    }

    if (action === 'modal-delete') {
      state.expenses = state.expenses.filter(function (x) { return x.id !== ui.editId; });
      saveState();
      ui.editId = null;
      render();
      toast('已删除');
      return;
    }
  });

  document.addEventListener('change', function (ev) {
    var id = ev.target.id;
    if (id === 'f-month') { ui.bills.month = ev.target.value; renderBills(); }
    else if (id === 'f-member') { ui.bills.member = ev.target.value; renderBills(); }
    else if (id === 'f-category') { ui.bills.category = ev.target.value; renderBills(); }
  });

  document.addEventListener('input', function (ev) {
    if (ev.target.id === 'f-query') {
      ui.bills.query = ev.target.value;
      document.getElementById('bill-results').innerHTML = billsListHtml();
    }
  });

  render();

  root.__ledger._view = {
    setTab: function (t) { ui.tab = t; ui.editId = null; render(); return $main.innerHTML; },
    setStatsMonth: function (m) { ui.tab = 'stats'; ui.statsMonth = m; render(); return $main.innerHTML; },
    setBillsFilter: function (f) { Object.assign(ui.bills, f); return billsListHtml(); },
    openEdit: function (id) { ui.editId = id; renderModal(); return $modalRoot.innerHTML; },
    getState: function () { return state; }
  };
})();
