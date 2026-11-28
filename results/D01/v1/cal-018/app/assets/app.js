(function () {
  'use strict';
  var C = window.FamilyLedgerCore;

  var CAT_COLORS = { 餐饮: '#e07a5f', 日用: '#5b8a72', 交通: '#e3a45c', 教育: '#6a8caf', 健康: '#b56576', 居住: '#7d6b9e' };
  var MEM_COLORS = { 林岚: '#c96f4a', 陈宇: '#5b8a72', 小禾: '#6a8caf' };
  var WEEKDAYS = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];

  var ui = {
    tab: 'ledger',
    month: C.BUSINESS_DATE.slice(0, 7),
    filters: { month: '', member: '', category: '', keyword: '' }
  };
  var core = null;
  var editingId = null;
  var pick = { member: '', category: '' };
  var toastTimer = null;

  function $(id) { return document.getElementById(id); }
  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (ch) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch];
    });
  }
  function fmtMonthCN(m) { return m.slice(0, 4) + '年' + (+m.slice(5, 7)) + '月'; }
  function fmtDateCN(d) {
    var parts = d.split('-');
    var dt = new Date(+parts[0], +parts[1] - 1, +parts[2]);
    return (+parts[1]) + '月' + (+parts[2]) + '日 · ' + WEEKDAYS[dt.getDay()];
  }
  function shiftMonth(m, delta) {
    var y = +m.slice(0, 4), mo = +m.slice(5, 7) + delta;
    while (mo < 1) { mo += 12; y -= 1; }
    while (mo > 12) { mo -= 12; y += 1; }
    return y + '-' + (mo < 10 ? '0' + mo : mo);
  }
  function monthElapsed(m) {
    if (m === C.BUSINESS_DATE.slice(0, 7)) return +C.BUSINESS_DATE.slice(8, 10);
    var y = +m.slice(0, 4), mo = +m.slice(5, 7);
    return new Date(y, mo, 0).getDate();
  }

  function toast(msg) {
    var t = $('toast');
    t.textContent = msg;
    t.classList.remove('hidden');
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.classList.add('hidden'); }, 1800);
  }

  /* ---------- 账本视图 ---------- */
  function donutSVG(segments, centerTop, centerBottom) {
    var r = 52, sw = 17, circ = 2 * Math.PI * r;
    var offset = 0, paths = '';
    for (var i = 0; i < segments.length; i++) {
      var seg = segments[i];
      var len = Math.max(seg.fen / (segments.total || 1), 0) * circ;
      paths += '<circle cx="70" cy="70" r="' + r + '" fill="none" stroke="' + seg.color +
        '" stroke-width="' + sw + '" stroke-dasharray="' + (len - 2) + ' ' + (circ - len + 2) +
        '" stroke-dashoffset="' + (-offset) + '" transform="rotate(-90 70 70)"></circle>';
      offset += len;
    }
    return '<svg viewBox="0 0 140 140" width="132" height="132" role="img" aria-label="类别占比图">' +
      paths +
      '<text x="70" y="64" text-anchor="middle" font-size="11.5" fill="#8b8378">' + esc(centerTop) + '</text>' +
      '<text x="70" y="84" text-anchor="middle" font-size="15" font-weight="700" fill="#2e2a25">' + esc(centerBottom) + '</text>' +
      '</svg>';
  }

  function expRowHTML(e) {
    return '<button class="exp-row" type="button" data-id="' + esc(e.id) + '">' +
      '<span class="dot" style="background:' + (CAT_COLORS[e.category] || '#999') + '"></span>' +
      '<span class="exp-main"><span class="exp-cat">' + esc(e.category) + '</span>' +
      '<span class="exp-note">' + (e.note ? esc(e.note) : fmtDateCN(e.date)) + '</span></span>' +
      '<span class="member-tag" style="background:' + (MEM_COLORS[e.member] || '#999') + '">' + esc(e.member) + '</span>' +
      '<span class="exp-amount">' + C.formatFen(e.amountFen) + '</span>' +
      '</button>';
  }

  function renderLedger() {
    var s = core.monthSummary(ui.month);
    var html =
      '<div class="month-nav">' +
      '<button id="month-prev" type="button" aria-label="上一月">‹</button>' +
      '<div class="month-label">' + fmtMonthCN(ui.month) + '</div>' +
      '<button id="month-next" type="button" aria-label="下一月"' + (ui.month >= C.BUSINESS_DATE.slice(0, 7) ? ' disabled' : '') + '>›</button>' +
      '</div>';

    if (!s.count) {
      html += '<div class="card"><div class="empty-state">' +
        '<svg viewBox="0 0 24 24" width="46" height="46" aria-hidden="true"><path d="M4 7h16v13H4z" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M8 7a4 4 0 0 1 8 0" fill="none" stroke="currentColor" stroke-width="1.6"/></svg>' +
        '<p>' + fmtMonthCN(ui.month) + '还没有账单</p>' +
        '<button class="btn-primary" id="empty-add" type="button" style="max-width:200px;margin:0 auto">记第一笔</button>' +
        '</div></div>';
      $('view-ledger').innerHTML = html;
      bindLedgerNav();
      $('empty-add').addEventListener('click', function () { openSheet(null); });
      return;
    }

    var avg = Math.round(s.totalFen / monthElapsed(ui.month));
    html += '<div class="card summary-card">' +
      '<div class="s-label">本月支出</div>' +
      '<div class="s-total">' + C.formatFen(s.totalFen) + '</div>' +
      '<div class="s-meta"><span>' + s.count + ' 笔</span><span>日均 ' + C.formatFen(avg) + '</span></div>' +
      '</div>';

    var segs = s.byCategory.map(function (x) { return { fen: x.fen, color: CAT_COLORS[x.name] || '#999' }; });
    segs.total = s.totalFen;
    html += '<div class="card"><div class="sec-title">花在哪里</div>' +
      '<div class="donut-wrap">' + donutSVG(segs, '共 ' + s.byCategory.length + ' 类', s.byCategory[0].name) +
      '<div style="flex:1">';
    s.byCategory.forEach(function (x) {
      html += '<div class="cat-row" style="padding:6px 0">' +
        '<span class="dot" style="background:' + (CAT_COLORS[x.name] || '#999') + '"></span>' +
        '<span class="cat-name">' + esc(x.name) + '</span>' +
        '<span class="cat-pct">' + x.percent + '%</span></div>';
    });
    html += '</div></div></div>';

    html += '<div class="card"><div class="sec-title">各类别明细</div>';
    s.byCategory.forEach(function (x) {
      var w = s.totalFen ? Math.max(Math.round(x.fen * 100 / s.totalFen), 2) : 0;
      html += '<div class="cat-row">' +
        '<span class="cat-name">' + esc(x.name) + '</span>' +
        '<span class="cat-bar-wrap"><span class="cat-bar" style="width:' + w + '%;background:' + (CAT_COLORS[x.name] || '#999') + '"></span></span>' +
        '<span class="cat-amount">' + C.formatFen(x.fen) + '</span>' +
        '<span class="cat-pct">' + x.percent + '%</span></div>';
    });
    html += '</div>';

    html += '<div class="card"><div class="sec-title">家庭成员</div>';
    s.byMember.forEach(function (x) {
      var w = s.totalFen ? Math.max(Math.round(x.fen * 100 / s.totalFen), 2) : 0;
      html += '<div class="mem-row">' +
        '<span class="mem-name">' + esc(x.name) + '</span>' +
        '<span class="mem-bar-wrap"><span class="mem-bar" style="width:' + w + '%;background:' + (MEM_COLORS[x.name] || '#999') + '"></span></span>' +
        '<span class="mem-amount">' + C.formatFen(x.fen) + '</span>' +
        '<span class="mem-pct">' + x.percent + '%</span></div>';
    });
    html += '</div>';

    var monthItems = core.filter({ month: ui.month }).items.slice(0, 6);
    html += '<div class="card"><div class="card-head"><span class="sec-title" style="margin:0">最近账单</span>' +
      '<button class="link-btn" id="goto-bills" type="button">查看全部 ›</button></div>';
    monthItems.forEach(function (e) { html += expRowHTML(e); });
    html += '</div>';

    $('view-ledger').innerHTML = html;
    bindLedgerNav();
    $('goto-bills').addEventListener('click', function () {
      ui.filters = { month: ui.month, member: '', category: '', keyword: '' };
      switchTab('bills');
    });
    bindExpRows($('view-ledger'));
  }

  function bindLedgerNav() {
    $('month-prev').addEventListener('click', function () { ui.month = shiftMonth(ui.month, -1); renderLedger(); });
    var next = $('month-next');
    if (next) next.addEventListener('click', function () { ui.month = shiftMonth(ui.month, 1); renderLedger(); });
  }

  function bindExpRows(root) {
    var rows = root.querySelectorAll('.exp-row');
    for (var i = 0; i < rows.length; i++) {
      rows[i].addEventListener('click', function () { openSheet(this.getAttribute('data-id')); });
    }
  }

  /* ---------- 账单视图 ---------- */
  function renderBillsShell() {
    var monthOpts = ['<option value="">全部月份</option>'].concat(core.monthsWithExpenses().map(function (m) {
      return '<option value="' + m + '">' + fmtMonthCN(m) + '</option>';
    })).join('');
    var memberOpts = ['<option value="">全部成员</option>'].concat(C.MEMBERS.map(function (m) {
      return '<option value="' + esc(m) + '">' + esc(m) + '</option>';
    })).join('');
    var catOpts = ['<option value="">全部类别</option>'].concat(C.CATEGORIES.map(function (m) {
      return '<option value="' + esc(m) + '">' + esc(m) + '</option>';
    })).join('');
    $('view-bills').innerHTML =
      '<div class="filters">' +
      '<select id="flt-month" aria-label="按月份筛选">' + monthOpts + '</select>' +
      '<select id="flt-member" aria-label="按成员筛选">' + memberOpts + '</select>' +
      '<select id="flt-category" aria-label="按类别筛选">' + catOpts + '</select>' +
      '</div>' +
      '<div class="search-input">' +
      '<svg viewBox="0 0 24 24" width="17" height="17" aria-hidden="true"><circle cx="11" cy="11" r="6.5" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M16 16l4.5 4.5" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>' +
      '<input id="flt-keyword" type="search" placeholder="搜索备注、成员或类别" autocomplete="off">' +
      '</div>' +
      '<div id="bills-result"></div>';
    $('flt-month').value = ui.filters.month;
    $('flt-member').value = ui.filters.member;
    $('flt-category').value = ui.filters.category;
    $('flt-keyword').value = ui.filters.keyword;
    $('flt-month').addEventListener('change', function () { ui.filters.month = this.value; updateBills(); });
    $('flt-member').addEventListener('change', function () { ui.filters.member = this.value; updateBills(); });
    $('flt-category').addEventListener('change', function () { ui.filters.category = this.value; updateBills(); });
    $('flt-keyword').addEventListener('input', function () { ui.filters.keyword = this.value; updateBills(); });
    updateBills();
  }

  function filtersActive() {
    var f = ui.filters;
    return !!(f.month || f.member || f.category || f.keyword);
  }

  function updateBills() {
    var res = core.filter(ui.filters);
    var html = '<div class="result-meta"><span>共 ' + res.count + ' 笔 · 合计 ' + C.formatFen(res.totalFen) + '</span>' +
      (filtersActive() ? '<button class="reset-filter" id="reset-filter" type="button">重置筛选</button>' : '') + '</div>';
    if (!res.count) {
      html += '<div class="card"><div class="empty-state"><p>没有符合条件的账单</p></div></div>';
    } else {
      var lastDate = '';
      var open = false;
      res.items.forEach(function (e) {
        if (e.date !== lastDate) {
          if (open) html += '</div>';
          html += '<div class="date-head">' + fmtDateCN(e.date) + '</div><div class="card" style="padding:6px 16px">';
          lastDate = e.date;
          open = true;
        }
        html += expRowHTML(e);
      });
      if (open) html += '</div>';
    }
    $('bills-result').innerHTML = html;
    var rf = $('reset-filter');
    if (rf) rf.addEventListener('click', function () {
      ui.filters = { month: '', member: '', category: '', keyword: '' };
      $('flt-month').value = ''; $('flt-member').value = ''; $('flt-category').value = ''; $('flt-keyword').value = '';
      updateBills();
    });
    bindExpRows($('bills-result'));
  }

  /* ---------- 记账弹层 ---------- */
  function renderChips() {
    $('f-members').innerHTML = C.MEMBERS.map(function (m) {
      return '<button type="button" class="chip' + (pick.member === m ? ' selected' : '') + '" data-v="' + esc(m) + '" role="radio" aria-checked="' + (pick.member === m) + '">' +
        '<span class="dot" style="background:' + (MEM_COLORS[m] || '#999') + '"></span>' + esc(m) + '</button>';
    }).join('');
    $('f-categories').innerHTML = C.CATEGORIES.map(function (m) {
      return '<button type="button" class="chip' + (pick.category === m ? ' selected' : '') + '" data-v="' + esc(m) + '" role="radio" aria-checked="' + (pick.category === m) + '">' +
        '<span class="dot" style="background:' + (CAT_COLORS[m] || '#999') + '"></span>' + esc(m) + '</button>';
    }).join('');
    bindChips('f-members', 'member');
    bindChips('f-categories', 'category');
  }
  function bindChips(containerId, key) {
    var el = $(containerId);
    var btns = el.querySelectorAll('.chip');
    for (var i = 0; i < btns.length; i++) {
      btns[i].addEventListener('click', function () { pick[key] = this.getAttribute('data-v'); renderChips(); hideErrors(); });
    }
  }

  function hideErrors() { $('form-errors').classList.add('hidden'); }
  function showErrors(errs) {
    var box = $('form-errors');
    box.innerHTML = errs.map(function (e) { return '<p>' + esc(e) + '</p>'; }).join('');
    box.classList.remove('hidden');
  }

  function openSheet(id) {
    editingId = id || null;
    var e = editingId ? core.find(editingId) : null;
    $('sheet-title').textContent = e ? '编辑账单' : '记一笔';
    $('f-amount').value = e ? String(e.amountFen / 100) : '';
    $('f-date').value = e ? e.date : C.BUSINESS_DATE;
    $('f-note').value = e ? e.note : '';
    pick.member = e ? e.member : C.MEMBERS[0];
    pick.category = e ? e.category : '';
    renderChips();
    $('f-delete').classList.toggle('hidden', !e);
    hideErrors();
    $('sheet-overlay').classList.remove('hidden');
    $('expense-sheet').classList.remove('hidden');
    if (!e) setTimeout(function () { $('f-amount').focus(); }, 60);
  }
  function closeSheet() {
    $('sheet-overlay').classList.add('hidden');
    $('expense-sheet').classList.add('hidden');
    editingId = null;
  }

  function formInput() {
    return {
      date: $('f-date').value,
      member: pick.member,
      category: pick.category,
      amount: $('f-amount').value,
      note: $('f-note').value
    };
  }

  function submitForm(ev) {
    ev.preventDefault();
    var input = formInput();
    var wasEdit = !!editingId;
    var r = wasEdit ? core.update(editingId, input) : core.add(input);
    if (!r.ok) { showErrors(r.errors); return; }
    var saved = r.expense;
    closeSheet();
    toast((wasEdit ? '已更新 ' : '已记录 ') + C.formatFen(saved.amountFen));
    ui.month = saved.date.slice(0, 7);
    renderAll();
  }

  /* ---------- 删除确认 ---------- */
  var pendingDeleteId = null;
  function askDelete() {
    if (!editingId) return;
    pendingDeleteId = editingId;
    $('confirm-overlay').classList.remove('hidden');
  }
  function resolveDelete(yes) {
    $('confirm-overlay').classList.add('hidden');
    if (yes && pendingDeleteId) {
      var r = core.remove(pendingDeleteId);
      closeSheet();
      if (r.ok) { toast('已删除'); renderAll(); }
      else { showErrors(r.errors); }
    }
    pendingDeleteId = null;
  }

  /* ---------- 标签切换 ---------- */
  function switchTab(tab) {
    ui.tab = tab;
    $('tab-ledger').classList.toggle('active', tab === 'ledger');
    $('tab-bills').classList.toggle('active', tab === 'bills');
    $('view-ledger').classList.toggle('hidden', tab !== 'ledger');
    $('view-bills').classList.toggle('hidden', tab !== 'bills');
    renderAll();
  }

  function renderAll() {
    if (ui.tab === 'ledger') renderLedger();
    else renderBillsShell();
  }

  /* ---------- 启动 ---------- */
  function boot(seedExpenses) {
    core = C.createCore({ storage: window.localStorage, seedExpenses: seedExpenses });
    var d = C.BUSINESS_DATE.split('-');
    var dt = new Date(+d[0], +d[1] - 1, +d[2]);
    $('today-label').textContent = +d[0] + '年' + (+d[1]) + '月' + (+d[2]) + '日 · ' + WEEKDAYS[dt.getDay()];

    $('tab-ledger').addEventListener('click', function () { switchTab('ledger'); });
    $('tab-bills').addEventListener('click', function () { switchTab('bills'); });
    $('tab-add').addEventListener('click', function () { openSheet(null); });
    $('sheet-close').addEventListener('click', closeSheet);
    $('sheet-overlay').addEventListener('click', closeSheet);
    $('expense-form').addEventListener('submit', submitForm);
    $('f-delete').addEventListener('click', askDelete);
    $('confirm-cancel').addEventListener('click', function () { resolveDelete(false); });
    $('confirm-ok').addEventListener('click', function () { resolveDelete(true); });
    $('f-amount').addEventListener('input', hideErrors);
    $('f-date').addEventListener('input', hideErrors);
    renderAll();
  }

  function tryFetchSeed(done) {
    if (!window.fetch) { done(C.SEED_EXPENSES); return; }
    fetch('fixture.json')
      .then(function (res) { if (!res.ok) throw new Error('http ' + res.status); return res.json(); })
      .then(function (fx) {
        if (!fx || Object.prototype.toString.call(fx.expenses) !== '[object Array]' || fx.expenses.length !== 24) {
          throw new Error('fixture 格式不符');
        }
        for (var i = 0; i < fx.expenses.length; i++) {
          if (!C.normalizeSeedExpense(fx.expenses[i])) throw new Error('fixture 数据校验失败');
        }
        done(fx.expenses);
      })
      .catch(function () { done(C.SEED_EXPENSES); });
  }

  window.FL_TEST = {
    pick: pick, ui: ui,
    openSheet: openSheet, submitForm: submitForm, switchTab: switchTab,
    askDelete: askDelete, resolveDelete: resolveDelete,
    coreRef: function () { return core; }
  };

  tryFetchSeed(boot);
})();
