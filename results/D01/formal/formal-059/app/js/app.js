/* ==========================================================================
   app.js —— 启动与交互
   底部导航、记一笔（自制数字键盘）、保存与撤销、主题、快捷键
   ========================================================================== */
(function (global) {
  'use strict';

  var Store = global.Store;
  var UI = global.UI;

  var current = 'overview';
  var amountText = '';
  var draft = { category: '', member: '', date: '', note: '' };

  function $(sel, root) { return (root || document).querySelector(sel); }
  function $$(sel, root) { return UI.$$(sel, root); }
  function money(fen) { return Store.formatYuan(fen); }

  /* ---------------- 主题 ---------------- */

  function applyTheme() {
    var mode = Store.getState().settings.theme || 'auto';
    var dark = mode === 'dark' || (mode === 'auto' && global.matchMedia && global.matchMedia('(prefers-color-scheme: dark)').matches);
    document.documentElement.setAttribute('data-theme', dark ? 'dark' : 'light');
    var meta = document.querySelector('meta[name=theme-color]');
    if (meta) meta.setAttribute('content', dark ? '#121513' : '#f5f3ee');
  }

  /* ---------------- 视图切换 ---------------- */

  function switchView(name) {
    if (UI.sheetOpen()) UI.closeSheet();
    current = name;
    ['overview', 'add', 'ledger'].forEach(function (v) {
      var node = $('#view-' + v);
      if (!node) return;
      node.hidden = v !== name;
    });
    $$('.tab').forEach(function (t) {
      t.setAttribute('aria-selected', String(t.getAttribute('data-view') === name));
    });
    if (name === 'overview') UI.renderOverview();
    if (name === 'add') renderAdd();
    if (name === 'ledger') UI.renderLedger(false);
    UI.scrollTop();
    try { history.replaceState(null, '', '#' + name); } catch (e) {}
  }

  function refreshAll(hard) {
    if (hard) UI.resetLedgerShell();
    updateBrand();
    if (current === 'overview') UI.renderOverview();
    if (current === 'add') renderAdd();
    if (current === 'ledger') UI.renderLedger(hard);
    if (current !== 'ledger') UI.renderLedgerList();
  }

  function updateBrand() {
    var o = Store.overall();
    var node = $('#brand-sub');
    if (node) node.textContent = '共 ' + o.count + ' 笔 · ' + money(o.totalFen) + ' · 只存在这台设备上';
  }

  /* ---------------- 记一笔 ---------------- */

  function renderAdd() {
    var st = Store.getState();
    if (!draft.date) draft.date = Store.businessDate();
    if (!draft.category || st.categories.indexOf(draft.category) < 0) {
      draft.category = st.categories[0] || '';
    }
    if (!draft.member || st.members.indexOf(draft.member) < 0) draft.member = st.members[0] || '';

    renderDateChips();
    var di = $('#input-date');
    if (di) { di.max = Store.businessDate(); di.value = draft.date; }

    $('#category-chips').innerHTML = st.categories.map(function (c) {
      return UI.chipBtn('cat', c, Store.categoryColor(c), c === draft.category, false);
    }).join('') + '<button class="chip chip-add" type="button" data-new="category">＋ 新类别</button>';

    $('#member-chips').innerHTML = st.members.map(function (m) {
      return UI.chipBtn('mem', m, Store.memberColor(m), m === draft.member, true);
    }).join('') + '<button class="chip chip-add" type="button" data-new="member">＋ 新家人</button>';

    $$('#category-chips [data-chip]').forEach(function (b) {
      b.addEventListener('click', function () {
        draft.category = b.getAttribute('data-chip');
        $$('#category-chips [data-chip]').forEach(function (x) { x.setAttribute('aria-pressed', String(x === b)); });
      });
    });
    $$('#member-chips [data-chip]').forEach(function (b) {
      b.addEventListener('click', function () {
        draft.member = b.getAttribute('data-chip');
        $$('#member-chips [data-chip]').forEach(function (x) { x.setAttribute('aria-pressed', String(x === b)); });
      });
    });
    $$('[data-new]', $('#view-add')).forEach(function (b) {
      b.addEventListener('click', function () { UI.openManage(b.getAttribute('data-new')); });
    });

    updateAmount();
    renderToday();
  }

  function renderDateChips() {
    var box = $('#date-chips');
    if (!box) return;
    var items = [];
    for (var i = 0; i < 5; i++) {
      var d = Store.shiftDay(Store.businessDate(), -i);
      items.push({ date: d, label: i === 0 ? '今天' : i === 1 ? '昨天' : i === 2 ? '前天' : Store.weekdayOf(d) });
    }
    box.innerHTML = items.map(function (it) {
      return '<button class="chip" type="button" data-date="' + it.date + '" aria-pressed="' + (it.date === draft.date ? 'true' : 'false') + '" title="' + it.date + '">'
        + esc(it.label) + '<span class="hint" style="font-size:11px;color:var(--ink-3)">' + (+it.date.slice(5, 7)) + '/' + (+it.date.slice(8, 10)) + '</span></button>';
    }).join('');
    $$('[data-date]', box).forEach(function (b) {
      b.addEventListener('click', function () {
        draft.date = b.getAttribute('data-date');
        $$('#date-chips [data-date]').forEach(function (x) { x.setAttribute('aria-pressed', String(x === b)); });
        var di = $('#input-date');
        if (di) di.value = draft.date;
        UI.showErr('#error-form', '');
        renderToday();
      });
    });
  }

  function esc(s) { return UI.esc(s); }

  function updateAmount() {
    var node = $('#amount-display');
    if (!node) return;
    node.textContent = prettyAmount(amountText);
    node.style.fontSize = amountText.replace(/\D/g, '').length > 8 ? 'clamp(28px,8vw,40px)' : '';
  }

  function prettyAmount(text) {
    if (!text) return '0.00';
    var parts = text.split('.');
    var int = parts[0].replace(/^0+(?=\d)/, '').replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    if (text.indexOf('.') >= 0) return int + '.' + (parts[1] || '');
    return int + '.00';
  }

  function pressKey(k) {
    UI.showErr('#error-amount', '');
    if (k === 'del') { amountText = amountText.slice(0, -1); updateAmount(); return; }
    if (k === '.') {
      if (amountText.indexOf('.') >= 0) return;
      amountText = amountText === '' ? '0.' : amountText + '.';
      updateAmount(); return;
    }
    var d = String(k);
    if (amountText === '0') amountText = d;
    else if (amountText.indexOf('.') >= 0 && amountText.split('.')[1].length >= 2) return;
    else if (amountText.replace(/\D/g, '').length >= 8) return;
    else amountText += d;
    updateAmount();
  }

  function renderToday() {
    var box = $('#today-list'), sum = $('#today-sum');
    if (!box) return;
    var day = draft.date;
    var list = Store.getState().expenses.filter(function (e) { return e.date === day; });
    var total = list.reduce(function (s, e) { return s + e.amountFen; }, 0);
    var label = Store.dayLabel(day, Store.businessDate());
    sum.textContent = label.split(' · ')[0] + ' · ' + money(total) + ' · ' + list.length + ' 笔';
    if (!list.length) {
      box.innerHTML = '<li class="mini-empty">' + esc(label) + '还没有记账，记下第一笔吧。</li>';
      return;
    }
    box.innerHTML = list.slice(0, 6).map(function (e) {
      return '<li class="mini-item">' + UI.catDot(e.category)
        + '<span class="m-note">' + esc(e.note || e.category) + '</span>'
        + '<span class="m-amt">' + money(e.amountFen) + '</span></li>';
    }).join('') + (list.length > 6 ? '<li class="mini-empty">等 ' + list.length + ' 笔，在“账单”里看全部</li>' : '');
  }

  function saveExpense() {
    draft.note = $('#input-note') ? $('#input-note').value : '';
    var res = Store.addExpense({
      amountText: amountText,
      date: draft.date,
      category: draft.category,
      member: draft.member,
      note: draft.note
    });

    if (!res.ok) {
      var msg = res.storageError || res.errors.amount || res.errors.date || res.errors.category || res.errors.member || res.errors.note || '再检查一下输入内容';
      if (res.errors.amount) UI.showErr('#error-amount', res.errors.amount);
      else UI.showErr('#error-amount', '');
      var line = $('#error-form');
      if (line) {
        line.textContent = msg;
        line.hidden = false;
        line.classList.add('shake');
        setTimeout(function () { line.classList.remove('shake'); }, 320);
      }
      var card = $('.amount-card');
      if (card && res.errors.amount) {
        card.classList.add('shake');
        setTimeout(function () { card.classList.remove('shake'); }, 320);
      }
      return;
    }

    var saved = res.expense;
    amountText = '';
    if ($('#input-note')) $('#input-note').value = '';
    UI.showErr('#error-amount', '');
    UI.showErr('#error-form', '');
    updateAmount();
    renderToday();
    updateBrand();
    UI.resetLedgerShell();
    UI.renderOverview(Store.monthOf(saved.date));

    UI.toast('已记录 ' + money(saved.amountFen) + ' · ' + saved.category, {
      type: 'ok',
      actionText: '撤销',
      onAction: function () {
        var del = Store.deleteExpense(saved.id);
        if (!del.ok) { UI.toast('撤销失败', { type: 'err' }); return; }
        refreshAll(true);
        UI.toast('已撤销这笔记录');
      }
    });
  }

  /* ---------------- 启动 ---------------- */

  function boot() {
    var r = Store.init();
    applyTheme();
    updateBrand();

    $$('.tab').forEach(function (t) {
      t.addEventListener('click', function () { switchView(t.getAttribute('data-view')); });
    });

    $('#btn-settings').addEventListener('click', function () { UI.openSettings(); });

    $$('#keypad .key').forEach(function (k) {
      k.addEventListener('click', function () { pressKey(k.getAttribute('data-key')); });
    });
    $('#btn-save').addEventListener('click', saveExpense);

    $('#input-date').addEventListener('change', function (e) {
      var v = e.target.value;
      if (!Store.splitDate(v)) { UI.showErr('#error-form', '请选择正确的日期'); return; }
      if (v > Store.businessDate()) {
        UI.showErr('#error-form', '记账日期不能晚于今天（' + Store.businessDate() + '）');
        return;
      }
      if (v < '2015-01-01') { UI.showErr('#error-form', '日期太早了，请填写 2015 年之后的日期'); return; }
      draft.date = v;
      UI.showErr('#error-form', '');
      renderDateChips();
      renderToday();
    });

    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && UI.sheetOpen()) { UI.closeSheet(); return; }
      var tag = (e.target && e.target.tagName || '').toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
      if (current !== 'add') return;
      if (/^[0-9]$/.test(e.key)) { pressKey(e.key); e.preventDefault(); }
      else if (e.key === '.') { pressKey('.'); e.preventDefault(); }
      else if (e.key === 'Backspace') { pressKey('del'); e.preventDefault(); }
      else if (e.key === 'Enter') { saveExpense(); e.preventDefault(); }
    });

    if (global.matchMedia) {
      var mq = global.matchMedia('(prefers-color-scheme: dark)');
      if (mq.addEventListener) mq.addEventListener('change', applyTheme);
      else if (mq.addListener) mq.addListener(applyTheme);
    }

    var hash = (location.hash || '').replace('#', '');
    var startView = ['overview', 'add', 'ledger'].indexOf(hash) >= 0 ? hash : 'overview';
    UI.renderOverview(Store.monthKeys()[0]);
    switchView(startView);

    if (r.firstRun) UI.toast('已载入示例账本：' + Store.overall().count + ' 笔账单');
    if (!Store.getState().settings.guideSeen) UI.openGuide();
  }

  global.App = {
    switchView: function (v) { switchView(v); },
    currentView: function () { return current; },
    openLedger: function (f) {
      UI.resetLedgerShell();
      var clean = { q: '', month: '', member: '', category: '', minText: '', maxText: '', sort: 'date-desc' };
      UI.setFilters(Object.assign(clean, f || {}), true);
      switchView('ledger');
    },
    openDaySheet: function (d) { UI.openDaySheet(d); },
    openEditor: function (id) { UI.openEditor(id); },
    prepareAdd: function (dateStr) {
      draft.date = dateStr || Store.businessDate();
      amountText = '';
      switchView('add');
    },
    refreshAll: function (hard) { refreshAll(hard); },
    applyTheme: applyTheme,
    saveExpense: saveExpense
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})(window);
