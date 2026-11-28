'use strict';

/* ================= 纯函数（可在 node 中单测） ================= */

function parseAmountToFen(input) {
  var s = String(input == null ? '' : input).trim().replace(/[,，\s]/g, '');
  if (!/^\d+(\.\d{1,2})?$/.test(s)) return null;
  var parts = s.split('.');
  if (parts[0].length > 7) return null;
  var fen = parseInt(parts[0], 10) * 100 + parseInt((parts[1] || '').concat('00').slice(0, 2), 10);
  if (!Number.isSafeInteger(fen) || fen <= 0 || fen > 999999999) return null;
  return fen;
}

function formatFen(fen) {
  var n = Math.round(fen);
  var sign = n < 0 ? '-' : '';
  var abs = Math.abs(n);
  var yuan = Math.floor(abs / 100).toLocaleString('zh-CN');
  return sign + yuan + '.' + String(abs % 100).padStart(2, '0');
}

function isValidDateStr(s) {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  var p = s.split('-').map(Number);
  var d = new Date(p[0], p[1] - 1, p[2]);
  return d.getFullYear() === p[0] && d.getMonth() === p[1] - 1 && d.getDate() === p[2];
}

function monthKey(dateStr) { return dateStr.slice(0, 7); }

function availableMonths(expenses) {
  var set = {};
  expenses.forEach(function (e) { set[monthKey(e.date)] = true; });
  return Object.keys(set).sort();
}

function formatMonthLabel(mk) {
  var p = mk.split('-');
  return p[0] + '年' + parseInt(p[1], 10) + '月';
}

function computeMonthStats(expenses, mk) {
  var list = expenses.filter(function (e) { return monthKey(e.date) === mk; });
  var totalFen = 0;
  var catMap = {}, memMap = {};
  list.forEach(function (e) {
    totalFen += e.amountFen;
    catMap[e.category] = (catMap[e.category] || 0) + e.amountFen;
    memMap[e.member] = (memMap[e.member] || 0) + e.amountFen;
  });
  function toSorted(map) {
    return Object.keys(map).map(function (k) { return { name: k, fen: map[k] }; })
      .sort(function (a, b) { return b.fen - a.fen || a.name.localeCompare(b.name, 'zh'); });
  }
  return { count: list.length, totalFen: totalFen, byCategory: toSorted(catMap), byMember: toSorted(memMap) };
}

function filterExpenses(expenses, f) {
  f = f || {};
  var member = f.member || 'all';
  var category = f.category || 'all';
  var kw = (f.q || '').trim().toLowerCase();
  return expenses.filter(function (e) {
    if (member !== 'all' && e.member !== member) return false;
    if (category !== 'all' && e.category !== category) return false;
    if (kw) {
      var hay = ((e.note || '') + ' ' + e.member + ' ' + e.category).toLowerCase();
      if (hay.indexOf(kw) === -1) return false;
    }
    return true;
  });
}

function shiftMonth(mk, delta) {
  var p = mk.split('-').map(Number);
  var d = new Date(p[0], p[1] - 1 + delta, 1);
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0');
}

function daysInMonth(mk) {
  var p = mk.split('-').map(Number);
  return new Date(p[0], p[1], 0).getDate();
}

var WEEKDAY = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];

function formatDayLabel(dateStr) {
  var p = dateStr.split('-').map(Number);
  var d = new Date(p[0], p[1] - 1, p[2]);
  return p[1] + '月' + p[2] + '日 · ' + WEEKDAY[d.getDay()];
}

var CATEGORY_STYLE = {
  '餐饮': { icon: '🍜', color: '#f4a259' },
  '日用': { icon: '🧺', color: '#5b8def' },
  '交通': { icon: '🚌', color: '#9b6df2' },
  '教育': { icon: '📚', color: '#2ec4b6' },
  '健康': { icon: '💊', color: '#ef6f6c' },
  '居住': { icon: '🏠', color: '#8cb369' }
};
var FALLBACK_STYLE = { icon: '🧾', color: '#94a3b8' };
function catStyle(name) { return CATEGORY_STYLE[name] || FALLBACK_STYLE; }

