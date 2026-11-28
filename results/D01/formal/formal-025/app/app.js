(function () {
'use strict';

var STORAGE_KEY = 'home-ledger-v1';
var PREF_KEY = 'home-ledger-prefs-v1';

var state = null;
var prefs = { lastMember: null };
var listFilters = { month: '', member: '', category: '', text: '' };
var statsMonth = null;

var CAT_COLORS = {
  '餐饮': '#f97316',
  '日用': '#0ea5e9',
  '交通': '#8b5cf6',
  '教育': '#10b981',
  '健康': '#ef4444',
  '居住': '#f59e0b'
};
var FALLBACK_COLORS = ['#64748b', '#0d9488', '#d946ef', '#3b82f6', '#84cc16', '#e11d48'];
var MEMBER_COLORS = ['#0d9488', '#d946ef', '#f59e0b', '#3b82f6', '#ef4444', '#64748b'];

var ICON_PATHS = {
  '餐饮': '<path d="M7 3v7a2.5 2.5 0 0 0 5 0V3"/><path d="M9.5 10.5V21"/><path d="M17.5 3c-1.5 2-2.2 4-2.2 6 0 1.6.8 2.6 2.2 3V21"/>',
  '日用': '<path d="M6 8h12l1 12.5H5L6 8z"/><path d="M9 8V6a3 3 0 0 1 6 0v2"/>',
  '交通': '<rect x="4" y="4" width="16" height="12.5" rx="2.5"/><path d="M4 10.5h16"/><path d="M7.5 16.5V20M16.5 16.5V20"/><path d="M7.5 13.4h.01M16.5 13.4h.01"/>',
  '教育': '<path d="M5 4.5h10.5a3.5 3.5 0 0 1 3.5 3.5v12H8.5A3.5 3.5 0 0 1 5 16.5z"/><path d="M5 16.5a3.5 3.5 0 0 1 3.5-3.5H19"/>',
  '健康': '<path d="M12 21C6.5 16.5 3 13 3 9.2 3 6.3 5.2 4 8 4c1.7 0 3.1.8 4 2.1C12.9 4.8 14.3 4 16 4c2.8 0 5 2.3 5 5.2 0 3.8-3.5 7.3-9 11.8z"/><path d="M12 9.8v4.4M9.8 12h4.4"/>',
  '居住': '<path d="M3 11l9-8 9 8"/><path d="M5.5 9.8V21h13V9.8"/><path d="M10 21v-6h4v6"/>',
  'default': '<circle cx="12" cy="12" r="8"/><path d="M12 8v8M8 12h8"/>'
};

function iconSvg(name, extraClass) {
  var body = ICON_PATHS[name] || ICON_PATHS['default'];
  return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"' + (extraClass ? ' class="' + extraClass + '"' : '') + '>' + body + '</svg>';
}

function catColor(name) {
  if (CAT_COLORS[name]) return CAT_COLORS[name];
  var i = state ? state.categories.indexOf(name) : -1;
  return FALLBACK_COLORS[(i < 0 ? 0 : i) % FALLBACK_COLORS.length];
}

function memberColor(name) {
  var i = state ? state.members.indexOf(name) : -1;
  return MEMBER_COLORS[(i < 0 ? 0 : i) % MEMBER_COLORS.length];
}

function rgba(hex, alpha) {
  var r = parseInt(hex.slice(1, 3), 16);
  var g = parseInt(hex.slice(3, 5), 16);
  var b = parseInt(hex.slice(5, 7), 16);
  return 'rgba(' + r + ',' + g + ',' + b + ',' + alpha + ')';
}

function h(tag, props) {
  var el = document.createElement(tag);
  props = props || {};
  Object.keys(props).forEach(function (k) {
    var v = props[k];
    if (v === null || v === undefined || v === false) return;
    if (k === 'class') el.className = v;
    else if (k === 'html') el.innerHTML = v;
    else if (k.slice(0, 2) === 'on' && typeof v === 'function') el.addEventListener(k.slice(2), v);
    else el.setAttribute(k, v);
  });
  for (var i = 2; i < arguments.length; i++) {
    var c = arguments[i];
    if (c === null || c === undefined || c === false) continue;
    el.appendChild(typeof c === 'string' || typeof c === 'number' ? document.createTextNode(String(c)) : c);
  }
  return el;
}

function genId() {
  return 'E' + Date.now().toString(36).toUpperCase() + Math.random().toString(36).slice(2, 6).toUpperCase();
}

function persist() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch (err) {
    showToast('保存失败:浏览器本地存储不可用');
  }
}

function loadPrefs() {
  try {
    var raw = localStorage.getItem(PREF_KEY);
    if (raw) {
      var p = JSON.parse(raw);
      if (p && typeof p === 'object') prefs = p;
    }
  } catch (err) { /* 忽略,用默认偏好 */ }
}

function savePrefs() {
  try { localStorage.setItem(PREF_KEY, JSON.stringify(prefs)); } catch (err) { /* 忽略 */ }
}

var toastTimer = null;
function showToast(msg) {
  var t = document.getElementById('toast');
  if (!t) return;
  t.textContent = msg;
  t.hidden = false;
  void t.offsetWidth;
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(function () {
    t.classList.remove('show');
    setTimeout(function () { t.hidden = true; }, 300);
  }, 2200);
}

/* ---------------- 支出表单(记账与编辑共用) ---------------- */

function buildExpenseForm(opts) {
  var initial = opts.initial || {};
  var selectedCategory = initial.category && state.categories.indexOf(initial.category) !== -1 ? initial.category : state.categories[0];
  var selectedMember = initial.member && state.members.indexOf(initial.member) !== -1 ? initial.member
    : (prefs.lastMember && state.members.indexOf(prefs.lastMember) !== -1 ? prefs.lastMember : state.members[0]);

  var amountInput = h('input', {
    class: 'amount-input', type: 'text', inputmode: 'decimal', autocomplete: 'off',
    placeholder: '0.00', 'aria-label': '金额(元)',
    value: initial.amountFen ? LedgerCore.fenToInput(initial.amountFen) : ''
  });
  var amountField = h('div', { class: 'field' },
    h('label', { class: 'field-label' }, '金额'),
    h('div', { class: 'amount-box' }, h('span', { class: 'amount-prefix' }, '¥'), amountInput),
    h('div', { class: 'field-error' })
  );

  var dateInput = h('input', { class: 'text-input', type: 'date', value: initial.date || LedgerCore.todayStr(), max: '9999-12-31' });
  var dateField = h('div', { class: 'field' },
    h('label', { class: 'field-label' }, '日期'), dateInput, h('div', { class: 'field-error' })
  );

  var memberErr = h('div', { class: 'field-error' });
  var memberChips = state.members.map(function (m) {
    var chip = h('button', { type: 'button', class: 'chip' + (m === selectedMember ? ' active' : '') }, m);
    chip.addEventListener('click', function () {
      selectedMember = m;
      memberChipEls.forEach(function (c) { c.classList.remove('active'); c.classList.remove('has-error'); });
      chip.classList.add('active');
      memberErr.textContent = '';
    });
    return chip;
  });
  var memberChipEls = memberChips;
  var memberField = h('div', { class: 'field' },
    h('label', { class: 'field-label' }, '谁花的'),
    h('div', { class: 'chip-row' }, memberChips), memberErr
  );

  var catErr = h('div', { class: 'field-error' });
  var catBtns = state.categories.map(function (c) {
    var color = catColor(c);
    var btn = h('button', {
      type: 'button',
      class: 'cat-btn' + (c === selectedCategory ? ' active' : ''),
      style: c === selectedCategory ? 'color:' + color : ''
    },
      h('span', { class: 'cat-icon', style: 'background:' + rgba(color, .13) + ';color:' + color, html: iconSvg(c) }),
      c
    );
    btn.addEventListener('click', function () {
      selectedCategory = c;
      catBtnEls.forEach(function (b, i) {
        b.classList.remove('active');
        b.style.color = '';
        if (state.categories[i] === c) b.style.color = catColor(c);
      });
      catErr.textContent = '';
    });
    return btn;
  });
  var catBtnEls = catBtns;
  var catField = h('div', { class: 'field' },
    h('label', { class: 'field-label' }, '类别'),
    h('div', { class: 'cat-grid' }, catBtns), catErr
  );

  var noteInput = h('input', { class: 'text-input', type: 'text', maxlength: '30', placeholder: '加点备注(可选)', value: initial.note || '' });
  var noteField = h('div', { class: 'field' }, h('label', { class: 'field-label' }, '备注'), noteInput);

  var submitBtn = h('button', { type: 'button', class: 'btn-primary' }, opts.submitLabel || '保存');
  submitBtn.addEventListener('click', function () {
    clearErrors();
    var parsed = LedgerCore.parseAmountToFen(amountInput.value);
    var candidate = {
      date: dateInput.value,
      member: selectedMember,
      category: selectedCategory,
      amountFen: parsed.ok ? parsed.fen : 0
    };
    var errors = LedgerCore.validateExpense(candidate, state);
    if (!parsed.ok) errors.amount = parsed.error;
    if (errors.amount) { setFieldError(amountField, errors.amount); }
    if (errors.date) { setFieldError(dateField, errors.date); }
    if (errors.member) { memberErr.textContent = errors.member; memberChips.forEach(function (c) { c.classList.add('has-error'); }); }
    if (errors.category) { catErr.textContent = errors.category; }
    if (Object.keys(errors).length) {
      if (errors.amount) amountInput.focus();
      return;
    }
    opts.onSubmit({
      date: candidate.date,
      member: candidate.member,
      category: candidate.category,
      amountFen: candidate.amountFen,
      note: noteInput.value.trim()
    });
  });

  function setFieldError(field, msg) {
    field.classList.add('has-error');
    var box = field.querySelector('.field-error');
    if (box) box.textContent = msg;
  }
  function clearErrors() {
    [amountField, dateField].forEach(function (f) {
      f.classList.remove('has-error');
      f.querySelector('.field-error').textContent = '';
    });
    memberErr.textContent = '';
    catErr.textContent = '';
    memberChips.forEach(function (c) { c.classList.remove('has-error'); });
  }

  var root = h('div', {}, amountField, catField, memberField, dateField, noteField, submitBtn);

  return {
    root: root,
    focusAmount: function () { amountInput.focus(); },
    reset: function (keepMember, keepCategory) {
      amountInput.value = '';
      noteInput.value = '';
      dateInput.value = LedgerCore.todayStr();
      clearErrors();
      if (keepCategory && state.categories.indexOf(keepCategory) !== -1) {
        selectedCategory = keepCategory;
        catBtnEls.forEach(function (b, i) {
          var on = state.categories[i] === keepCategory;
          b.classList.toggle('active', on);
          b.style.color = on ? catColor(keepCategory) : '';
        });
      }
    }
  };
}

/* ---------------- 视图:记一笔 ---------------- */

function renderAdd(view) {
  view.appendChild(h('h1', { class: 'view-title' }, '记一笔'));
  var form = buildExpenseForm({
    submitLabel: '保存这笔支出',
    onSubmit: function (v) {
      state.expenses.push({ id: genId(), date: v.date, member: v.member, category: v.category, amountFen: v.amountFen, note: v.note });
      prefs.lastMember = v.member;
      savePrefs();
      persist();
      showToast('已记一笔 ' + LedgerCore.formatFen(v.amountFen));
      form.reset(v.member, v.category);
      form.focusAmount();
    }
  });
  view.appendChild(h('section', { class: 'card' }, form.root));
}

/* ---------------- 视图:账单 ---------------- */

function renderList(view) {
  view.appendChild(h('h1', { class: 'view-title' }, '账单'));

  var months = LedgerCore.listMonths(state.expenses);
  var resultBox = h('div', { id: 'list-results' });

  var searchInput = h('input', {
    class: 'search-input', type: 'search', placeholder: '搜索备注、类别、成员…',
    value: listFilters.text, 'aria-label': '搜索账单'
  });
  searchInput.addEventListener('input', function () {
    listFilters.text = searchInput.value;
    renderResults();
  });

  function buildSelect(options, current, onPick) {
    var sel = h('select', { class: 'filter-select' });
    options.forEach(function (o) {
      var opt = h('option', { value: o.value }, o.label);
      if (o.value === current) opt.selected = true;
      sel.appendChild(opt);
    });
    sel.addEventListener('change', function () { onPick(sel.value); renderResults(); });
    return sel;
  }

  var monthSel = buildSelect(
    [{ value: '', label: '全部月份' }].concat(months.map(function (m) { return { value: m, label: LedgerCore.monthLabel(m) }; })),
    listFilters.month,
    function (v) { listFilters.month = v; }
  );
  var memberSel = buildSelect(
    [{ value: '', label: '全部成员' }].concat(state.members.map(function (m) { return { value: m, label: m }; })),
    listFilters.member,
    function (v) { listFilters.member = v; }
  );
  var catSel = buildSelect(
    [{ value: '', label: '全部类别' }].concat(state.categories.map(function (c) { return { value: c, label: c }; })),
    listFilters.category,
    function (v) { listFilters.category = v; }
  );

  view.appendChild(searchInput);
  view.appendChild(h('div', { class: 'filter-row' }, monthSel, memberSel, catSel));
  view.appendChild(resultBox);

  function renderResults() {
    resultBox.innerHTML = '';
    var filtered = LedgerCore.filterExpenses(state.expenses, listFilters);
    var totalFen = filtered.reduce(function (s, e) { return s + e.amountFen; }, 0);
    resultBox.appendChild(h('div', { class: 'result-summary' },
      '共 ' + filtered.length + ' 笔 · 合计 ' + LedgerCore.formatFen(totalFen)));

    if (!filtered.length) {
      resultBox.appendChild(h('div', { class: 'empty' },
        h('div', { class: 'empty-title' }, '没有符合条件的账单'),
        '换个关键词或筛选条件试试'));
      return;
    }

    LedgerCore.groupByMonth(filtered).forEach(function (g) {
      resultBox.appendChild(h('div', { class: 'month-head' },
        h('span', {}, LedgerCore.monthLabel(g.month)),
        h('span', { class: 'month-total' }, LedgerCore.formatFen(g.totalFen))));
      var card = h('div', { class: 'card list-card' });
      g.items.forEach(function (e) {
        var color = catColor(e.category);
        card.appendChild(h('button', { type: 'button', class: 'list-item', onclick: function () { openEditSheet(e); } },
          h('span', { class: 'item-icon', style: 'background:' + rgba(color, .13) + ';color:' + color, html: iconSvg(e.category) }),
          h('span', { class: 'item-main' },
            h('span', { class: 'item-note' }, e.note || e.category),
            h('span', { class: 'item-sub' }, e.member + ' · ' + e.date.slice(5).replace('-', '/') + ' · ' + e.category)),
          h('span', { class: 'item-amount' }, LedgerCore.formatFen(e.amountFen))
        ));
      });
      resultBox.appendChild(card);
    });
  }

  renderResults();
}

/* ---------------- 视图:统计 ---------------- */

function renderStats(view) {
  view.appendChild(h('h1', { class: 'view-title' }, '统计'));

  if (!state.expenses.length) {
    view.appendChild(h('div', { class: 'card empty' },
      h('div', { class: 'empty-title' }, '还没有任何账单'),
      h('button', { type: 'button', class: 'link-btn', onclick: function () { location.hash = '#/add'; } }, '去记第一笔 →')));
    return;
  }

  var months = LedgerCore.listMonths(state.expenses);
  var lo = months[months.length - 1];
  var curMonth = LedgerCore.monthKey(LedgerCore.todayStr());
  var hi = curMonth > months[0] ? curMonth : months[0];
  if (!statsMonth || statsMonth < lo || statsMonth > hi) statsMonth = months[0];

  var today = LedgerCore.todayStr();
  var stats = LedgerCore.computeMonthStats(state.expenses, statsMonth, today);
  var prev = LedgerCore.computeMonthStats(state.expenses, LedgerCore.prevMonth(statsMonth), today);

  var card = h('section', { class: 'card' });
  var prevBtn = h('button', { type: 'button', class: 'stepper-btn', 'aria-label': '上个月', disabled: statsMonth <= lo }, '‹');
  var nextBtn = h('button', { type: 'button', class: 'stepper-btn', 'aria-label': '下个月', disabled: statsMonth >= hi }, '›');
  prevBtn.addEventListener('click', function () { statsMonth = LedgerCore.prevMonth(statsMonth); render(); });
  nextBtn.addEventListener('click', function () {
    var p = statsMonth.split('-').map(Number);
    var d = new Date(p[0], p[1], 1);
    statsMonth = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0');
    render();
  });
  card.appendChild(h('div', { class: 'stepper' }, prevBtn,
    h('span', { class: 'stepper-label' }, LedgerCore.monthLabel(statsMonth)), nextBtn));
  card.appendChild(h('div', { class: 'hero-total' }, LedgerCore.formatFen(stats.totalFen)));

  var deltaText;
  if (prev.totalFen > 0 && stats.totalFen > 0) {
    var pct = Math.round((stats.totalFen - prev.totalFen) / prev.totalFen * 1000) / 10;
    deltaText = pct > 0 ? '较上月 +' + pct + '%' : (pct < 0 ? '较上月 ' + pct + '%' : '与上月持平');
  } else {
    deltaText = '较上月 —';
  }
  card.appendChild(h('div', { class: 'hero-sub' }, deltaText));
  view.appendChild(card);

  view.appendChild(h('div', { class: 'mini-cards' },
    h('div', { class: 'mini-card' },
      h('div', { class: 'mini-value' }, String(stats.count)),
      h('div', { class: 'mini-label' }, '本月笔数')),
    h('div', { class: 'mini-card' },
      h('div', { class: 'mini-value' }, LedgerCore.formatFen(stats.dailyAvgFen)),
      h('div', { class: 'mini-label' }, '日均支出')),
    h('div', { class: 'mini-card' },
      h('div', { class: 'mini-value' }, stats.count ? LedgerCore.formatFen(Math.round(stats.totalFen / stats.count)) : '—'),
      h('div', { class: 'mini-label' }, '笔均支出'))
  ));

  var grid = h('div', { class: 'stat-grid-2' });

  var catCard = h('section', { class: 'card' }, h('div', { class: 'stat-card-title' }, '按类别'));
  if (!stats.byCategory.length) {
    catCard.appendChild(h('div', { class: 'hero-sub' }, '本月暂无支出'));
  }
  stats.byCategory.forEach(function (row) {
    var color = catColor(row.name);
    catCard.appendChild(h('div', { class: 'bar-row' },
      h('div', { class: 'bar-head' },
        h('span', { class: 'bar-dot-icon', style: 'background:' + rgba(color, .13) + ';color:' + color, html: iconSvg(row.name) }),
        h('span', { class: 'bar-name' }, row.name),
        h('span', { class: 'bar-amount' }, LedgerCore.formatFen(row.totalFen)),
        h('span', { class: 'bar-pct' }, row.pct + '%')),
      h('div', { class: 'bar' }, h('div', { class: 'bar-fill', style: 'width:' + Math.max(row.pct, 2) + '%;background:' + color }))
    ));
  });
  grid.appendChild(catCard);

  var memCard = h('section', { class: 'card' }, h('div', { class: 'stat-card-title' }, '按成员'));
  if (!stats.byMember.length) {
    memCard.appendChild(h('div', { class: 'hero-sub' }, '本月暂无支出'));
  }
  stats.byMember.forEach(function (row) {
    var color = memberColor(row.name);
    memCard.appendChild(h('div', { class: 'bar-row' },
      h('div', { class: 'bar-head' },
        h('span', { class: 'member-tag', style: 'background:' + color }, row.name.slice(0, 1)),
        h('span', { class: 'bar-name' }, row.name),
        h('span', { class: 'bar-amount' }, LedgerCore.formatFen(row.totalFen)),
        h('span', { class: 'bar-pct' }, row.pct + '%')),
      h('div', { class: 'bar' }, h('div', { class: 'bar-fill', style: 'width:' + Math.max(row.pct, 2) + '%;background:' + color }))
    ));
  });
  grid.appendChild(memCard);
  view.appendChild(grid);
}

/* ---------------- 编辑弹层 ---------------- */

function openEditSheet(expense) {
  var overlay = h('div', { class: 'sheet-overlay' });
  overlay.addEventListener('click', function (ev) { if (ev.target === overlay) close(); });

  function close() {
    if (overlay.parentNode) overlay.parentNode.removeChild(overlay);
    document.removeEventListener('keydown', onKey);
  }
  function onKey(ev) { if (ev.key === 'Escape') close(); }
  document.addEventListener('keydown', onKey);

  var delBtn = h('button', { type: 'button', class: 'btn-danger' }, '删除这笔账单');
  var armed = false, disarmTimer = null;
  delBtn.addEventListener('click', function () {
    if (!armed) {
      armed = true;
      delBtn.classList.add('armed');
      delBtn.textContent = '确认删除?再点一次';
      disarmTimer = setTimeout(function () {
        armed = false;
        delBtn.classList.remove('armed');
        delBtn.textContent = '删除这笔账单';
      }, 3000);
      return;
    }
    clearTimeout(disarmTimer);
    state.expenses = state.expenses.filter(function (x) { return x.id !== expense.id; });
    persist();
    close();
    render();
    showToast('已删除这笔账单');
  });

  var form = buildExpenseForm({
    initial: expense,
    submitLabel: '保存修改',
    onSubmit: function (v) {
      expense.date = v.date;
      expense.member = v.member;
      expense.category = v.category;
      expense.amountFen = v.amountFen;
      expense.note = v.note;
      persist();
      close();
      render();
      showToast('已更新为 ' + LedgerCore.formatFen(v.amountFen));
    }
  });

  var sheet = h('div', { class: 'sheet', role: 'dialog', 'aria-label': '修改账单' },
    h('div', { class: 'sheet-head' },
      h('span', { class: 'sheet-title' }, '修改账单'),
      h('button', { type: 'button', class: 'sheet-close', 'aria-label': '关闭', onclick: close }, '✕')),
    form.root,
    delBtn
  );
  overlay.appendChild(sheet);
  document.body.appendChild(overlay);
}

/* ---------------- 路由与启动 ---------------- */

function currentRoute() {
  var hash = location.hash || '#/add';
  if (hash.indexOf('#/list') === 0) return '#/list';
  if (hash.indexOf('#/stats') === 0) return '#/stats';
  return '#/add';
}

function render() {
  if (!state) return;
  var view = document.getElementById('view');
  view.innerHTML = '';
  var route = currentRoute();
  if (route === '#/list') renderList(view);
  else if (route === '#/stats') renderStats(view);
  else renderAdd(view);
  document.querySelectorAll('[data-route]').forEach(function (btn) {
    btn.classList.toggle('active', btn.getAttribute('data-route') === route);
  });
  window.scrollTo(0, 0);
}

function seedFromFixture() {
  return fetch('fixture.json', { cache: 'no-store' })
    .then(function (r) {
      if (!r.ok) throw new Error('读取 fixture.json 失败(HTTP ' + r.status + ')');
      return r.json();
    })
    .then(LedgerCore.normalizeFixture)
    .catch(function (err) {
      if (typeof window.SEED_DATA !== 'undefined') return LedgerCore.normalizeFixture(window.SEED_DATA);
      throw err;
    });
}

function showFatal(err) {
  var view = document.getElementById('view');
  view.innerHTML = '';
  view.appendChild(h('div', { class: 'card empty' },
    h('div', { class: 'empty-title' }, '账本初始化失败'),
    h('p', {}, String(err && err.message ? err.message : err)),
    h('button', { type: 'button', class: 'link-btn', onclick: function () { location.reload(); } }, '重新加载')));
}

function start() {
  var months = LedgerCore.listMonths(state.expenses);
  statsMonth = months.length ? months[0] : LedgerCore.monthKey(LedgerCore.todayStr());
  if (!location.hash) location.replace('#/add');
  render();
}

function init() {
  loadPrefs();
  document.querySelectorAll('[data-route]').forEach(function (btn) {
    btn.addEventListener('click', function () { location.hash = btn.getAttribute('data-route'); });
  });
  window.addEventListener('hashchange', render);

  var raw = null;
  try { raw = localStorage.getItem(STORAGE_KEY); } catch (err) { /* 隐私模式等 */ }
  if (raw) {
    try {
      var parsed = JSON.parse(raw);
      if (parsed && Array.isArray(parsed.expenses) && Array.isArray(parsed.members) && Array.isArray(parsed.categories) && parsed.expenses.length >= 0) {
        state = parsed;
        start();
        return;
      }
    } catch (err) { /* 损坏则重新初始化 */ }
  }

  var view = document.getElementById('view');
  view.innerHTML = '';
  view.appendChild(h('div', { class: 'loading' }, '正在准备账本…'));
  seedFromFixture().then(function (seeded) {
    state = seeded;
    persist();
    start();
  }, showFatal);
}

document.addEventListener('DOMContentLoaded', init);
})();
