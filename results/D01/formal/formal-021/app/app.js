/* 家庭记账本 · 界面层 */
(function () {
  'use strict';
  var C = window.LedgerCore;
  var STORE_KEY = 'weimenjia-ledger-v1';
  function $(id) { return document.getElementById(id); }

  var state = null;
  var ui = {
    view: 'record', editingId: null, category: null, member: null,
    reportMonth: null, filters: { month: '', member: '', category: '', q: '' }, undo: null
  };

  /* ================= 数据装载与保存 ================= */
  function readStore() {
    try {
      var raw = localStorage.getItem(STORE_KEY);
      if (!raw) return null;
      var s = JSON.parse(raw);
      if (!s || !Array.isArray(s.expenses) || !Array.isArray(s.members) || !Array.isArray(s.categories)) return null;
      if (!C.isValidYMD(s.businessDate)) s.businessDate = C.todayISO();
      return s;
    } catch (e) { return null; }
  }
  function persist() {
    try { localStorage.setItem(STORE_KEY, JSON.stringify(state)); }
    catch (e) { setHint('这台设备的浏览器不允许本地保存，关掉页面后记录可能不保留', true); }
  }
  function loadSeed() {
    var inline = function () {
      var el = $('seed-fallback');
      return el ? JSON.parse(el.textContent) : { business_date: C.todayISO(), members: [], categories: [], expenses: [] };
    };
    if (!window.fetch) return Promise.resolve(inline());
    return window.fetch('fixture.json', { cache: 'no-store' })
      .then(function (r) { if (!r.ok) throw new Error('bad'); return r.json(); })
      .then(function (j) { return (j && j.expenses && j.expenses.length) ? j : inline(); })
      .catch(function () { return inline(); });
  }
  function ensureSeq() {
    state.expenses.forEach(function (e, i) {
      if (typeof e.seq !== 'number') e.seq = i + 1;
    });
    if (!state.prefs) state.prefs = {};
  }

  /* ================= 通用小渲染 ================= */
  function iconSvg(name, cls) {
    return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"' +
      (cls ? ' class="' + cls + '"' : '') + '>' + C.categoryIcon(name) + '</svg>';
  }
  function setHint(text, warn) {
    var el = $('save-hint');
    if (!el) return;
    el.textContent = text || '';
    el.style.color = warn ? 'var(--danger)' : 'var(--green)';
  }
  var toastTimer = null;
  function toast(msg, actionLabel, onAction) {
    var box = $('toast'), m = $('toast-msg'), a = $('toast-action');
    if (!box) return;
    m.textContent = msg;
    if (actionLabel) {
      a.hidden = false; a.textContent = actionLabel;
      a.onclick = function () { hideToast(); if (onAction) onAction(); };
    } else { a.hidden = true; a.onclick = null; }
    box.hidden = false;
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(hideToast, 5000);
  }
  function hideToast() { var b = $('toast'); if (b) b.hidden = true; if (toastTimer) { clearTimeout(toastTimer); toastTimer = null; } }

  /* ================= 视图切换 ================= */
  function setView(name) {
    ui.view = name;
    ['record', 'report', 'bills'].forEach(function (v) {
      var sec = $('view-' + v);
      if (sec) sec.classList.toggle('is-active', v === name);
    });
    [].forEach.call(document.querySelectorAll('.nav-btn'), function (b) { b.classList.toggle('is-active', b.getAttribute('data-view') === name); });
    [].forEach.call(document.querySelectorAll('.tab'), function (b) { b.classList.toggle('is-active', b.getAttribute('data-view') === name); });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  /* ================= 记一笔表单 ================= */
  function renderChips() {
    var cat = $('cat-chips'), mem = $('member-chips');
    cat.innerHTML = state.categories.map(function (c) {
      return '<button type="button" class="chip' + (ui.category === c.name ? ' is-on' : '') + '" data-kind="cat" data-val="' + C.esc(c.name) + '"' +
        ' style="--c:' + c.color + ';--c-soft:' + soft(c.color) + '">' + iconSvg(c.name) + C.esc(c.name) + '</button>';
    }).join('');
    mem.innerHTML = state.members.map(function (m) {
      return '<button type="button" class="chip' + (ui.member === m.name ? ' is-on' : '') + '" data-kind="mem" data-val="' + C.esc(m.name) + '"' +
        ' style="--c:' + m.color + ';--c-soft:' + soft(m.color) + '"><span class="dot" style="--c:' + m.color + '">' + C.esc(m.name.charAt(0)) + '</span>' + C.esc(m.name) + '</button>';
    }).join('');
  }
  function soft(hex) {
    var h = hex.replace('#', '');
    var r = parseInt(h.slice(0, 2), 16), g = parseInt(h.slice(2, 4), 16), b = parseInt(h.slice(4, 6), 16);
    return 'rgba(' + r + ',' + g + ',' + b + ',.12)';
  }
  function clearErrors() {
    ['amount', 'category', 'member', 'date'].forEach(function (k) { setErr(k, ''); });
    $('amount-line').classList.remove('bad');
  }
  function setErr(kind, msg) {
    var el = $('err-' + kind);
    if (!el) return;
    el.textContent = msg || '';
    el.classList.toggle('show', !!msg);
  }
  function showErrors(errors) {
    clearErrors();
    var first = null;
    ['amount', 'category', 'member', 'date'].forEach(function (k) {
      if (errors[k]) { setErr(k, errors[k]); if (!first) first = k; }
    });
    if (errors.amount) $('amount-line').classList.add('bad');
    if (first) {
      var target = first === 'amount' ? $('amount-line') : (first === 'category' ? $('cat-chips') : first === 'member' ? $('member-chips') : $('date'));
      if (target && target.classList) { target.classList.add('shake'); setTimeout(function () { target.classList.remove('shake'); }, 350); }
      if (first === 'amount') $('amount').focus();
    }
    setHint('', false);
  }
  function resetForm() {
    ui.editingId = null;
    $('amount').value = '';
    $('note').value = '';
    $('note-count').textContent = '0/' + C.NOTE_MAX;
    $('date').value = state.businessDate;
    ui.category = state.prefs.category || null;
    ui.member = state.prefs.member || (state.members[0] && state.members[0].name) || null;
    $('edit-banner').hidden = true;
    $('save-btn').textContent = '记住这笔';
    clearErrors();
    renderChips();
    markQuickDate();
  }
  function markQuickDate() {
    [].forEach.call(document.querySelectorAll('.chip-mini'), function (b) {
      b.classList.toggle('is-on', $('date').value === C.shiftDay(state.businessDate, +b.getAttribute('data-quick')));
    });
  }
  function fillForm(expense) {
    $('amount').value = C.fenToText(expense.amount_fen);
    $('note').value = expense.note || '';
    $('note-count').textContent = (expense.note || '').length + '/' + C.NOTE_MAX;
    $('date').value = expense.date;
    ui.category = expense.category;
    ui.member = expense.member;
    renderChips();
    markQuickDate();
    clearErrors();
  }

  function submitForm() {
    if (!state) return;
    var input = {
      amount: $('amount').value,
      category: ui.category,
      member: ui.member,
      date: $('date').value,
      note: $('note').value
    };
    var v = C.validateExpense(input, state);
    if (!v.ok) { showErrors(v.errors); return; }
    clearErrors();
    var item = v.expense;
    if (ui.editingId) {
      var old = null;
      state.expenses.forEach(function (e) { if (e.id === ui.editingId) old = e; });
      if (!old) { showErrors({ amount: '这笔账已经不在了，可能刚被删除' }); return; }
      old.date = item.date; old.member = item.member; old.category = item.category;
      old.amount_fen = item.amount_fen; old.note = item.note; old.updatedAt = Date.now();
      state.prefs.category = item.category; state.prefs.member = item.member;
      persist(); C.sortAll(state);
      resetForm(); renderAll();
      setHint('改好了：' + C.fmtCNDateShort(item.date) + ' ' + item.category + ' ' + C.fmtFen(item.amount_fen));
      toast('这笔账已更新');
      return;
    }
    var maxSeq = state.expenses.reduce(function (m, e) { return Math.max(m, e.seq || 0); }, 0);
    var newOne = {
      id: C.nextId(state), date: item.date, member: item.member, category: item.category,
      amount_fen: item.amount_fen, note: item.note, seq: maxSeq + 1, createdAt: Date.now()
    };
    state.expenses.push(newOne);
    state.prefs.category = item.category; state.prefs.member = item.member;
    persist(); C.sortAll(state);
    resetForm(); renderAll();
    setHint('记下了：' + C.fmtCNDateShort(newOne.date) + ' · ' + newOne.member + ' · ' + newOne.category + ' · ' + C.fmtFen(newOne.amount_fen));
    $('amount').focus();
  }

  function renderRecent() {
    var box = $('recent-list');
    var list = state.expenses.slice().sort(function (a, b) { return a.date < b.date ? 1 : a.date > b.date ? -1 : (b.seq || 0) - (a.seq || 0); }).slice(0, 4);
    if (!list.length) { box.innerHTML = '<p class="empty">还没有账单，先记一笔试试。</p>'; return; }
    box.innerHTML = list.map(billRow).join('');
  }

  /* ================= 新增成员 / 类别 ================= */
  function addNamed(kind) {
    var isMember = kind === 'member';
    var input = $(isMember ? 'member-add-input' : 'cat-add-input');
    var errKey = isMember ? 'member' : 'category';
    var list = isMember ? state.members : state.categories;
    var res = C.validateName(input.value, list, kind);
    if (!res.ok) { setErr(errKey, res.error); return; }
    setErr(errKey, '');
    var item = { name: res.name, color: C.PALETTE[list.length % C.PALETTE.length] };
    list.push(item);
    if (isMember) ui.member = item.name; else ui.category = item.name;
    persist();
    input.value = '';
    $(isMember ? 'member-add-row' : 'cat-add-row').hidden = true;
    renderAll();
    toast('已添加' + (isMember ? '成员' : '类别') + '「' + res.name + '」');
  }

  /* ================= 编辑与删除 ================= */
  function startEdit(id) {
    var e = null;
    state.expenses.forEach(function (x) { if (x.id === id) e = x; });
    if (!e) { toast('这笔账已经不在了'); renderAll(); return; }
    ui.editingId = id;
    fillForm(e);
    $('edit-banner').hidden = false;
    $('save-btn').textContent = '保存修改';
    setHint('');
    setView('record');
    renderBills();
  }
  function cancelEdit() {
    if (!ui.editingId) return;
    resetForm(); renderAll(); setHint('');
  }
  function removeExpense(id) {
    var idx = -1;
    state.expenses.forEach(function (e, i) { if (e.id === id) idx = i; });
    if (idx < 0) return;
    var removed = state.expenses[idx];
    state.expenses.splice(idx, 1);
    if (ui.editingId === id) resetForm();
    persist(); renderAll();
    toast('已删除 ' + C.fmtCNDateShort(removed.date) + ' ' + removed.category + ' ' + C.fmtFen(removed.amount_fen), '撤销', function () {
      state.expenses.splice(Math.min(idx, state.expenses.length), 0, removed);
      persist(); renderAll();
      toast('已恢复这笔账');
    });
  }

  /* ================= 月度总览 ================= */
  function donut(parts, total) {
    var r = 52, cx = 62, cy = 62, circ = 2 * Math.PI * r, off = 0, segs = '';
    parts.forEach(function (p) {
      var len = total ? p.value / total * circ : 0;
      if (len <= 0.4) return;
      segs += '<circle cx="' + cx + '" cy="' + cy + '" r="' + r + '" fill="none" stroke="' + p.color + '" stroke-width="15"' +
        ' stroke-dasharray="' + len.toFixed(2) + ' ' + (circ - len).toFixed(2) + '" stroke-dashoffset="' + (-off).toFixed(2) + '"' +
        ' transform="rotate(-90 ' + cx + ' ' + cy + ')"/>';
      off += len;
    });
    if (!segs) segs = '<circle cx="' + cx + '" cy="' + cy + '" r="' + r + '" fill="none" stroke="#EFE9DF" stroke-width="15"/>';
    return '<svg width="124" height="124" viewBox="0 0 124 124" role="img" aria-label="类别占比">' + segs + '</svg>';
  }

  function jumpAttr(kind, value) {
    return ' data-jump-kind="' + kind + '" data-jump-value="' + C.esc(value) + '"';
  }

  function renderReport() {
    var mk = ui.reportMonth;
    var st = C.monthStats(state, mk);
    var cmp = C.comparePrev(state, mk);
    var months = C.availableMonths(state);
    $('month-label').textContent = st.label;
    $('next-month').disabled = mk >= months[0];
    $('prev-month').disabled = mk <= months[months.length - 1];

    var html = '';

    /* 概览卡 */
    html += '<section class="card hero full">' +
      '<div class="k">' + st.label + '一共花掉</div>' +
      '<div class="big">' + C.fmtFen(st.total) + '</div>' +
      '<div class="hero-row">' +
      '<div class="cell"><b>' + st.count + '</b><span>笔支出</span></div>' +
      '<div class="cell"><b>' + C.fmtFen(st.avg) + '</b><span>' + (mk === C.monthOf(state.businessDate) ? '本月日均' : '当月日均') + '</span></div>' +
      '<div class="cell"><b>' + st.byCategory.length + ' / ' + st.byMember.length + '</b><span>个类别 / 位成员</span></div>' +
      '<div class="cell">' + deltaHtml(cmp) + '</div>' +
      '</div></section>';

    if (!st.count) {
      html += '<section class="card full"><p class="empty">这个月还没有任何账单。<br>去「记一笔」记下第一笔，月底就有得看了。</p>' +
        '<div class="record-actions"><button type="button" class="btn-primary" data-view="record">去记一笔</button></div></section>';
      $('report-body').innerHTML = '<div class="grid2">' + html + '</div>';
      return;
    }

    /* 一句话解读 */
    html += '<section class="card full"><div class="insight">' +
      '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M12 3a7 7 0 0 0-4 12.7V18h8v-2.3A7 7 0 0 0 12 3z"/><path d="M9.5 21h5"/></svg>' +
      '<span>' + insightLine(st, cmp) + '</span></div></section>';

    /* 类别 */
    var legend = st.byCategory.map(function (c) {
      return '<button type="button" class="row jump" style="--c:' + c.color + '"' + jumpAttr('category', c.name) + '>' +
        '<span class="ico">' + iconSvg(c.name) + '</span>' +
        '<span class="mid"><span class="nm"><b>' + C.esc(c.name) + '</b><i>' + c.pct + '% · ' + c.count + '笔</i></span>' +
        '<span class="bar"><i style="width:' + c.pct + '%"></i></span></span>' +
        '<span class="amt">' + C.fmtFen(c.value) + '</span></button>';
    }).join('');
    html += '<section class="card"><div class="card-head"><h2>钱花在哪些方面</h2><span class="sub">点一行可以看明细</span></div>' +
      '<div class="donut-wrap"><div class="donut">' + donut(st.byCategory, st.total) +
      '<span class="center"><b>' + C.fmtFen(st.total) + '</b><span>' + st.count + ' 笔</span></span></div>' +
      '<div class="legend">' + legend + '</div></div></section>';

    /* 成员 */
    var memRows = st.byMember.map(function (m) {
      return '<button type="button" class="mrow jump" style="--c:' + m.color + '"' + jumpAttr('member', m.name) + '>' +
        '<span class="ava">' + C.esc(m.name.charAt(0)) + '</span>' +
        '<span class="mid"><span class="t"><b>' + C.esc(m.name) + '</b><b>' + C.fmtFen(m.value) + '</b></span>' +
        '<span class="bar"><i style="width:' + m.pct + '%"></i></span></span>' +
        '<span class="cnt">' + m.pct + '% · ' + m.count + '笔</span></button>';
    }).join('');
    html += '<section class="card"><div class="card-head"><h2>家里人各花了多少</h2><span class="sub">共 ' + st.byMember.length + ' 人参与</span></div>' + memRows + '</section>';

    /* 每天 */
    html += '<section class="card full"><div class="card-head"><h2>这个月每天的花销</h2>' +
      '<span class="sub">最高的一天 ' + (st.maxDay ? C.fmtCNDateShort(st.maxDay.date) + ' ' + C.fmtFen(st.maxDay.value) : '—') + '</span></div>' +
      dayBars(st) + '<div class="day-axis"><span>1 日</span><span>10 日</span><span>20 日</span><span>' + st.days + ' 日</span></div></section>';

    /* 近半年 */
    html += '<section class="card"><div class="card-head"><h2>近半年对比</h2><span class="sub">一眼看出哪个月花得多</span></div>' + halfYear(mk) + '</section>';

    /* 最大几笔 */
    var tops = st.top.map(function (e, i) {
      var cat = C.findIn(state.categories, e.category);
      return '<div class="it"><span class="rank">' + (i + 1) + '</span>' +
        '<span class="ico" style="--c:' + (cat ? cat.color : '#999') + '">' + iconSvg(e.category) + '</span>' +
        '<span class="nm"><b>' + C.esc(e.note || e.category) + '</b><span>' + C.fmtCNDateShort(e.date) + ' · ' + C.esc(e.member) + ' · ' + C.esc(e.category) + '</span></span>' +
        '<span class="v">' + C.fmtFen(e.amount_fen) + '</span></div>';
    }).join('');
    html += '<section class="card"><div class="card-head"><h2>本月最大的几笔</h2><span class="sub">看看钱是不是花在了这里</span></div>' +
      '<div class="tlist">' + tops + '</div></section>';

    $('report-body').innerHTML = '<div class="grid2">' + html + '</div>';
  }

  function deltaHtml(cmp) {
    if (!cmp.hasPrev) return '<span class="delta">上月还没有记录</span>';
    if (cmp.dir === 'flat') return '<span class="delta">与上月持平</span>';
    var up = cmp.dir === 'up';
    return '<span class="delta ' + cmp.dir + '">' + (up ? '↑' : '↓') + ' 比上月' + (up ? '多' : '少') + ' ' + cmp.pct + '%</span>';
  }

  function insightLine(st, cmp) {
    var topCat = st.byCategory[0], topMem = st.byMember[0];
    var s = st.label + '家里一共支出 <b>' + C.fmtFen(st.total) + '</b>，其中「' + C.esc(topCat.name) + '」最多，' +
      C.fmtFen(topCat.value) + '，占了 ' + topCat.pct + '%；'
      + '按人看，' + C.esc(topMem.name) + ' 花得最多，' + C.fmtFen(topMem.value) + '（' + topMem.pct + '%）。'
      + '单笔最大是 ' + C.fmtCNDateShort(st.biggest.date) + ' ' + C.esc(st.biggest.member) + ' 的「' + C.esc(st.biggest.note || st.biggest.category) + '」' + C.fmtFen(st.biggest.amount_fen) + '。';
    if (cmp.hasPrev) {
      s += cmp.dir === 'up'
        ? ' 比上月多花了 ' + C.fmtFen(cmp.fen) + '（+' + cmp.pct + '%），可以留意一下涨幅来自哪里。'
        : cmp.dir === 'down'
          ? ' 比上月省下了 ' + C.fmtFen(-cmp.fen) + '（-' + cmp.pct + '%）。'
          : ' 与上月花得差不多。';
    }
    return s;
  }

  function dayBars(st) {
    var map = {};
    st.byDay.forEach(function (d) { map[d.date] = d; });
    var maxv = st.byDay.reduce(function (m, d) { return Math.max(m, d.value); }, 0);
    var peak = st.maxDay ? st.maxDay.date : '';
    var bars = '';
    for (var d = 1; d <= st.days; d++) {
      var key = st.month + '-' + (d < 10 ? '0' : '') + d;
      var it = map[key];
      var h = (it && maxv) ? Math.max(3, Math.round(it.value / maxv * 100)) : 0;
      var cls = it ? (key === peak ? 'd has peak' : 'd has') : 'd';
      var tip = it ? C.fmtCNDateShort(key) + ' ' + C.fmtFen(it.value) + '（' + it.count + '笔）' : C.fmtCNDateShort(key) + ' 没有记账';
      bars += '<span class="' + cls + '" title="' + tip + '"><i style="height:' + h + '%"></i></span>';
    }
    return '<div class="dayout">' + bars + '</div>';
  }

  function halfYear(mk) {
    var totals = {}; C.monthTotals(state).forEach(function (m) { totals[m.month] = m.total; });
    var list = [];
    for (var i = 5; i >= 0; i--) { var m = C.addMonths(mk, -i); list.push({ month: m, value: totals[m] || 0 }); }
    var maxv = list.reduce(function (m, x) { return Math.max(m, x.value); }, 0);
    var cols = list.map(function (x) {
      var h = maxv && x.value ? Math.max(3, Math.round(x.value / maxv * 100)) : 2;
      var isNow = x.month === mk;
      return '<button type="button" class="hcol' + (isNow ? ' on' : '') + '" data-jump-month="' + x.month + '">' +
        '<span class="hv">' + (x.value ? C.fmtFen(x.value) : '—') + '</span>' +
        '<span class="hbar"><i style="height:' + h + '%"></i></span>' +
        '<span class="hl">' + (+x.month.slice(5, 7)) + '月</span></button>';
    }).join('');
    return '<div class="halfyear">' + cols + '</div>';
  }

  /* ================= 账单 ================= */
  function billRow(e) {
    var cat = C.findIn(state.categories, e.category);
    var sub = C.esc(e.category) + ' · ' + C.esc(e.member);
    return '<div class="bill' + (ui.editingId === e.id ? ' editing' : '') + '" data-id="' + C.esc(e.id) + '" role="button" tabindex="0">' +
      '<span class="ico" style="--c:' + (cat ? cat.color : '#9C9488') + '">' + iconSvg(e.category) + '</span>' +
      '<span class="mid"><b>' + C.esc(e.note || e.category) + '</b><span>' + sub + '</span></span>' +
      '<span class="right"><span class="v">-' + C.fmtFen(e.amount_fen).replace('-', '') + '</span>' +
      '<button type="button" class="del" data-act="del">删除</button></span></div>';
  }

  function renderFilterSelects() {
    var months = C.availableMonths(state);
    var fm = $('f-month');
    fm.innerHTML = '<option value="">全部月份</option>' + months.map(function (m) {
      return '<option value="' + m + '">' + C.fmtCNMonth(m) + '</option>';
    }).join('');
    fm.value = ui.filters.month || '';
    var fv = $('f-member');
    fv.innerHTML = '<option value="">全部成员</option>' + state.members.map(function (m) {
      return '<option value="' + C.esc(m.name) + '">' + C.esc(m.name) + '</option>';
    }).join('');
    fv.value = ui.filters.member || '';
    var fc = $('f-cat');
    fc.innerHTML = '<option value="">全部类别</option>' + state.categories.map(function (c) {
      return '<option value="' + C.esc(c.name) + '">' + C.esc(c.name) + '</option>';
    }).join('');
    fc.value = ui.filters.category || '';
    $('clear-search').hidden = !ui.filters.q;
  }

  function renderBills() {
    renderFilterSelects();
    var list = C.filterExpenses(state, ui.filters);
    var total = C.sum(list);
    var parts = [];
    if (ui.filters.month) parts.push(C.fmtCNMonth(ui.filters.month));
    if (ui.filters.member) parts.push(ui.filters.member);
    if (ui.filters.category) parts.push(ui.filters.category);
    if (ui.filters.q) parts.push('“' + ui.filters.q + '”');
    $('bills-summary').innerHTML = (parts.length ? '筛选：' + C.esc(parts.join(' · ')) + ' · ' : '全部账单 · ') +
      list.length + ' 笔，合计 <b>' + C.fmtFen(total) + '</b>';

    var box = $('bills-list');
    if (!list.length) {
      box.innerHTML = '<div class="card"><p class="empty">' + (state.expenses.length
        ? '没有符合条件的账单。换个关键词，或点“重置”看看全部。'
        : '还没有任何账单，去「记一笔」开始吧。') + '</p></div>';
      return;
    }
    box.innerHTML = C.groupByDay(list).map(function (g) {
      return '<section class="daygroup"><h3><span class="dh">' + C.fmtCNDateShort(g.date) + ' · ' + C.weekday(g.date) + '</span>' +
        '<span>' + C.fmtFen(g.total) + '</span></h3>' +
        g.items.map(billRow).join('') + '</section>';
    }).join('');
  }

  function renderMiniTotal() {
    var mk = C.monthOf(state.businessDate);
    var st = C.monthStats(state, mk);
    $('mini-total').innerHTML = '<span>' + st.label + '已经记下</span><b>' + C.fmtFen(st.total) + '</b>' +
      '<span class="sep">· ' + st.count + ' 笔 · 日均 ' + C.fmtFen(st.avg) + '</span>' +
      '<button type="button" class="link-btn" data-view="report">看本月总览 ›</button>';
  }

  function renderAll() {
    renderMiniTotal();
    renderChips();
    renderRecent();
    renderReport();
    renderBills();
  }

  /* ================= 事件绑定 ================= */
  function bind() {
    document.addEventListener('click', function (ev) {
      var t = ev.target;
      var nav = t.closest ? t.closest('[data-view]') : null;
      if (nav) { setView(nav.getAttribute('data-view')); return; }
      var jump = t.closest ? t.closest('[data-jump-kind],[data-jump-month]') : null;
      if (jump) {
        if (jump.hasAttribute('data-jump-month')) {
          ui.reportMonth = jump.getAttribute('data-jump-month');
          ui.filters = { month: ui.reportMonth, member: '', category: '', q: '' };
          renderReport(); renderBills(); setView('bills');
        } else {
          ui.filters = { month: ui.reportMonth, member: '', category: '', q: '' };
          ui.filters[jump.getAttribute('data-jump-kind')] = jump.getAttribute('data-jump-value');
          renderBills(); setView('bills');
        }
        return;
      }
      var chip = t.closest ? t.closest('.chip[data-val]') : null;
      if (chip) {
        var val = chip.getAttribute('data-val');
        if (chip.getAttribute('data-kind') === 'cat') ui.category = val; else ui.member = val;
        setErr(chip.getAttribute('data-kind') === 'cat' ? 'category' : 'member', '');
        renderChips();
        return;
      }
      var q = t.closest ? t.closest('.chip-mini') : null;
      if (q) { $('date').value = C.shiftDay(state.businessDate, +q.getAttribute('data-quick')); markQuickDate(); setErr('date', ''); return; }

      var bill = t.closest ? t.closest('.bill') : null;
      if (bill) {
        var id = bill.getAttribute('data-id');
        if (t.closest('.del')) { removeExpense(id); }
        else { startEdit(id); }
        return;
      }
    });

    $('save-btn').addEventListener('click', submitForm);
    $('reset-btn').addEventListener('click', function () { resetForm(); setHint(''); });
    $('cancel-edit').addEventListener('click', cancelEdit);
    $('prev-month').addEventListener('click', function () {
      var earliest = C.availableMonths(state)[C.availableMonths(state).length - 1];
      var pv = C.addMonths(ui.reportMonth, -1);
      if (pv < earliest) return;
      ui.reportMonth = pv; renderReport();
    });
    $('next-month').addEventListener('click', function () {
      var nx = C.addMonths(ui.reportMonth, 1);
      var latest = C.availableMonths(state)[0];
      if (nx > latest) return;
      ui.reportMonth = nx; renderReport();
    });

    $('amount').addEventListener('input', function () { setErr('amount', ''); $('amount-line').classList.remove('bad'); });
    $('amount').addEventListener('focus', function () { $('amount-line').classList.add('focus'); });
    $('amount').addEventListener('blur', function () { $('amount-line').classList.remove('focus'); });
    $('note').addEventListener('input', function () { $('note-count').textContent = $('note').value.length + '/' + C.NOTE_MAX; });
    $('date').addEventListener('change', function () { setErr('date', ''); markQuickDate(); });
    ['amount', 'note'].forEach(function (id) {
      $(id).addEventListener('keydown', function (ev) { if (ev.key === 'Enter') { ev.preventDefault(); submitForm(); } });
    });

    $('cat-add-toggle').addEventListener('click', function () { $('cat-add-row').hidden = !$('cat-add-row').hidden; if (!$('cat-add-row').hidden) $('cat-add-input').focus(); });
    $('member-add-toggle').addEventListener('click', function () { $('member-add-row').hidden = !$('member-add-row').hidden; if (!$('member-add-row').hidden) $('member-add-input').focus(); });
    $('cat-add-save').addEventListener('click', function () { addNamed('category'); });
    $('member-add-save').addEventListener('click', function () { addNamed('member'); });
    [['cat-add-input', 'category'], ['member-add-input', 'member']].forEach(function (pair) {
      $(pair[0]).addEventListener('keydown', function (ev) { if (ev.key === 'Enter') { ev.preventDefault(); addNamed(pair[1]); } });
    });

    $('search').addEventListener('input', function () {
      ui.filters.q = $('search').value.trim();
      $('clear-search').hidden = !ui.filters.q;
      renderBills();
    });
    $('clear-search').addEventListener('click', function () { $('search').value = ''; ui.filters.q = ''; renderBills(); });
    $('f-month').addEventListener('change', function () { ui.filters.month = this.value; renderBills(); });
    $('f-member').addEventListener('change', function () { ui.filters.member = this.value; renderBills(); });
    $('f-cat').addEventListener('change', function () { ui.filters.category = this.value; renderBills(); });
    $('filter-reset').addEventListener('click', function () {
      ui.filters = { month: '', member: '', category: '', q: '' };
      $('search').value = '';
      renderBills();
    });
    document.addEventListener('keydown', function (ev) { if (ev.key === 'Escape') hideToast(); });
  }

  /* ================= 启动 ================= */
  function start(seed) {
    var stored = readStore();
    state = stored || C.normalizeSeed(seed);
    ensureSeq();
    if (!stored) persist();
    ui.reportMonth = C.monthOf(state.businessDate);
    ui.category = state.prefs.category || null;
    ui.member = state.prefs.member || (state.members[0] && state.members[0].name) || null;
    $('today-label').textContent = '今天是 ' + C.fmtCNDate(state.businessDate) + ' · 数据只存在这台设备上';
    $('date').value = state.businessDate;
    $('date').max = state.businessDate;
    $('note').maxLength = C.NOTE_MAX;
    bind();
    renderAll();
    setHint('');
    document.body.classList.add('ready');
  }

  // 便于自检 / 后续维护：把关键动作挂到全局
  window.LedgerApp = {
    state: function () { return state; }, ui: ui,
    submit: submitForm, edit: startEdit, remove: removeExpense, addNamed: addNamed,
    renderAll: renderAll, renderChips: renderChips, renderMiniTotal: renderMiniTotal, renderBills: renderBills, renderReport: renderReport,
    setView: setView, resetForm: resetForm, fillForm: fillForm, persist: persist, boot: start
  };

  loadSeed().then(start).catch(function (err) {
    document.body.innerHTML = '<div class="card" style="margin:40px auto;max-width:520px">页面没能正常打开：' + C.esc(err && err.message ? err.message : err) + '</div>';
  });
})();