/* ================= 存储 ================= */

var STORE_KEY = 'family-ledger-v1';
var state = null;
var ui = {
  tab: 'add',
  month: null,
  add: { member: null, category: null },
  filters: { member: 'all', category: 'all', q: '' }
};

function loadState() {
  try {
    var raw = localStorage.getItem(STORE_KEY);
    if (!raw) return null;
    var data = JSON.parse(raw);
    if (!data || !Array.isArray(data.expenses)) return null;
    return data;
  } catch (e) { return null; }
}

function saveState() {
  localStorage.setItem(STORE_KEY, JSON.stringify(state));
}

function seedFromFixture(fx) {
  return {
    businessDate: fx.business_date,
    members: fx.members.slice(),
    categories: fx.categories.slice(),
    nextSeq: fx.expenses.length + 1,
    expenses: fx.expenses.map(function (e, i) {
      return {
        id: e.id, date: e.date, member: e.member, category: e.category,
        amountFen: e.amount_fen, note: e.note || '', seq: i + 1
      };
    })
  };
}

function newExpenseId() {
  return 'X' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
}

/* ================= DOM 工具 ================= */

function byId(id) { return document.getElementById(id); }

function el(tag, cls, text) {
  var node = document.createElement(tag);
  if (cls) node.className = cls;
  if (text != null) node.textContent = text;
  return node;
}

