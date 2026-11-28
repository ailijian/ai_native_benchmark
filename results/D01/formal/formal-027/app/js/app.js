'use strict';
(function () {
  var state = null;
  var lastUsed = { category: '', member: '' };
  var ui = {
    tab: 'add',
    listMonth: '', statsMonth: '',
    filters: { member: '', category: '', keyword: '' },
    editingId: null,
    amountText: '', member: '', category: '', amountErr: '',
    date: '', note: '',
    addingMember: false, addingCategory: false, pendingIcon: '🏷️'
  };
  var CAT_ICON_CHOICES = ['🍜', '🛒', '🚌', '📚', '🏥', '🏠', '🐾', '🎁', '✏️', '💡', '🚗', '👕', '🎮', '🧸', '☕', '🎬', '💰', '🏷️'];
  var TABS = [
    { id: 'add', label: '记账', icon: '✏️' },
    { id: 'list', label: '明细', icon: '📋' },
    { id: 'stats', label: '统计', icon: '📊' }
  ];

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function $(id) { return document.getElementById(id); }
  function money(fen) { return '¥' + Model.fmtYuan(fen); }

  function storage() {
    try {
      var t = '__probe__';
      window.localStorage.setItem(t, '1');
      window.localStorage.removeItem(t);
      return window.localStorage;
    } catch (e) { return memoryStore(); }
  }
  function memoryStore() {
    var m = {};
    return { getItem: function (k) { return m[k] === undefined ? null : m[k]; }, setItem: function (k, v) { m[k] = String(v); } };
  }
  var store = null;
  function persist() { Model.save(store, state); }

  var toastTimer = null;
  function toast(msg) {
    var el = $('toast');
    el.textContent = msg;
    el.classList.add('show');
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.classList.remove('show'); }, 1800);
  }

  /* ---------- 顶部/底部标签 ---------- */
  function renderTabs() {
    var html = TABS.map(function (t) {
      return '<button type="button" class="tab' + (ui.tab === t.id ? ' active' : '') + '" data-tab="' + t.id + '">' +
        '<span class="tab-icon">' + t.icon + '</span><span class="tab-label">' + t.label + '</span></button>';
    }).join('');
    $('tabsTop').innerHTML = html;
    $('tabsBottom').innerHTML = html;
    [$('tabsTop'), $('tabsBottom')].forEach(function (nav) {
      nav.querySelectorAll('.tab').forEach(function (btn) {
        btn.addEventListener('click', function () { switchTab(btn.getAttribute('data-tab')); });
      });
    });
  }
  function switchTab(id) {
    if (id !== 'add' && ui.editingId) exitEditMode(false);
    ui.tab = id;
    render();
    window.scrollTo(0, 0);
  }

  /* ---------- 记账 / 编辑表单 ---------- */
  function resetFormKeepPrefs() {
    ui.editingId = null;
    ui.amountText = '';
    ui.note = '';
    ui.date = state.referenceDate;
    ui.category = categoryExists(lastUsed.category) ? lastUsed.category : (state.categories.length ? state.categories[0].name : '');
    ui.member = memberExists(lastUsed.member) ? lastUsed.member : (state.members.length ? state.members[0].name : '');
    ui.addingMember = false; ui.addingCategory = false; ui.pendingIcon = '🏷️';
  }
  function categoryExists(n) { return state.categories.some(function (c) { return c.name === n; }); }
  function memberExists(n) { return state.members.some(function (m) { return m.name === n; }); }

  function startEdit(id) {
    var e = Model.findExpense(state, id);
    if (!e) return;
    ui.editingId = id;
    ui.amountText = Model.amountToText(e.amountFen);
    ui.category = e.category; ui.member = e.member; ui.date = e.date; ui.note = e.note || '';
    ui.addingMember = false; ui.addingCategory = false;
    ui.tab = 'add';
    render();
    window.scrollTo(0, 0);
  }
  function exitEditMode(silent) {
    var was = ui.editingId;
    ui.editingId = null;
    resetFormKeepPrefs();
    if (!silent) { ui.tab = 'list'; }
    render();
    return was;
  }

  function chipsHtml(list, selected, kind) {
    var metaFn = kind === 'cat' ? Model.categoryMeta : Model.memberMeta;
    var items = list.map(function (item) {
      var name = item.name, meta = metaFn(state, name);
      var inner = kind === 'cat'
        ? '<span class="chip-ic">' + meta.icon + '</span>' + esc(name)
        : '<span class="avatar sm" style="background:' + meta.color + '">' + esc(name.charAt(0)) + '</span>' + esc(name);
      return '<button type="button" class="chip' + (selected === name ? ' selected' : '') + '" data-kind="' + kind + '" data-name="' + esc(name) + '" style="' + (kind === 'cat' && selected === name ? 'background:' + meta.color + ';border-color:' + meta.color : '') + '">' + inner + '</button>';
    });
    items.push('<button type="button" class="chip chip-add" data-kind="' + kind + '" data-action="add">＋</button>');
    return items.join('');
  }

  function addPanelHtml(kind) {
    if (kind === 'member') {
      return '<div class="add-inline"><input type="text" id="newMemberName" maxlength="8" placeholder="新成员名字，如：奶奶">' +
        '<button type="button" class="btn-small" data-action="confirm-add-member">添加</button>' +
        '<button type="button" class="btn-small ghost" data-action="cancel-add">取消</button></div>';
    }
    var icons = CAT_ICON_CHOICES.map(function (ic) {
      return '<button type="button" class="icon-pick' + (ui.pendingIcon === ic ? ' selected' : '') + '" data-icon="' + ic + '">' + ic + '</button>';
    }).join('');
    return '<div class="add-inline column"><div class="icon-picker">' + icons + '</div>' +
      '<div class="row"><input type="text" id="newCatName" maxlength="6" placeholder="新类别名称，如：宠物">' +
      '<button type="button" class="btn-small" data-action="confirm-add-cat">添加</button>' +
      '<button type="button" class="btn-small ghost" data-action="cancel-add">取消</button></div></div>';
  }

  function renderAdd() {
    var editing = !!ui.editingId;
    var editItem = editing ? Model.findExpense(state, ui.editingId) : null;
    var amountShown = ui.amountText || '';
    var html = '';
    if (editing) {
      html += '<div class="edit-banner"><span>✏️ 正在修改账单 ' + esc(editItem ? editItem.id : ui.editingId) + '</span>' +
        '<span class="grow"></span>' +
        '<button type="button" class="btn-link" data-action="cancel-edit">取消</button>' +
        '<button type="button" class="btn-link danger" data-action="ask-delete">删除</button></div>';
    }
    html += '<div class="amount-card' + (ui.amountErr ? ' err' : '') + '">' +
      '<div class="amount-display' + (amountShown ? '' : ' placeholder') + '"><span class="cur">¥</span>' + (amountShown ? esc(amountShown) : '0.00') + '</div>';
    if (ui.amountErr) html += '<div class="field-error">' + esc(ui.amountErr) + '</div>';
    html += '</div>';

    html += '<div class="section-label">类别</div><div class="chip-row">' + chipsHtml(state.categories, ui.category, 'cat') + '</div>';
    if (ui.addingCategory) html += addPanelHtml('cat');
    html += '<div class="section-label">成员</div><div class="chip-row">' + chipsHtml(state.members, ui.member, 'member') + '</div>';
    if (ui.addingMember) html += addPanelHtml('member');

    html += '<div class="form-rows">' +
      '<label class="row-line"><span>日期</span><input type="date" id="dateInput" min="2000-01-01" max="2099-12-31" value="' + esc(ui.date) + '"></label>' +
      '<label class="row-line"><span>备注</span><input type="text" id="noteInput" maxlength="30" placeholder="选填，如：买菜" value="' + esc(ui.note) + '"></label>' +
      '</div>';

    var keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '.', '0', 'del'];
    html += '<div class="keypad">' + keys.map(function (k) {
      var label = k === 'del' ? '⌫' : k;
      return '<button type="button" class="key' + (k === '.' ? ' key-dot' : k === 'del' ? ' key-del' : '') + '" data-key="' + k + '">' + label + '</button>';
    }).join('') + '</div>';

    html += '<button type="button" class="btn-primary" data-action="save">' + (editing ? '保存修改' : '保存这笔支出') + '</button>';
    html += '<p class="form-hint">金额用上方键盘输入，最多两位小数；类别和成员点一下就好。</p>';
    $('viewAdd').innerHTML = html;
    bindAdd();
  }

  function pressKey(k) {
    ui.amountErr = '';
    if (k === 'del') { ui.amountText = ui.amountText.slice(0, -1); return; }
    var t = ui.amountText;
    if (k === '.') {
      if (t.indexOf('.') >= 0) return;
      ui.amountText = t === '' ? '0.' : t + '.';
      return;
    }
    if (t === '0') t = ''; // 避免 000
    var dot = t.indexOf('.');
    if (dot >= 0 && t.length - dot - 1 >= 2) return; // 最多两位小数
    if (dot < 0 && t.length >= 9) return; // 整数位上限
    ui.amountText = t + k;
  }

  function onChipClick(kind, name, action) {
    if (action === 'add') {
      if (kind === 'member') { ui.addingMember = !ui.addingMember; ui.addingCategory = false; }
      else { ui.addingCategory = !ui.addingCategory; ui.addingMember = false; }
      render();
      var inp = kind === 'member' ? $('newMemberName') : $('newCatName');
      if (inp) inp.focus();
      return;
    }
    if (kind === 'member') ui.member = name; else ui.category = name;
    render();
  }

  function confirmAddMember() {
    var r = Model.addMember(state, $('newMemberName').value);
    if (!r.ok) { showFieldMsg(r.reason); return; }
    ui.member = r.member.name; lastUsed.member = r.member.name;
    ui.addingMember = false; persist(); render(); toast('已添加成员「' + r.member.name + '」');
  }
  function confirmAddCategory() {
    var r = Model.addCategory(state, $('newCatName').value, ui.pendingIcon);
    if (!r.ok) { showFieldMsg(r.reason); return; }
    ui.category = r.category.name; lastUsed.category = r.category.name;
    ui.addingCategory = false; ui.pendingIcon = '🏷️'; persist(); render(); toast('已添加类别「' + r.category.name + '」');
  }
  var msgTimer = null;
  function showFieldMsg(msg) {
    ui.amountErr = msg;
    render();
    if (msgTimer) clearTimeout(msgTimer);
  }

  function saveForm() {
    var dateEl = $('dateInput'), noteEl = $('noteInput');
    ui.date = dateEl ? dateEl.value : ui.date;
    ui.note = noteEl ? noteEl.value : ui.note;
    var input = { amountText: ui.amountText, member: ui.member, category: ui.category, date: ui.date, note: ui.note };
    var v = Model.validateExpenseInput(state, input);
    if (!v.ok) {
      ui.amountErr = v.errors.amount || '';
      render();
      var msg = v.errors.amount || v.errors.member || v.errors.category || v.errors.date;
      toast('⚠️ ' + msg);
      return;
    }
    if (ui.editingId) {
      Model.updateExpense(state, ui.editingId, { date: input.date, member: input.member, category: input.category, amountFen: v.fen, note: input.note });
      persist();
      var id = ui.editingId;
      exitEditMode(true);
      ui.tab = 'list';
      ui.listMonth = Model.monthKey(input.date);
      render();
      toast('已保存修改 ' + id);
    } else {
      var item = Model.addExpense(state, { date: input.date, member: input.member, category: input.category, fen: v.fen, note: input.note });
      lastUsed.member = input.member; lastUsed.category = input.category;
      persist();
      ui.amountText = ''; ui.note = ''; ui.amountErr = '';
      render();
      toast('已记录 ' + item.id + ' · ' + money(item.amountFen));
      var noteEl2 = $('noteInput'); if (noteEl2) noteEl2.value = '';
      window.scrollTo(0, 0);
    }
  }

  function bindAdd() {
    var view = $('viewAdd');
    view.querySelectorAll('[data-key]').forEach(function (b) {
      b.addEventListener('click', function () { pressKey(b.getAttribute('data-key')); render(); });
    });
    view.querySelectorAll('.chip').forEach(function (b) {
      b.addEventListener('click', function () { onChipClick(b.getAttribute('data-kind'), b.getAttribute('data-name'), b.getAttribute('data-action')); });
    });
    view.querySelectorAll('.icon-pick').forEach(function (b) {
      b.addEventListener('click', function () { ui.pendingIcon = b.getAttribute('data-icon'); render(); });
    });
    view.querySelectorAll('[data-action]').forEach(function (b) {
      b.addEventListener('click', function () {
        var a = b.getAttribute('data-action');
        if (a === 'save') saveForm();
        else if (a === 'cancel-edit') { exitEditMode(true); ui.tab = 'list'; render(); toast('已取消修改'); }
        else if (a === 'ask-delete') askDelete();
        else if (a === 'confirm-add-member') confirmAddMember();
        else if (a === 'confirm-add-cat') confirmAddCategory();
        else if (a === 'cancel-add') { ui.addingMember = false; ui.addingCategory = false; render(); }
      });
    });
    var d = $('dateInput'); if (d) { d.addEventListener('change', function () { ui.date = d.value; }); d.addEventListener('input', function () { ui.date = d.value; }); }
    var n = $('noteInput'); if (n) n.addEventListener('input', function () { ui.note = n.value; });
  }

  function askDelete() {
    if (window.confirm('确定删除这笔 ¥' + (function () {
      var e = Model.findExpense(state, ui.editingId);
      return e ? Model.fmtYuan(e.amountFen) : '';
    })() + ' 的账单吗？')) {
      Model.deleteExpense(state, ui.editingId);
      persist();
      exitEditMode(true);
      ui.tab = 'list';
      render();
      toast('账单已删除');
    }
  }

  /* ---------- 明细列表 ---------- */
  function monthNavHtml(month, idPrefix) {
    var isRef = month === Model.refMonth(state);
    return '<div class="month-nav">' +
      '<button type="button" class="month-arrow" data-mnav="' + idPrefix + '-prev">‹</button>' +
      '<div class="month-title">' + Model.fmtMonthCN(month) + (isRef ? '' : ' <button type="button" class="btn-today" data-mnav="' + idPrefix + '-today">回本月</button>') + '</div>' +
      '<button type="button" class="month-arrow" data-mnav="' + idPrefix + '-next">›</button>' +
      '</div>';
  }

  function renderList() {
    var m = ui.listMonth;
    var all = Model.expensesInMonth(state, m);
    var f = ui.filters;
    var kw = f.keyword.trim().toLowerCase();
    var list = all.filter(function (e) {
      if (f.member && e.member !== f.member) return false;
      if (f.category && e.category !== f.category) return false;
      if (kw) {
        var hay = (e.note + ' ' + e.category + ' ' + e.member + ' ' + e.id).toLowerCase();
        if (hay.indexOf(kw) < 0) return false;
      }
      return true;
    });
    var total = list.reduce(function (s, e) { return s + e.amountFen; }, 0);

    var html = monthNavHtml(m, 'l');
    html += '<div class="month-subtotal">' + (kw || f.member || f.category ? '筛选出 ' + list.length + ' 笔 · 共 ' : '共 ' + list.length + ' 笔 · 合计 ') + '<b>' + money(total) + '</b></div>';
    html += '<input type="search" id="searchInput" class="search" placeholder="🔍 搜索备注、类别、成员或单号" value="' + esc(f.keyword) + '">';

    var memberChips = '<button type="button" class="chip tiny' + (!f.member ? ' selected' : '') + '" data-filter="member" data-name="">全部成员</button>' +
      state.members.filter(function (mm) { return all.some(function (e) { return e.member === mm.name; }); }).map(function (mm) {
        return '<button type="button" class="chip tiny' + (f.member === mm.name ? ' selected' : '') + '" data-filter="member" data-name="' + esc(mm.name) + '">' + esc(mm.name) + '</button>';
      }).join('');
    var catChips = '<button type="button" class="chip tiny' + (!f.category ? ' selected' : '') + '" data-filter="category" data-name="">全部类别</button>' +
      state.categories.filter(function (cc) { return all.some(function (e) { return e.category === cc.name; }); }).map(function (cc) {
        var meta = Model.categoryMeta(state, cc.name);
        return '<button type="button" class="chip tiny' + (f.category === cc.name ? ' selected' : '') + '" data-filter="category" data-name="' + esc(cc.name) + '">' + meta.icon + ' ' + esc(cc.name) + '</button>';
      }).join('');
    html += '<div class="chip-row scrollable">' + memberChips + '</div><div class="chip-row scrollable">' + catChips + '</div>';

    if (!list.length) {
      html += '<div class="empty"><div class="empty-big">' + (all.length ? '🔍 没有符合条件的账单' : '🗒️ 这个月还没有记账') + '</div>' +
        (all.length ? '<button type="button" class="btn-small" data-action="clear-filters">清除筛选</button>'
          : '<button type="button" class="btn-small" data-action="goto-prev">看看上个月</button>') + '</div>';
    } else {
      html += '<div class="day-groups">' + Model.groupByDay(list).map(function (g) {
        var d = g.date;
        var label = (+d.slice(5, 7)) + '月' + (+d.slice(8, 10)) + '日 ' + Model.weekdayCN(d);
        return '<div class="day-group"><div class="day-head"><span>' + label + '</span><span class="day-total">' + money(g.dayTotalFen) + '</span></div>' +
          g.items.map(function (e) {
            var meta = Model.categoryMeta(state, e.category);
            var mem = Model.memberMeta(state, e.member);
            return '<button type="button" class="expense" data-id="' + esc(e.id) + '">' +
              '<span class="exp-icon" style="background:' + meta.color + '22">' + meta.icon + '</span>' +
              '<span class="exp-mid"><span class="exp-title">' + esc(e.note || e.category) + '</span>' +
              '<span class="exp-sub"><span class="dot" style="background:' + mem.color + '"></span>' + esc(e.member) + ' · ' + esc(e.category) + ' · ' + e.date.slice(8) + '日</span></span>' +
              '<span class="exp-amount">' + money(e.amountFen) + '</span></button>';
          }).join('') + '</div>';
      }).join('') + '</div>';
      html += '<p class="form-hint center">点击任意账单即可修改或删除</p>';
    }
    $('viewList').innerHTML = html;
    bindList();
  }

  function bindList() {
    var view = $('viewList');
    view.querySelectorAll('[data-mnav]').forEach(function (b) {
      b.addEventListener('click', function () {
        var a = b.getAttribute('data-mnav');
        ui.listMonth = a === 'l-prev' ? Model.shiftMonth(ui.listMonth, -1) : a === 'l-next' ? Model.shiftMonth(ui.listMonth, 1) : Model.refMonth(state);
        ui.filters = { member: '', category: '', keyword: '' };
        render();
      });
    });
    view.querySelectorAll('[data-filter]').forEach(function (b) {
      b.addEventListener('click', function () {
        var k = b.getAttribute('data-filter');
        ui.filters[k] = b.getAttribute('data-name');
        render();
      });
    });
    view.querySelectorAll('.expense').forEach(function (b) {
      b.addEventListener('click', function () { startEdit(b.getAttribute('data-id')); });
    });
    var s = $('searchInput');
    if (s) s.addEventListener('input', function () {
      ui.filters.keyword = s.value;
      var pos = s.selectionStart;
      renderList();
      var s2 = $('searchInput'); s2.focus(); try { s2.setSelectionRange(pos, pos); } catch (e) {}
    });
    view.querySelectorAll('[data-action]').forEach(function (b) {
      b.addEventListener('click', function () {
        var a = b.getAttribute('data-action');
        if (a === 'clear-filters') { ui.filters = { member: '', category: '', keyword: '' }; render(); }
        else if (a === 'goto-prev') { ui.listMonth = Model.shiftMonth(ui.listMonth, -1); render(); }
      });
    });
  }

  /* ---------- 统计 ---------- */
  function donutSvg(segments, totalFen) {
    var size = 168, r = 62, cx = size / 2, cy = size / 2, sw = 26;
    if (!totalFen) {
      return '<svg viewBox="0 0 ' + size + ' ' + size + '" class="donut"><circle cx="' + cx + '" cy="' + cy + '" r="' + r + '" fill="none" stroke="#ECE9E1" stroke-width="' + sw + '"/></svg>';
    }
    var C = 2 * Math.PI * r;
    var acc = 0;
    var paths = segments.map(function (seg) {
      var frac = seg.totalFen / totalFen;
      var dash = frac * C;
      var gap = C - dash;
      var offset = C / 4 - acc * C;
      acc += frac;
      return '<circle cx="' + cx + '" cy="' + cy + '" r="' + r + '" fill="none" stroke="' + seg.color + '" stroke-width="' + sw + '" stroke-dasharray="' + dash.toFixed(3) + ' ' + gap.toFixed(3) + '" stroke-dashoffset="' + offset.toFixed(3) + '"/>';
    }).join('');
    return '<svg viewBox="0 0 ' + size + ' ' + size + '" class="donut" role="img" aria-label="类别占比">' + paths + '</svg>';
  }

  function pctShare(share) {
    var p = Math.round(share * 1000) / 10;
    return (p % 1 === 0 ? p.toFixed(0) : p.toFixed(1)) + '%';
  }

  function renderStats() {
    var m = ui.statsMonth;
    var st = Model.monthStats(state, m);
    var refM = Model.refMonth(state);
    var html = monthNavHtml(m, 's');

    if (!st.count) {
      html += '<div class="empty"><div class="empty-big">📊 ' + Model.fmtMonthCN(m) + '还没有账单</div>' +
        '<button type="button" class="btn-small" data-action="stats-prev">' + (m > refM ? '看看上个月' : '去记一笔') + '</button></div>';
      $('viewStats').innerHTML = html;
      bindStats();
      return;
    }

    var avgDenom;
    if (m === refM) avgDenom = +state.referenceDate.slice(8, 10);
    else avgDenom = Model.daysInMonth(m);
    var avgPerDay = Math.round(st.totalFen / avgDenom);

    html += '<div class="stat-hero card"><div class="stat-hero-label">' + Model.fmtMonthCN(m) + '总支出</div>' +
      '<div class="stat-hero-value">' + money(st.totalFen) + '</div>' +
      '<div class="stat-hero-sub">' + st.count + ' 笔 · 日均 ' + money(avgPerDay) + ' · 最大一笔 ' + money(st.maxItem.amountFen) + '</div></div>';

    var segs = st.byCategory.map(function (c) { var meta = Model.categoryMeta(state, c.name); return { name: c.name, totalFen: c.totalFen, share: c.share, color: meta.color, icon: meta.icon }; });
    html += '<div class="card"><div class="card-title">钱花在哪里 · 类别</div><div class="donut-wrap">' +
      '<div class="donut-box">' + donutSvg(segs, st.totalFen) +
      '<div class="donut-center"><span class="dc-label">共 ' + segs.length + ' 类</span><span class="dc-value">' + money(st.totalFen) + '</span></div></div>' +
      '<div class="legend">' + segs.map(function (s) {
        return '<div class="legend-row"><span class="legend-name"><span class="dot" style="background:' + s.color + '"></span>' + s.icon + ' ' + esc(s.name) + '</span>' +
          '<span class="legend-amount">' + money(s.totalFen) + '</span><span class="legend-pct">' + pctShare(s.share) + '</span></div>' +
          '<div class="bar-track"><div class="bar-fill" style="width:' + (s.share * 100).toFixed(1) + '%;background:' + s.color + '"></div></div>';
      }).join('') + '</div></div></div>';

    html += '<div class="card"><div class="card-title">谁花得多 · 成员</div>' + st.byMember.map(function (p) {
      var meta = Model.memberMeta(state, p.name);
      return '<div class="member-row"><span class="avatar" style="background:' + meta.color + '">' + esc(p.name.charAt(0)) + '</span>' +
        '<div class="member-mid"><div class="member-top"><span>' + esc(p.name) + '</span><span class="legend-pct">' + pctShare(p.share) + '</span></div>' +
        '<div class="bar-track"><div class="bar-fill" style="width:' + (p.share * 100).toFixed(1) + '%;background:' + meta.color + '"></div></div></div>' +
        '<span class="member-amount">' + money(p.totalFen) + '</span></div>';
    }).join('') + '</div>';

    html += '<div class="card"><div class="card-title">本月最大的三笔</div>' + st.topExpenses.map(function (e, i) {
      var meta = Model.categoryMeta(state, e.category);
      return '<div class="top-row"><span class="rank r' + (i + 1) + '">' + (i + 1) + '</span>' +
        '<span class="top-mid"><b>' + esc(e.note || e.category) + '</b><span>' + e.date + ' · ' + meta.icon + ' ' + esc(e.category) + ' · ' + esc(e.member) + '</span></span>' +
        '<span class="top-amount">' + money(e.amountFen) + '</span></div>';
    }).join('') + '</div>';

    var ov = Model.overviewMonths(state, refM, 6).filter(function (o) { return o.totalFen > 0; });
    if (ov.length > 1) {
      var maxT = Math.max.apply(null, ov.map(function (o) { return o.totalFen; }));
      html += '<div class="card"><div class="card-title">近半年趋势</div><div class="trend">' + ov.map(function (o) {
        var h = Math.max(4, Math.round(o.totalFen / maxT * 100));
        return '<div class="trend-col" title="' + Model.fmtMonthCN(o.month) + ' ' + money(o.totalFen) + '">' +
          '<span class="trend-val">' + Model.fmtYuan(o.totalFen).replace(/\.00$/, '') + '</span>' +
          '<div class="trend-bar' + (o.month === m ? ' active' : '') + '" style="height:' + h + '%"></div>' +
          '<span class="trend-label">' + (+o.month.slice(5, 7)) + '月</span></div>';
      }).join('') + '</div></div>';
    }

    $('viewStats').innerHTML = html;
    bindStats();
  }

  function bindStats() {
    var view = $('viewStats');
    view.querySelectorAll('[data-mnav]').forEach(function (b) {
      b.addEventListener('click', function () {
        var a = b.getAttribute('data-mnav');
        ui.statsMonth = a === 's-prev' ? Model.shiftMonth(ui.statsMonth, -1) : a === 's-next' ? Model.shiftMonth(ui.statsMonth, 1) : Model.refMonth(state);
        render();
      });
    });
    view.querySelectorAll('[data-action]').forEach(function (b) {
      b.addEventListener('click', function () {
        if (b.getAttribute('data-action') === 'stats-prev') {
          if (ui.statsMonth > Model.refMonth(state)) ui.statsMonth = Model.shiftMonth(ui.statsMonth, -1);
          else { ui.tab = 'add'; }
          render();
        }
      });
    });
  }

  /* ---------- 总渲染 ---------- */
  function render() {
    renderTabs();
    $('viewAdd').classList.toggle('active', ui.tab === 'add');
    $('viewList').classList.toggle('active', ui.tab === 'list');
    $('viewStats').classList.toggle('active', ui.tab === 'stats');
    if (ui.tab === 'add') renderAdd();
    else if (ui.tab === 'list') renderList();
    else renderStats();
  }

  function boot() {
    store = storage();
    state = Model.load(store, SEED_FIXTURE);
    persist(); // 首次打开即落盘，之后以本地存储为准
    ui.listMonth = ui.statsMonth = Model.refMonth(state);
    resetFormKeepPrefs();
    render();
  }

  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
    else boot();
    window.__ledgerHooks = { render: render, switchTab: switchTab, startEdit: startEdit, exitEditMode: exitEditMode,
      pressKey: pressKey, saveForm: saveForm, askDelete: askDelete, onChipClick: onChipClick,
      confirmAddMember: confirmAddMember, confirmAddCategory: confirmAddCategory,
      el: $, ui: ui, getState: function () { return state; }, toastText: function () { return $('toast').textContent; } };
  }
})();
