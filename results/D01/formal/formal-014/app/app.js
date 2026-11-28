/* 家庭记账本 · UI 层（DOM 与事件） */
(function () {
  'use strict';
  var C = window.FinanceCore;
  var PALETTE = ['#e8734a', '#3d9a74', '#4a7fd6', '#c9a227', '#8e5bce', '#2f9ea0', '#d1618f', '#7a8b3f'];
  var ICONS = {
    plus: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M12 8.5v7M8.5 12h7"/></svg>',
    list: '<svg viewBox="0 0 24 24"><path d="M9 6h11M9 12h11M9 18h11"/><circle cx="4.5" cy="6" r="1.3"/><circle cx="4.5" cy="12" r="1.3"/><circle cx="4.5" cy="18" r="1.3"/></svg>',
    chart: '<svg viewBox="0 0 24 24"><path d="M5 20v-7M12 20V5M19 20v-10M3 20h18"/></svg>',
    gear: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="3.2"/><path d="M12 3v2.6M12 18.4V21M3 12h2.6M18.4 12H21M5.6 5.6l1.9 1.9M16.5 16.5l1.9 1.9M18.4 5.6l-1.9 1.9M7.5 16.5l-1.9 1.9"/></svg>',
    search: '<svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/></svg>'
  };

  function $(id) { return document.getElementById(id); }
  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined && text !== null) n.textContent = text;
    return n;
  }

  var storage = (function () {
    try {
      localStorage.setItem('__probe__', '1');
      localStorage.removeItem('__probe__');
      return localStorage;
    } catch (e) {
      var m = {};
      return {
        getItem: function (k) { return Object.prototype.hasOwnProperty.call(m, k) ? m[k] : null; },
        setItem: function (k, v) { m[k] = String(v); },
        removeItem: function (k) { delete m[k]; }
      };
    }
  })();

  var state = C.loadState(storage, window.__SEED__);
  var TODAY = state.businessDate;
  var editingId = null;
  var sel = { member: null, category: null };
  var filters = { keyword: '', month: '', member: '', category: '' };
  var ovMonth = C.monthOf(TODAY);
  var toastTimer = null;
  var confirmCb = null;

  function save() { C.saveState(storage, state); }
  function catColor(name) {
    var i = state.categories.indexOf(name);
    return PALETTE[(i < 0 ? 0 : i) % PALETTE.length];
  }
  function memberColor(name) {
    var i = state.members.indexOf(name);
    return PALETTE[(i < 0 ? 0 : i + 2) % PALETTE.length];
  }
  function toast(msg) {
    var t = $('toast');
    t.textContent = msg;
    t.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.hidden = true; }, 2200);
  }

  // ---------- 视图切换 ----------
  var VIEWS = ['add', 'ledger', 'overview', 'settings'];
  function switchView(v) {
    VIEWS.forEach(function (name) { $('view-' + name).hidden = name !== v; });
    Array.prototype.forEach.call(document.querySelectorAll('[data-view]'), function (btn) {
      if (btn.classList.contains('nav-btn') || btn.classList.contains('bnav-btn')) {
        btn.classList.toggle('active', btn.getAttribute('data-view') === v);
      }
    });
    if (v === 'add') renderFormChips();
    if (v === 'ledger') renderLedger();
    if (v === 'overview') renderOverview();
    if (v === 'settings') renderSettings();
    window.scrollTo(0, 0);
  }

  // ---------- 记账表单 ----------
  function clearErrors() {
    ['amount', 'member', 'category', 'date', 'note'].forEach(function (k) { $('err-' + k).textContent = ''; });
    $('wrap-amount').classList.remove('invalid');
  }
  function showErrors(errors) {
    Object.keys(errors).forEach(function (k) {
      var e = $('err-' + k);
      if (e) e.textContent = errors[k];
    });
    if (errors.amount) $('wrap-amount').classList.add('invalid');
  }
  function renderChipRow(container, items, kind, addBtnTitle) {
    container.textContent = '';
    items.forEach(function (name) {
      var chip = el('button', 'chip');
      chip.type = 'button';
      if (kind === 'category') chip.appendChild(el('span', 'dot'));
      chip.querySelector('.dot') && (chip.querySelector('.dot').style.background = catColor(name));
      chip.appendChild(el('span', null, name));
      if (sel[kind] === name) chip.classList.add('selected');
      chip.addEventListener('click', function () {
        sel[kind] = sel[kind] === name ? null : name;
        renderFormChips();
      });
      container.appendChild(chip);
    });
    var add = el('button', 'chip chip-add');
    add.type = 'button';
    add.textContent = addBtnTitle;
    add.addEventListener('click', function () {
      var row = kind === 'member' ? $('add-member-row') : $('add-category-row');
      row.hidden = !row.hidden;
      if (!row.hidden) (kind === 'member' ? $('new-member') : $('new-category')).focus();
    });
    container.appendChild(add);
  }
  function renderFormChips() {
    renderChipRow($('chips-member'), state.members, 'member', '+ 新成员');
    renderChipRow($('chips-category'), state.categories, 'category', '+ 新类别');
  }
  function inlineAdd(kind, inputId, errId, rowId, coreFn) {
    var input = $(inputId);
    var name = input.value;
    $(errId).textContent = '';
    var res = coreFn(state, name);
    if (!res.ok) { $(errId).textContent = res.error; return; }
    input.value = '';
    $(rowId).hidden = true;
    sel[kind] = res.name;
    save();
    renderFormChips();
    toast('已添加' + (kind === 'member' ? '成员' : '类别') + '“' + res.name + '”');
  }
  function resetAmountNote() {
    $('f-amount').value = '';
    $('f-note').value = '';
    clearErrors();
  }
  function exitEditMode() {
    editingId = null;
    $('edit-banner').hidden = true;
    $('add-title').textContent = '记一笔';
    $('btn-save').textContent = '保存';
    $('f-date').value = TODAY;
    resetAmountNote();
  }
  function startEdit(id) {
    var e = C.findExpense(state, id);
    if (!e) return;
    editingId = id;
    sel.member = e.member;
    sel.category = e.category;
    $('f-amount').value = C.fenToInput(e.amountFen);
    $('f-date').value = e.date;
    $('f-note').value = e.note || '';
    $('edit-banner-text').textContent = '正在修改 ' + e.date + ' 的账单 · ' + (e.note || e.category);
    $('edit-banner').hidden = false;
    $('add-title').textContent = '修改这笔支出';
    $('btn-save').textContent = '保存修改';
    clearErrors();
    switchView('add');
  }
  function onSubmit() {
    clearErrors();
    var input = {
      amountText: $('f-amount').value,
      member: sel.member,
      category: sel.category,
      date: $('f-date').value,
      note: $('f-note').value
    };
    var res = editingId ? C.updateExpense(state, editingId, input) : C.addExpense(state, input);
    if (!res.ok) { showErrors(res.errors); return; }
    save();
    if (editingId) {
      toast('已保存修改 · ' + C.formatFen(res.expense.amountFen));
      exitEditMode();
      switchView('ledger');
    } else {
      toast('已记 ' + C.formatFen(res.expense.amountFen));
      resetAmountNote();
      $('f-amount').focus();
    }
  }

  // ---------- 账单列表 ----------
  function fillSelect(select, options, value) {
    select.textContent = '';
    options.forEach(function (o) {
      var opt = document.createElement('option');
      opt.value = o.v;
      opt.textContent = o.t;
      if (o.v === value) opt.selected = true;
      select.appendChild(opt);
    });
  }
  function renderLedger() {
    fillSelect($('flt-month'), [{ v: '', t: '全部月份' }].concat(C.listMonths(state).map(function (m) {
      return { v: m, t: C.formatMonthLabel(m) };
    })), filters.month);
    fillSelect($('flt-member'), [{ v: '', t: '全部成员' }].concat(state.members.map(function (m) { return { v: m, t: m }; })), filters.member);
    fillSelect($('flt-category'), [{ v: '', t: '全部类别' }].concat(state.categories.map(function (m) { return { v: m, t: m }; })), filters.category);
    var hasFilter = filters.keyword || filters.month || filters.member || filters.category;
    $('btn-clear-filters').hidden = !hasFilter;

    var list = C.filterExpenses(state, filters);
    var box = $('ledger-list');
    box.textContent = '';
    $('ledger-empty').hidden = list.length > 0;
    if (!list.length) return;

    var curMonth = '';
    var monthWrap = null, monthTotal = null;
    list.forEach(function (e) {
      var m = C.monthOf(e.date);
      if (m !== curMonth) {
        curMonth = m;
        var s = C.monthSummary(state, m);
        monthWrap = el('div', 'exp-row');
        monthWrap.className = 'month-head';
        var left = el('span');
        left.appendChild(el('span', null, C.formatMonthLabel(m)));
        left.appendChild(el('span', 'm-count', s.count + ' 笔'));
        monthTotal = el('span', 'm-amount', C.formatFen(s.totalFen));
        monthWrap.appendChild(left);
        monthWrap.appendChild(monthTotal);
        box.appendChild(monthWrap);
      }
      var row = el('button', 'exp-row');
      row.type = 'button';
      var day = el('span', 'exp-day', C.formatDayLabel(e.date));
      var dot = el('span', 'cat-dot');
      dot.style.background = catColor(e.category);
      var info = el('span', 'exp-info');
      info.appendChild(el('span', 'exp-title', e.note || e.category));
      info.appendChild(el('span', 'exp-sub', e.member + ' · ' + e.category));
      var amount = el('span', 'exp-amount', C.formatFen(e.amountFen));
      row.appendChild(day); row.appendChild(dot); row.appendChild(info); row.appendChild(amount);
      row.addEventListener('click', function () { startEdit(e.id); });
      box.appendChild(row);
    });
  }

  // ---------- 概览 ----------
  function shiftMonth(month, delta) {
    var y = parseInt(month.slice(0, 4), 10);
    var m = parseInt(month.slice(5, 7), 10) + delta;
    if (m < 1) { m = 12; y -= 1; }
    if (m > 12) { m = 1; y += 1; }
    var mm = String(m);
    if (mm.length === 1) mm = '0' + mm;
    return y + '-' + mm;
  }
  function renderOverview() {
    $('ov-month-label').textContent = C.formatMonthLabel(ovMonth);
    var bizMonth = C.monthOf(TODAY);
    $('ov-next').disabled = ovMonth >= bizMonth;
    var s = C.monthSummary(state, ovMonth);
    var totalCard = $('ov-total');
    totalCard.textContent = '';
    totalCard.appendChild(el('p', 'total-label', C.formatMonthLabel(ovMonth) + ' 总支出'));
    totalCard.appendChild(el('p', 'total-amount', C.formatFen(s.totalFen)));
    totalCard.appendChild(el('p', 'total-sub', s.count > 0 ? '共 ' + s.count + ' 笔 · 日均约 ' + C.formatFen(Math.round(s.totalFen / countDays(ovMonth))) : '还没有账单'));

    var has = s.count > 0;
    ['ov-donut-card', 'ov-member-card'].forEach(function (id) { $(id).hidden = !has; });
    $('ov-trend-card').hidden = C.monthlyTotals(state, 6).length === 0;
    $('ov-empty').hidden = has;
    if (!has) return;

    // 环形图
    var svg = $('ov-donut');
    while (svg.firstChild) svg.removeChild(svg.firstChild);
    var NS = 'http://www.w3.org/2000/svg';
    function circle(cls) { var c = document.createElementNS(NS, 'circle'); c.setAttribute('cx', 70); c.setAttribute('cy', 70); c.setAttribute('r', 54); c.setAttribute('fill', 'none'); c.setAttribute('pathLength', '100'); return c; }
    var track = circle();
    track.setAttribute('stroke', '#f0ede5');
    track.setAttribute('stroke-width', '16');
    svg.appendChild(track);
    var cum = 0;
    s.byCategory.forEach(function (item) {
      var seg = circle();
      seg.setAttribute('stroke', catColor(item.name));
      seg.setAttribute('stroke-width', '16');
      var len = item.fen * 100 / s.totalFen;
      seg.setAttribute('stroke-dasharray', len + ' ' + (100 - len));
      seg.setAttribute('stroke-dashoffset', String(25 - cum));
      svg.appendChild(seg);
      cum += len;
    });
    var center = document.createElementNS(NS, 'text');
    center.setAttribute('x', 70); center.setAttribute('y', 66);
    center.setAttribute('text-anchor', 'middle');
    center.setAttribute('class', 'donut-center-amount');
    center.textContent = '共';
    var center2 = document.createElementNS(NS, 'text');
    center2.setAttribute('x', 70); center2.setAttribute('y', 84);
    center2.setAttribute('text-anchor', 'middle');
    center2.setAttribute('class', 'donut-center-total');
    center2.textContent = C.formatFen(s.totalFen);
    svg.appendChild(center); svg.appendChild(center2);

    var legend = $('ov-legend');
    legend.textContent = '';
    s.byCategory.forEach(function (item) {
      var row = el('div', 'legend-row');
      var dot = el('span', 'cat-dot');
      dot.style.background = catColor(item.name);
      row.appendChild(dot);
      row.appendChild(el('span', 'l-name', item.name));
      row.appendChild(el('span', 'l-amount', C.formatFen(item.fen)));
      row.appendChild(el('span', 'l-pct', item.percent.toFixed(1) + '%'));
      legend.appendChild(row);
    });

    var membersBox = $('ov-members');
    membersBox.textContent = '';
    var maxMem = s.byMember.length ? s.byMember[0].fen : 1;
    s.byMember.forEach(function (item) {
      var row = el('div', 'bar-row');
      row.appendChild(el('span', 'bar-name', item.name));
      var track2 = el('span', 'bar-track');
      var fill = el('span', 'bar-fill');
      fill.style.width = Math.max(4, Math.round(item.fen * 100 / maxMem)) + '%';
      fill.style.background = memberColor(item.name);
      track2.appendChild(fill);
      row.appendChild(track2);
      row.appendChild(el('span', 'bar-amount', C.formatFen(item.fen)));
      membersBox.appendChild(row);
    });

    var trendBox = $('ov-trend');
    trendBox.textContent = '';
    var totals = C.monthlyTotals(state, 6);
    var maxT = totals.reduce(function (a, x) { return Math.max(a, x.fen); }, 1);
    totals.forEach(function (t) {
      var col = el('div', 'trend-col');
      col.appendChild(el('span', 'trend-val', '¥' + Math.round(t.fen / 100)));
      var bar = el('span', 'trend-bar' + (t.month === ovMonth ? ' hot' : ''));
      bar.style.height = Math.max(4, Math.round(t.fen * 100 / maxT)) + '%';
      col.appendChild(bar);
      col.appendChild(el('span', 'trend-label', parseInt(t.month.slice(5), 10) + '月'));
      trendBox.appendChild(col);
    });
  }
  function countDays(month) {
    var y = parseInt(month.slice(0, 4), 10);
    var m = parseInt(month.slice(5, 7), 10);
    var days = [31, (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0 ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
    var last = days[m - 1];
    if (month === C.monthOf(TODAY)) last = parseInt(TODAY.slice(8, 10), 10);
    return last;
  }

  // ---------- 设置 ----------
  function renderManageList(container, names, colorFn) {
    container.textContent = '';
    names.forEach(function (name) {
      var item = el('span', 'manage-item');
      var dot = el('span', 'cat-dot');
      dot.style.background = colorFn(name);
      item.appendChild(dot);
      item.appendChild(el('span', null, name));
      container.appendChild(item);
    });
  }
  function renderSettings() {
    renderManageList($('set-members'), state.members, memberColor);
    renderManageList($('set-categories'), state.categories, catColor);
  }
  function addFromSettings(inputId, errId, coreFn, kind) {
    var input = $(inputId);
    $(errId).textContent = '';
    var res = coreFn(state, input.value);
    if (!res.ok) { $(errId).textContent = res.error; return; }
    input.value = '';
    save();
    renderSettings();
    toast('已添加“' + res.name + '”');
  }

  // ---------- 确认弹层 ----------
  function askConfirm(title, body, yesLabel, onYes) {
    $('confirm-title').textContent = title;
    $('confirm-body').textContent = body;
    $('confirm-yes').textContent = yesLabel;
    confirmCb = onYes;
    $('confirm-mask').hidden = false;
  }
  function closeConfirm() {
    $('confirm-mask').hidden = true;
    confirmCb = null;
  }

  // ---------- 初始化 ----------
  function init() {
    Array.prototype.forEach.call(document.querySelectorAll('[data-icon]'), function (n) {
      n.innerHTML = ICONS[n.getAttribute('data-icon')] || '';
    });
    Array.prototype.forEach.call(document.querySelectorAll('[data-view]'), function (btn) {
      btn.addEventListener('click', function () { switchView(btn.getAttribute('data-view')); });
    });

    $('f-date').value = TODAY;
    $('f-date').addEventListener('change', function () { $('err-date').textContent = ''; });
    $('f-amount').addEventListener('input', function () { $('wrap-amount').classList.remove('invalid'); $('err-amount').textContent = ''; });
    $('btn-save').addEventListener('click', onSubmit);
    $('btn-cancel-edit').addEventListener('click', function () { exitEditMode(); switchView('ledger'); });
    $('btn-edit-delete').addEventListener('click', function () {
      var e = C.findExpense(state, editingId);
      if (!e) return;
      askConfirm('删除这笔账单？', e.date + ' · ' + e.member + ' · ' + e.category + ' · ' + C.formatFen(e.amountFen), '确定删除', function () {
        C.deleteExpense(state, e.id);
        save();
        exitEditMode();
        renderLedger();
        toast('已删除');
        switchView('ledger');
      });
    });

    $('btn-new-member').addEventListener('click', function () { inlineAdd('member', 'new-member', 'err-member', 'add-member-row', C.addMember); });
    $('btn-new-category').addEventListener('click', function () { inlineAdd('category', 'new-category', 'err-category', 'add-category-row', C.addCategory); });
    ['new-member', 'new-category'].forEach(function (id) {
      $(id).addEventListener('keydown', function (ev) {
        if (ev.key === 'Enter') { ev.preventDefault(); $(id === 'new-member' ? 'btn-new-member' : 'btn-new-category').click(); }
      });
    });

    $('f-search').addEventListener('input', function () { filters.keyword = this.value; renderLedger(); });
    $('flt-month').addEventListener('change', function () { filters.month = this.value; renderLedger(); });
    $('flt-member').addEventListener('change', function () { filters.member = this.value; renderLedger(); });
    $('flt-category').addEventListener('change', function () { filters.category = this.value; renderLedger(); });
    $('btn-clear-filters').addEventListener('click', function () {
      filters = { keyword: '', month: '', member: '', category: '' };
      $('f-search').value = '';
      renderLedger();
    });

    $('ov-prev').addEventListener('click', function () { ovMonth = shiftMonth(ovMonth, -1); renderOverview(); });
    $('ov-next').addEventListener('click', function () {
      if (ovMonth < C.monthOf(TODAY)) { ovMonth = shiftMonth(ovMonth, 1); renderOverview(); }
    });

    $('set-member-add').addEventListener('click', function () { addFromSettings('set-member-input', 'set-member-err', C.addMember, 'member'); });
    $('set-category-add').addEventListener('click', function () { addFromSettings('set-category-input', 'set-category-err', C.addCategory, 'category'); });
    $('btn-reset').addEventListener('click', function () {
      askConfirm('重置为示例数据？', '将清除本机上的全部记账修改，恢复为最初的 24 条示例账单。', '确定重置', function () {
        C.clearState(storage);
        state = C.loadState(storage, window.__SEED__);
        sel = { member: null, category: null };
        filters = { keyword: '', month: '', member: '', category: '' };
        $('f-search').value = '';
        exitEditMode();
        renderSettings();
        renderFormChips();
        toast('已恢复示例数据');
        switchView('add');
      });
    });

    $('confirm-no').addEventListener('click', closeConfirm);
    $('confirm-yes').addEventListener('click', function () { var cb = confirmCb; closeConfirm(); if (cb) cb(); });
    $('confirm-mask').addEventListener('click', function (ev) { if (ev.target === this) closeConfirm(); });

    switchView('add');
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