var toastTimer = null;
function toast(msg) {
  var t = byId('toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(function () { t.classList.remove('show'); }, 2200);
}

function showError(id, msg) {
  var node = byId(id);
  if (!node) return;
  node.textContent = msg || '';
  node.classList.toggle('show', !!msg);
}

/* ================= 页签切换 ================= */

function switchTab(tab, focusAmount) {
  ui.tab = tab;
  document.body.dataset.tab = tab;
  document.querySelectorAll('.tab').forEach(function (b) {
    b.classList.toggle('active', b.dataset.tab === tab);
  });
  if (tab === 'list') renderListView();
  if (tab === 'stats') renderStatsView();
  if (tab === 'add' && focusAmount) byId('add-amount').focus({ preventScroll: true });
}

/* ================= 记一笔 ================= */

function renderAddChips() {
  var memWrap = byId('add-members');
  memWrap.innerHTML = '';
  state.members.forEach(function (m) {
    var chip = el('button', 'chip', m);
    chip.type = 'button';
    chip.classList.toggle('selected', ui.add.member === m);
    chip.addEventListener('click', function () {
      ui.add.member = (ui.add.member === m) ? null : m;
      showError('err-member', '');
      renderAddChips();
    });
    memWrap.appendChild(chip);
  });

  var catWrap = byId('add-categories');
  catWrap.innerHTML = '';
  state.categories.forEach(function (c) {
    var chip = el('button', 'chip');
    chip.type = 'button';
    var st = catStyle(c);
    var dot = el('span', 'dot');
    dot.style.background = st.color;
    chip.appendChild(dot);
    chip.appendChild(document.createTextNode(st.icon + ' ' + c));
    chip.classList.toggle('selected', ui.add.category === c);
    chip.addEventListener('click', function () {
      ui.add.category = (ui.add.category === c) ? null : c;
      showError('err-category', '');
      renderAddChips();
    });
    catWrap.appendChild(chip);
  });
}

function validateExpenseFields(fields) {
  var errs = {};
  var fen = parseAmountToFen(fields.amount);
  if (fen == null) {
    errs.amount = fields.amount.trim() === '' ? '请输入金额' : '金额格式不正确，请输入大于 0、最多两位小数的数字，例如 32.5 或 32.50';
  }
  if (!isValidDateStr(fields.date)) {
    errs.date = '请选择有效的日期';
  }
  if (!fields.member) errs.member = '请选择家庭成员';
  if (!fields.category) errs.category = '请选择支出类别';
  if ((fields.note || '').length > 50) errs.note = '备注最多 50 个字';
  return { errs: errs, fen: fen };
}

function handleAddSave() {
  var fields = {
    amount: byId('add-amount').value,
    date: byId('add-date').value,
    member: ui.add.member,
    category: ui.add.category,
    note: byId('add-note').value.trim()
  };
  var v = validateExpenseFields(fields);
  showError('err-amount', v.errs.amount);
  showError('err-date', v.errs.date);
  showError('err-member', v.errs.member);
  showError('err-category', v.errs.category);
  byId('amount-field').classList.toggle('invalid', !!v.errs.amount);
  if (Object.keys(v.errs).length > 0) {
    if (v.errs.amount) byId('add-amount').focus();
    return;
  }

  state.expenses.push({
    id: newExpenseId(),
    date: fields.date,
    member: fields.member,
    category: fields.category,
    amountFen: v.fen,
    note: fields.note,
    seq: state.nextSeq++
  });
  saveState();

  ui.month = monthKey(fields.date);
  byId('add-amount').value = '';
  byId('add-note').value = '';
  byId('amount-field').classList.remove('invalid');
  toast('已记下 ¥' + formatFen(v.fen) + ' · ' + fields.category);
  renderHeaderSub();
}

/* ================= 月份导航 ================= */

function monthNavInfo() {
  var months = availableMonths(state.expenses);
  if (months.length === 0) return { months: [], index: -1 };
  var idx = months.indexOf(ui.month);
  if (idx === -1) {
    var below = months.filter(function (m) { return m <= ui.month; });
    ui.month = below.length ? below[below.length - 1] : months[0];
    idx = months.indexOf(ui.month);
  }
  return { months: months, index: idx };
}

function bindMonthNav(prevId, nextId) {
  byId(prevId).addEventListener('click', function () {
    var info = monthNavInfo();
    if (info.index > 0) { ui.month = info.months[info.index - 1]; renderCurrentView(); }
  });
  byId(nextId).addEventListener('click', function () {
    var info = monthNavInfo();
    if (info.index > -1 && info.index < info.months.length - 1) { ui.month = info.months[info.index + 1]; renderCurrentView(); }
  });
}

function renderMonthBar(prefix) {
  var info = monthNavInfo();
  byId(prefix + '-month-label').textContent = info.months.length ? formatMonthLabel(ui.month) : '暂无账单';
  var stats = computeMonthStats(state.expenses, ui.month);
  byId(prefix + '-month-total').textContent = info.months.length
    ? '共 ' + stats.count + ' 笔 · 支出 ¥' + formatFen(stats.totalFen)
    : '记一笔后这里会显示月度汇总';
  byId(prefix + '-prev').disabled = info.index <= 0;
  byId(prefix + '-next').disabled = info.index === -1 || info.index >= info.months.length - 1;
}

function renderCurrentView() {
  renderHeaderSub();
  if (ui.tab === 'list') renderListView();
  if (ui.tab === 'stats') renderStatsView();
}

/* ================= 账单列表 ================= */

function renderFilterChips() {
  var memWrap = byId('list-member-filter');
  memWrap.innerHTML = '';
  ['all'].concat(state.members).forEach(function (m) {
    var label = m === 'all' ? '全部成员' : m;
    var chip = el('button', 'chip', label);
    chip.type = 'button';
    chip.classList.toggle('selected', ui.filters.member === m);
    chip.addEventListener('click', function () { ui.filters.member = m; renderListView(); });
    memWrap.appendChild(chip);
  });

  var catWrap = byId('list-category-filter');
  catWrap.innerHTML = '';
  ['all'].concat(state.categories).forEach(function (c) {
    var chip = el('button', 'chip');
    chip.type = 'button';
    if (c === 'all') {
      chip.textContent = '全部类别';
    } else {
      var st = catStyle(c);
      var dot = el('span', 'dot');
      dot.style.background = st.color;
      chip.appendChild(dot);
      chip.appendChild(document.createTextNode(c));
    }
    chip.classList.toggle('selected', ui.filters.category === c);
    chip.addEventListener('click', function () { ui.filters.category = c; renderListView(); });
    catWrap.appendChild(chip);
  });
}

function renderListView() {
  renderMonthBar('list');
  renderFilterChips();

  var wrap = byId('list-days');
  wrap.innerHTML = '';

  var monthList = state.expenses.filter(function (e) { return monthKey(e.date) === ui.month; });
  var filtered = filterExpenses(monthList, ui.filters);

  if (filtered.length === 0) {
    var empty = el('div', 'empty');
    var big = el('span', 'big', monthList.length === 0 ? '🗓️' : '🔍');
    empty.appendChild(big);
    empty.appendChild(el('div', null, monthList.length === 0
      ? formatMonthLabel(ui.month) + '还没有账单，去“记一笔”吧'
      : '没有符合筛选条件的账单，试试调整筛选'));
    wrap.appendChild(empty);
    return;
  }

  filtered.sort(function (a, b) {
    if (a.date !== b.date) return a.date < b.date ? 1 : -1;
    return b.seq - a.seq;
  });

  var groups = [];
  var lastDate = null;
  filtered.forEach(function (e) {
    if (e.date !== lastDate) {
      groups.push({ date: e.date, items: [], totalFen: 0 });
      lastDate = e.date;
    }
    var g = groups[groups.length - 1];
    g.items.push(e);
    g.totalFen += e.amountFen;
  });

  groups.forEach(function (g) {
    var group = el('div', 'day-group');
    var head = el('div', 'day-head');
    head.appendChild(el('span', null, formatDayLabel(g.date)));
    head.appendChild(el('span', 'day-total', '当日 ¥' + formatFen(g.totalFen)));
    group.appendChild(head);

    var card = el('div', 'day-card');
    g.items.forEach(function (e) {
      var row = el('button', 'expense-row');
      row.type = 'button';
      var st = catStyle(e.category);
      var icon = el('div', 'cat-icon', st.icon);
      icon.style.background = st.color + '22';
      row.appendChild(icon);

      var main = el('div', 'exp-main');
      main.appendChild(el('div', 'exp-note', e.note || e.category));
      main.appendChild(el('div', 'exp-meta', e.member + ' · ' + e.category));
      row.appendChild(main);

      row.appendChild(el('div', 'exp-amount', '¥' + formatFen(e.amountFen)));
      row.addEventListener('click', function () { openEditor(e.id); });
      card.appendChild(row);
    });
    group.appendChild(card);
    wrap.appendChild(group);
  });
}

/* ================= 统计 ================= */

function donutSVG(items, totalFen) {
  var NS = 'http://www.w3.org/2000/svg';
  var svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('width', '140');
  svg.setAttribute('height', '140');
  svg.setAttribute('viewBox', '0 0 140 140');
  var r = 54, cx = 70, cy = 70, sw = 20;
  var C = 2 * Math.PI * r;

  var bg = document.createElementNS(NS, 'circle');
  bg.setAttribute('cx', cx); bg.setAttribute('cy', cy); bg.setAttribute('r', r);
  bg.setAttribute('fill', 'none'); bg.setAttribute('stroke', '#eef1f4'); bg.setAttribute('stroke-width', sw);
  svg.appendChild(bg);

  var offset = 0;
  items.forEach(function (it) {
    if (totalFen <= 0) return;
    var frac = it.fen / totalFen;
    var seg = document.createElementNS(NS, 'circle');
    seg.setAttribute('cx', cx); seg.setAttribute('cy', cy); seg.setAttribute('r', r);
    seg.setAttribute('fill', 'none');
    seg.setAttribute('stroke', catStyle(it.name).color);
    seg.setAttribute('stroke-width', sw);
    var len = Math.max(0, frac * C - 1.5);
    seg.setAttribute('stroke-dasharray', len + ' ' + (C - len));
    seg.setAttribute('stroke-dashoffset', String(-offset * C));
    seg.setAttribute('transform', 'rotate(-90 ' + cx + ' ' + cy + ')');
    svg.appendChild(seg);
    offset += frac;
  });

  var t1 = document.createElementNS(NS, 'text');
  t1.setAttribute('x', cx); t1.setAttribute('y', cy - 2); t1.setAttribute('text-anchor', 'middle');
  t1.setAttribute('class', 'donut-center-num');
  t1.textContent = '¥' + formatFen(totalFen);
  svg.appendChild(t1);
  var t2 = document.createElementNS(NS, 'text');
  t2.setAttribute('x', cx); t2.setAttribute('y', cy + 16); t2.setAttribute('text-anchor', 'middle');
  t2.setAttribute('class', 'donut-center-lab');
  t2.textContent = '本月总支出';
  svg.appendChild(t2);
  return svg;
}

function pctLabel(fen, totalFen) {
  if (totalFen <= 0) return '0%';
  var p = fen / totalFen * 100;
  return (p >= 10 ? p.toFixed(0) : p.toFixed(1)) + '%';
}

function renderStatsView() {
  renderMonthBar('stats');
  var body = byId('stats-body');
  body.innerHTML = '';

  var stats = computeMonthStats(state.expenses, ui.month);
  if (stats.count === 0) {
    var empty = el('div', 'empty');
    empty.appendChild(el('span', 'big', '📊'));
    empty.appendChild(el('div', null, formatMonthLabel(ui.month) + '还没有支出记录'));
    body.appendChild(empty);
    return;
  }

  var avgDays = ui.month === monthKey(state.businessDate)
    ? parseInt(state.businessDate.slice(8, 10), 10)
    : daysInMonth(ui.month);
  var avgFen = Math.round(stats.totalFen / avgDays);

  var grid = el('div', 'summary-grid');
  var c1 = el('div', 'summary-cell hero');
  c1.appendChild(el('div', 'label', '本月支出'));
  c1.appendChild(el('div', 'value', '¥' + formatFen(stats.totalFen)));
  grid.appendChild(c1);
  var c2 = el('div', 'summary-cell');
  c2.appendChild(el('div', 'label', '记账笔数'));
  c2.appendChild(el('div', 'value', String(stats.count)));
  grid.appendChild(c2);
  var c3 = el('div', 'summary-cell');
  c3.appendChild(el('div', 'label', '日均支出'));
  c3.appendChild(el('div', 'value', '¥' + formatFen(avgFen)));
  grid.appendChild(c3);
  body.appendChild(grid);

  var catCard = el('div', 'card');
  catCard.appendChild(el('h3', 'section-title', '钱花在了哪些地方'));
  var dw = el('div', 'donut-wrap');
  dw.appendChild(donutSVG(stats.byCategory, stats.totalFen));
  var legend = el('div', 'legend');
  stats.byCategory.forEach(function (it) {
    var row = el('div', 'legend-row');
    var dot = el('span', 'dot');
    dot.style.background = catStyle(it.name).color;
    row.appendChild(dot);
    row.appendChild(el('span', 'name', catStyle(it.name).icon + ' ' + it.name));
    row.appendChild(el('span', 'amt', '¥' + formatFen(it.fen)));
    row.appendChild(el('span', 'pct', pctLabel(it.fen, stats.totalFen)));
    legend.appendChild(row);
  });
  dw.appendChild(legend);
  catCard.appendChild(dw);
  body.appendChild(catCard);

  var memCard = el('div', 'card');
  memCard.appendChild(el('h3', 'section-title', '每位成员花多少'));
  var maxFen = stats.byMember.length ? stats.byMember[0].fen : 1;
  state.members.forEach(function (m) {
    var it = stats.byMember.filter(function (x) { return x.name === m; })[0];
    var fen = it ? it.fen : 0;
    var row = el('div', 'member-row');
    var head = el('div', 'member-head');
    var left = el('span', null, m);
    head.appendChild(left);
    var right = el('span');
    right.appendChild(el('span', 'amt', '¥' + formatFen(fen)));
    right.appendChild(el('span', 'pct', pctLabel(fen, stats.totalFen)));
    head.appendChild(right);
    row.appendChild(head);
    var track = el('div', 'bar-track');
    var fill = el('div', 'bar-fill');
    fill.style.width = (fen / maxFen * 100) + '%';
    fill.style.background = fen > 0 ? 'linear-gradient(90deg,#0e7c66,#3aa98f)' : '#eef1f4';
    track.appendChild(fill);
    row.appendChild(track);
    memCard.appendChild(row);
  });
  body.appendChild(memCard);
}

/* ================= 编辑弹窗 ================= */

function openEditor(id) {
  var exp = state.expenses.filter(function (e) { return e.id === id; })[0];
  if (!exp) return;
  var root = byId('modal-root');
  root.innerHTML = '';

  var draft = { member: exp.member, category: exp.category };

  var mask = el('div', 'modal-mask');
  var modal = el('div', 'modal');

  var head = el('div', 'modal-head');
  head.appendChild(el('div', 'modal-title', '修改这笔支出'));
  var closeBtn = el('button', 'modal-close', '✕');
  closeBtn.type = 'button';
  head.appendChild(closeBtn);
  modal.appendChild(head);

  var amtField = el('div', 'amount-field');
  amtField.appendChild(el('span', 'yen', '¥'));
  var amtInput = el('input');
  amtInput.type = 'text';
  amtInput.inputMode = 'decimal';
  amtInput.value = (exp.amountFen / 100).toFixed(2);
  amtField.appendChild(amtInput);
  modal.appendChild(amtField);
  var errAmount = el('p', 'field-error');
  modal.appendChild(errAmount);

  function fieldBlock(labelText) {
    var f = el('div', 'field');
    f.appendChild(el('label', null, labelText));
    return f;
  }

  var dateBlock = fieldBlock('日期');
  var dateInput = el('input');
  dateInput.type = 'date';
  dateInput.value = exp.date;
  dateBlock.appendChild(dateInput);
  var errDate = el('p', 'field-error');
  dateBlock.appendChild(errDate);
  modal.appendChild(dateBlock);

  var memBlock = fieldBlock('谁花的');
  var memChips = el('div', 'chips');
  memBlock.appendChild(memChips);
  var errMember = el('p', 'field-error');
  memBlock.appendChild(errMember);
  modal.appendChild(memBlock);

  var catBlock = fieldBlock('花在哪');
  var catChips = el('div', 'chips');
  catBlock.appendChild(catChips);
  var errCategory = el('p', 'field-error');
  catBlock.appendChild(errCategory);
  modal.appendChild(catBlock);

  function paintChips() {
    memChips.innerHTML = '';
    state.members.forEach(function (m) {
      var chip = el('button', 'chip', m);
      chip.type = 'button';
      chip.classList.toggle('selected', draft.member === m);
      chip.addEventListener('click', function () { draft.member = m; errMember.classList.remove('show'); paintChips(); });
      memChips.appendChild(chip);
    });
    catChips.innerHTML = '';
    state.categories.forEach(function (c) {
      var chip = el('button', 'chip');
      chip.type = 'button';
      var st = catStyle(c);
      var dot = el('span', 'dot');
      dot.style.background = st.color;
      chip.appendChild(dot);
      chip.appendChild(document.createTextNode(st.icon + ' ' + c));
      chip.classList.toggle('selected', draft.category === c);
      chip.addEventListener('click', function () { draft.category = c; errCategory.classList.remove('show'); paintChips(); });
      catChips.appendChild(chip);
    });
  }
  paintChips();

  var noteBlock = fieldBlock('备注（可选）');
  var noteInput = el('input');
  noteInput.type = 'text';
  noteInput.maxLength = 50;
  noteInput.value = exp.note || '';
  noteBlock.appendChild(noteInput);
  modal.appendChild(noteBlock);

  var actions = el('div', 'modal-actions');
  var delBtn = el('button', 'btn-danger', '删除');
  delBtn.type = 'button';
  var saveBtn = el('button', 'btn-primary', '保存修改');
  saveBtn.type = 'button';
  actions.appendChild(delBtn);
  actions.appendChild(saveBtn);
  modal.appendChild(actions);

  mask.appendChild(modal);
  root.appendChild(mask);

  function close() { root.innerHTML = ''; }
  closeBtn.addEventListener('click', close);
  mask.addEventListener('click', function (ev) { if (ev.target === mask) close(); });

  saveBtn.addEventListener('click', function () {
    var v = validateExpenseFields({
      amount: amtInput.value,
      date: dateInput.value,
      member: draft.member,
      category: draft.category,
      note: noteInput.value.trim()
    });
    function mark(node, msg) {
      node.textContent = msg || '';
      node.classList.toggle('show', !!msg);
    }
    mark(errAmount, v.errs.amount);
    mark(errDate, v.errs.date);
    mark(errMember, v.errs.member);
    mark(errCategory, v.errs.category);
    amtField.classList.toggle('invalid', !!v.errs.amount);
    if (Object.keys(v.errs).length > 0) return;

    exp.amountFen = v.fen;
    exp.date = dateInput.value;
    exp.member = draft.member;
    exp.category = draft.category;
    exp.note = noteInput.value.trim();
    saveState();
    ui.month = monthKey(exp.date);
    close();
    toast('已更新为 ¥' + formatFen(exp.amountFen));
    renderCurrentView();
  });

  delBtn.addEventListener('click', function () {
    if (!window.confirm('确定删除这笔 ¥' + formatFen(exp.amountFen) + ' 的' + exp.category + '支出吗？')) return;
    state.expenses = state.expenses.filter(function (e) { return e.id !== exp.id; });
    saveState();
    close();
    toast('已删除这笔支出');
    renderCurrentView();
  });

  amtInput.focus();
}

/* ================= 头部概览 ================= */

function renderHeaderSub() {
  var mk = monthKey(state.businessDate);
  var stats = computeMonthStats(state.expenses, mk);
  byId('header-sub').textContent = formatMonthLabel(mk) + '已支出 ¥' + formatFen(stats.totalFen);
}

/* ================= 初始化 ================= */

function bindGlobalEvents() {
  document.querySelectorAll('.tab').forEach(function (b) {
    b.addEventListener('click', function () { switchTab(b.dataset.tab, true); });
  });

  var amtInput = byId('add-amount');
  amtInput.addEventListener('focus', function () { byId('amount-field').classList.add('focused'); });
  amtInput.addEventListener('blur', function () { byId('amount-field').classList.remove('focused'); });
  amtInput.addEventListener('input', function () {
    showError('err-amount', '');
    byId('amount-field').classList.remove('invalid');
  });
  amtInput.addEventListener('keydown', function (ev) {
    if (ev.key === 'Enter') handleAddSave();
  });
  byId('add-save').addEventListener('click', handleAddSave);

  var searchTimer = null;
  byId('list-search').addEventListener('input', function (ev) {
    clearTimeout(searchTimer);
    var val = ev.target.value;
    searchTimer = setTimeout(function () { ui.filters.q = val; renderListView(); }, 200);
  });

  bindMonthNav('list-prev', 'list-next');
  bindMonthNav('stats-prev', 'stats-next');
}

async function init() {
  var saved = loadState();
  if (saved) {
    state = saved;
  } else {
    var resp = await fetch('fixture.json');
    if (!resp.ok) throw new Error('fixture ' + resp.status);
    var fx = await resp.json();
    state = seedFromFixture(fx);
    saveState();
  }
  ui.month = monthKey(state.businessDate);
  byId('add-date').value = state.businessDate;
  bindGlobalEvents();
  renderAddChips();
  renderHeaderSub();
  switchTab('add');
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    parseAmountToFen: parseAmountToFen,
    formatFen: formatFen,
    isValidDateStr: isValidDateStr,
    computeMonthStats: computeMonthStats,
    filterExpenses: filterExpenses,
    availableMonths: availableMonths,
    shiftMonth: shiftMonth,
    seedFromFixture: seedFromFixture,
    validateExpenseFields: validateExpenseFields
  };
} else if (typeof document !== 'undefined' && document.getElementById('app')) {
  init().catch(function (err) {
    console.error(err);
    document.getElementById('fatal').hidden = false;
    document.getElementById('tabbar').style.display = 'none';
  });
}
