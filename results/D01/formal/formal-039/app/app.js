(function () {
  'use strict';
  var C = window.Core;
  var STORE_KEY = 'family-ledger.v1';

  var CATEGORY_META = {
    '餐饮': { icon: 'i-food', color: '#ff8a5b' },
    '日用': { icon: 'i-daily', color: '#3fb8a4' },
    '交通': { icon: 'i-traffic', color: '#5b9cf5' },
    '教育': { icon: 'i-edu', color: '#a76bf0' },
    '健康': { icon: 'i-health', color: '#f0628a' },
    '居住': { icon: 'i-home', color: '#f0a93b' }
  };
  var FALLBACK_COLORS = ['#7c8bff', '#38b2a3', '#e8845f', '#9b6ef3', '#5aa9e6', '#d9668f'];
  var MEMBER_COLORS = ['#5b6ef5', '#f0873b', '#25b09b', '#a76bf0', '#e0608a'];
  var QUICK = [10, 20, 50, 100, 200];

  function $(sel, root) { return (root || document).querySelector(sel); }
  function $$(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (ch) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch];
    });
  }
  function catMeta(name) {
    if (CATEGORY_META[name]) return CATEGORY_META[name];
    var i = Object.keys(CATEGORY_META).length;
    return { icon: 'i-daily', color: FALLBACK_COLORS[i % FALLBACK_COLORS.length] };
  }
  function memberColor(name) {
    var i = state.members.indexOf(name);
    return MEMBER_COLORS[(i < 0 ? 0 : i) % MEMBER_COLORS.length];
  }
  function icon(id, cls) { return '<svg class="icon' + (cls ? ' ' + cls : '') + '"><use href="#' + id + '"/></svg>'; }
  function weekday(dateStr) {
    return '周' + '日一二三四五六'.charAt(new Date(dateStr + 'T00:00:00').getDay());
  }
  function dateLabel(dateStr) {
    if (dateStr === state.today) return '今天';
    var p = dateStr.split('-');
    return Number(p[1]) + '月' + Number(p[2]) + '日 ' + weekday(dateStr);
  }

  var state = { today: '2026-11-28', members: [], categories: [], expenses: [] };
  var ui = {
    view: 'add',
    month: null,
    query: '',
    member: '',
    category: '',
    editingId: null,
    lastMember: '',
    lastCategory: ''
  };
  var storageOk = true;

  function clockToday() {
    var d = new Date();
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }

  function resolveToday(businessDate) {
    if (!C.isValidDateStr(businessDate)) return clockToday();
    var clock = clockToday();
    return clock > businessDate ? clock : businessDate;
  }

  function normalize(raw) {
    var expenses = (raw && raw.expenses || []).filter(function (e) {
      return e && C.isValidDateStr(e.date) && C.isInt(e.amount_fen) && e.amount_fen > 0;
    }).map(function (e) {
      return {
        id: String(e.id), date: e.date,
        member: String(e.member || ''), category: String(e.category || ''),
        amount_fen: e.amount_fen, note: String(e.note || '')
      };
    });
    var members = (raw && raw.members || []).map(String);
    var categories = (raw && raw.categories || []).map(String);
    expenses.forEach(function (e) {
      if (members.indexOf(e.member) === -1 && e.member) members.push(e.member);
      if (categories.indexOf(e.category) === -1 && e.category) categories.push(e.category);
    });
    return {
      today: resolveToday(raw && raw.business_date),
      members: members, categories: categories, expenses: expenses
    };
  }

  function loadState() {
    var raw = null;
    try { raw = JSON.parse(localStorage.getItem(STORE_KEY) || 'null'); } catch (e) { raw = null; }
    if (raw && Array.isArray(raw.expenses)) return normalize(raw);
    return normalize(window.SEED || { expenses: [] });
  }

  function save() {
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify({
        business_date: state.today, members: state.members,
        categories: state.categories, expenses: state.expenses
      }));
      if (!storageOk) { storageOk = true; $('#storageWarn').hidden = true; }
    } catch (e) {
      if (storageOk) { storageOk = false; $('#storageWarn').hidden = false; }
    }
  }

  function ctx() { return { members: state.members, categories: state.categories }; }
  function currentMonth() { return C.monthKey(state.today); }
  function activeMonth() { return ui.month || currentMonth(); }
  function findExpense(id) {
    for (var i = 0; i < state.expenses.length; i++) if (state.expenses[i].id === id) return state.expenses[i];
    return null;
  }

  // ---------- 表单（新增与修改共用） ----------
  function createForm(host, prefix) {
    host.innerHTML =
      '<div class="field"><span class="field-label">成员</span>' +
        '<div class="chips" id="' + prefix + 'Members"></div><p class="err" id="' + prefix + 'MemberErr"></p></div>' +
      '<div class="field"><span class="field-label">类别</span>' +
        '<div class="cat-grid" id="' + prefix + 'Cats"></div><p class="err" id="' + prefix + 'CatErr"></p></div>' +
      '<div class="field"><span class="field-label">日期</span>' +
        '<input class="date-input" type="date" id="' + prefix + 'Date"><p class="err" id="' + prefix + 'DateErr"></p></div>' +
      '<div class="field"><span class="field-label">备注（可选）</span>' +
        '<input class="input" type="text" id="' + prefix + 'Note" maxlength="40" placeholder="例如：周末买菜" autocomplete="off">' +
        '<p class="err" id="' + prefix + 'NoteErr"></p></div>';

    var els = {
      members: $('#' + prefix + 'Members', host), cats: $('#' + prefix + 'Cats', host),
      date: $('#' + prefix + 'Date', host), note: $('#' + prefix + 'Note', host),
      memberErr: $('#' + prefix + 'MemberErr', host), catErr: $('#' + prefix + 'CatErr', host),
      dateErr: $('#' + prefix + 'DateErr', host), noteErr: $('#' + prefix + 'NoteErr', host)
    };
    var picked = { member: '', category: '' };

    function renderChoices() {
      els.members.innerHTML = state.members.map(function (m) {
        return '<button type="button" class="chip avatar' + (picked.member === m ? ' on' : '') + '" data-member="' + esc(m) + '">' +
          '<span class="dot" style="background:' + memberColor(m) + '">' + esc(m.slice(0, 1)) + '</span>' + esc(m) + '</button>';
      }).join('');
      els.cats.innerHTML = state.categories.map(function (c) {
        var meta = catMeta(c);
        return '<button type="button" class="cat' + (picked.category === c ? ' on' : '') + '" data-cat="' + esc(c) + '" style="--c:' + meta.color + '">' +
          '<span class="bubble">' + icon(meta.icon) + '</span><span>' + esc(c) + '</span></button>';
      }).join('');
    }

    els.members.addEventListener('click', function (e) {
      var btn = e.target.closest('[data-member]'); if (!btn) return;
      picked.member = btn.dataset.member; renderChoices(); els.memberErr.textContent = '';
    });
    els.cats.addEventListener('click', function (e) {
      var btn = e.target.closest('[data-cat]'); if (!btn) return;
      picked.category = btn.dataset.cat; renderChoices(); els.catErr.textContent = '';
    });
    els.date.addEventListener('change', function () { els.dateErr.textContent = ''; els.date.classList.remove('invalid'); });

    renderChoices();

    return {
      els: els,
      renderChoices: renderChoices,
      set: function (entry) {
        picked.member = entry.member || state.members[0] || '';
        picked.category = entry.category || state.categories[0] || '';
        els.date.value = entry.date || state.today;
        els.note.value = entry.note || '';
        renderChoices();
        this.clearErrors();
      },
      read: function () {
        return { member: picked.member, category: picked.category, date: els.date.value, note: els.note.value.trim() };
      },
      clearErrors: function () {
        [els.memberErr, els.catErr, els.dateErr, els.noteErr].forEach(function (el) { el.textContent = ''; });
        els.date.classList.remove('invalid');
      },
      showErrors: function (errors) {
        this.clearErrors();
        if (errors.member) els.memberErr.textContent = errors.member;
        if (errors.category) els.catErr.textContent = errors.category;
        if (errors.date) { els.dateErr.textContent = errors.date; els.date.classList.add('invalid'); }
        if (errors.note) els.noteErr.textContent = errors.note;
      }
    };
  }

  // ---------- 提示 ----------
  var toastTimer = null;
  function toast(html) {
    var el = $('#toast');
    el.innerHTML = html;
    el.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.hidden = true; }, 2200);
  }

  // ---------- 顶部与侧边汇总 ----------
  function renderSummary() {
    var key = activeMonth();
    var s = C.summarize(state.expenses, key, state.today, ctx());
    $('#topTotal').textContent = C.formatMoney(s.total);
    $('#sideTotal').textContent = C.formatMoney(s.total);
    $('#sideMeta').textContent = s.count + ' 笔 · 日均 ' + C.formatMoney(s.dailyAvg);
    $('#sideMonthLabel').textContent = key === currentMonth() ? '本月支出' : C.monthLabel(key) + '支出';
    $('#sideDate').textContent = state.today.replace(/-/g, '.');
    $('#topToday').textContent = Number(state.today.slice(5, 7)) + '月' + Number(state.today.slice(8, 10)) + '日 ' + weekday(state.today);
  }

  var VIEW_META = {
    add: ['记一笔', '选金额和成员，三秒记好一笔开支'],
    records: ['账单', '按月查看、搜索和修改历史开支'],
    stats: ['统计', '看清这个月的钱花在了哪里']
  };

  function setView(view) {
    ui.view = view;
    $$('.view').forEach(function (el) { el.hidden = el.dataset.view !== view; });
    $$('.tab').forEach(function (b) { b.classList.toggle('on', b.dataset.view === view); });
    $$('.nav-btn').forEach(function (b) { b.classList.toggle('on', b.dataset.view === view); });
    $('#viewTitle').textContent = VIEW_META[view][0];
    $('#viewSub').textContent = VIEW_META[view][1];
    if (view === 'records') renderRecords();
    if (view === 'stats') renderStats();
    renderSummary();
    window.scrollTo(0, 0);
  }

  // ---------- 记一笔 ----------
  var addForm, addAmount = null, addAmountErr = null;
  function renderAdd() {
    var host = $('#addFormHost');
    if (!addForm) addForm = createForm(host, 'add');
    else addForm.renderChoices();
    addForm.set({ member: ui.lastMember || state.members[0], category: ui.lastCategory || state.categories[0], date: state.today, note: '' });
    $('#addQuick').innerHTML = QUICK.map(function (v) {
      return '<button type="button" class="quick" data-quick="' + v + '">¥' + v + '</button>';
    }).join('');
  }

  function syncQuick() {
    var text = addAmount.value.trim();
    $$('#addQuick .quick').forEach(function (b) {
      b.classList.toggle('on', text !== '' && C.parseAmountToFen(text).ok && C.parseAmountToFen(text).fen === Number(b.dataset.quick) * 100);
    });
  }

  function submitAdd() {
    var data = addForm.read();
    data.amountText = addAmount.value;
    var res = C.validate(data, ctx());
    addForm.showErrors(res.errors);
    if (res.errors.amount) {
      addAmountErr.textContent = res.errors.amount;
      addAmount.classList.add('invalid');
      addAmount.focus();
      return;
    }
    addAmountErr.textContent = '';
    addAmount.classList.remove('invalid');
    if (!res.ok) {
      if (res.errors.member || res.errors.category) toast('还差一步：请选择' + (res.errors.member ? '成员' : '类别'));
      else if (res.errors.date) addForm.els.date.focus();
      return;
    }
    var note = data.note;
    var expense = {
      id: C.nextId(state.expenses), date: data.date, member: data.member,
      category: data.category, amount_fen: res.fen, note: note
    };
    state.expenses.push(expense);
    ui.lastMember = data.member;
    ui.lastCategory = data.category;
    save();
    addAmount.value = '';
    addForm.els.note.value = '';
    syncQuick();
    var meta = catMeta(expense.category);
    toast(icon(meta.icon) + ' 已记下 ' + esc(expense.category) + ' <b>' + C.formatMoney(expense.amount_fen) + '</b> · ' + esc(expense.member));
    renderSummary();
    if (window.innerWidth >= 860) addAmount.focus();
  }

  // ---------- 账单 ----------
  function renderRecords() {
    var key = activeMonth();
    $('#monthLabel').textContent = key === '' ? '全部月份' : C.monthLabel(key);
    $('#prevMonth').disabled = false;
    $('#nextMonth').disabled = key === '' || key >= currentMonth();

    $('#memberFilter').innerHTML =
      chipHtml('', '全部成员', ui.member === '') +
      state.members.map(function (m) {
        return '<button type="button" class="chip' + (ui.member === m ? ' on' : '') + '" data-fmember="' + esc(m) + '">' +
          '<span class="dot" style="background:' + memberColor(m) + '"></span>' + esc(m) + '</button>';
      }).join('');
    $('#categoryFilter').innerHTML =
      chipHtml('', '全部类别', ui.category === '', 'fcategory') +
      state.categories.map(function (c) {
        var meta = catMeta(c);
        return '<button type="button" class="chip' + (ui.category === c ? ' on' : '') + '" data-fcategory="' + esc(c) + '">' +
          '<span class="dot" style="background:' + meta.color + '"></span>' + esc(c) + '</button>';
      }).join('');

    var list = C.filterExpenses(state.expenses, {
      month: key || null, member: ui.member, category: ui.category, query: ui.query
    });
    var total = list.reduce(function (s, e) { return s + e.amount_fen; }, 0);
    $('#recordsSummary').innerHTML = list.length
      ? '<span>共 <strong>' + list.length + '</strong> 笔</span><span>合计 <strong>' + C.formatMoney(total) + '</strong></span>'
      : '';
    $('#recordsList').innerHTML = list.length ? renderGroups(C.groupByDate(list)) : renderEmpty();
    $('#clearSearch').hidden = !ui.query;
  }

  function chipHtml(value, label, on, attr) {
    var a = attr || 'fmember';
    return '<button type="button" class="chip' + (on ? ' on' : '') + '" data-' + a + '="' + esc(value) + '">' + esc(label) + '</button>';
  }

  function renderGroups(groups) {
    return groups.map(function (g) {
      var rows = g.items.map(function (e) {
        var meta = catMeta(e.category);
        return '<button type="button" class="rec" data-edit="' + esc(e.id) + '">' +
          '<span class="bubble" style="--c:' + meta.color + ';background:' + meta.color + '">' + icon(meta.icon) + '</span>' +
          '<span class="rec-main"><span class="rec-title">' + esc(e.category) +
            ' <span class="tag" style="color:' + memberColor(e.member) + ';background:' + memberColor(e.member) + '1a">' + esc(e.member) + '</span></span>' +
            (e.note ? '<span class="rec-note">' + esc(e.note) + '</span>' : '') +
          '</span>' +
          '<span class="rec-amt">' + C.formatMoney(e.amount_fen) + '</span></button>';
      }).join('');
      return '<div class="day-group"><div class="day-head"><b>' + dateLabel(g.date) + '</b><span>' + C.formatMoney(g.total) + '</span></div>' +
        '<div class="records">' + rows + '</div></div>';
    }).join('');
  }

  function renderEmpty() {
    var filtering = ui.query || ui.member || ui.category;
    if (filtering) {
      return '<div class="card empty">' + icon('i-search') + '<h3>没找到匹配的账单</h3>' +
        '<p>试试换个关键词，或清除筛选条件</p>' +
        '<button class="btn ghost" id="resetFilters">清除筛选</button></div>';
    }
    return '<div class="card empty">' + icon('i-list') + '<h3>这个月还没有账单</h3>' +
      '<p>记下第一笔，月底就能看到钱花在哪里了</p>' +
      '<button class="btn ghost" data-goto="add">去记一笔</button></div>';
  }

  // ---------- 修改弹层 ----------
  var editForm = null, editAmount = null, editAmountErr = null;
  function openEdit(id) {
    var e = findExpense(id);
    if (!e) return;
    ui.editingId = id;
    if (!editForm) editForm = createForm($('#editFormHost'), 'edit');
    editForm.renderChoices();
    editForm.set(e);
    editAmount.value = (e.amount_fen / 100).toFixed(2).replace(/\.00$/, '');
    editAmountErr.textContent = '';
    editAmount.classList.remove('invalid');
    $('#confirmRow').hidden = true;
    $('#backdrop').hidden = false;
    document.body.style.overflow = 'hidden';
    setTimeout(function () { editAmount.focus(); }, 60);
  }

  function closeEdit() {
    ui.editingId = null;
    $('#backdrop').hidden = true;
    document.body.style.overflow = '';
  }

  function saveEdit() {
    var e = findExpense(ui.editingId);
    if (!e) return closeEdit();
    var data = editForm.read();
    data.amountText = editAmount.value;
    var res = C.validate(data, ctx());
    editForm.showErrors(res.errors);
    if (res.errors.amount) {
      editAmountErr.textContent = res.errors.amount;
      editAmount.classList.add('invalid');
      editAmount.focus();
      return;
    }
    editAmountErr.textContent = '';
    editAmount.classList.remove('invalid');
    if (!res.ok) return;
    e.date = data.date; e.member = data.member; e.category = data.category;
    e.amount_fen = res.fen; e.note = data.note;
    ui.lastMember = data.member; ui.lastCategory = data.category;
    save();
    closeEdit();
    toast(icon('i-check') + ' 已更新为 <b>' + C.formatMoney(e.amount_fen) + '</b> · ' + esc(e.category));
    refresh();
  }

  function deleteCurrent() {
    var e = findExpense(ui.editingId);
    if (!e) return closeEdit();
    state.expenses = state.expenses.filter(function (x) { return x.id !== e.id; });
    save();
    closeEdit();
    toast(icon('i-trash') + ' 已删除 ' + esc(e.category) + ' ' + C.formatMoney(e.amount_fen));
    refresh();
  }

  // ---------- 统计 ----------
  function renderStats() {
    var key = activeMonth();
    var s = C.summarize(state.expenses, key, state.today, ctx());
    $('#statMonth').textContent = key === currentMonth() ? C.monthLabel(key) + '（本月）' : C.monthLabel(key);
    $('#statNext').disabled = key >= currentMonth();

    var deltaHtml;
    if (s.delta === null) deltaHtml = '<span class="delta-flat">上月无记录</span>';
    else if (Math.abs(s.delta) < 0.005) deltaHtml = '<span class="delta-flat">与上月持平</span>';
    else {
      var up = s.delta > 0;
      deltaHtml = '<span class="' + (up ? 'delta-up' : 'delta-down') + '">' + (up ? '↑ 比上月多 ' : '↓ 比上月少 ') +
        Math.abs(s.delta * 100).toFixed(0) + '%</span>';
    }

    $('#statHero').innerHTML =
      '<div class="label">' + esc(C.monthLabel(key)) + '支出</div>' +
      '<div class="total">' + C.formatMoney(s.total) + '</div>' +
      '<div class="hero-stats">' +
        '<div class="hero-stat"><span>记账笔数</span><b>' + s.count + ' 笔</b></div>' +
        '<div class="hero-stat"><span>日均支出</span><b>' + C.formatMoney(s.dailyAvg) + '</b></div>' +
        '<div class="hero-stat"><span>环比</span><b>' + deltaHtml + '</b></div>' +
      '</div>';

    $('#catChart').innerHTML = s.byCategory.length ? barsHtml(s.byCategory, 'category') : emptyChart('本月还没有支出');
    $('#memberChart').innerHTML = s.byMember.length ? donutHtml(s.byMember, s.total) : emptyChart('本月还没有支出');
    $('#trendChart').innerHTML = trendHtml(C.trend(state.expenses, key, 6), key);
    $('#topEntry').innerHTML = s.top ? topEntryHtml(s.top) : emptyChart('本月还没有支出');
  }

  function emptyChart(text) {
    return '<div class="empty" style="padding:24px 0">' + icon('i-chart') + '<p>' + esc(text) + '</p></div>';
  }

  function barsHtml(rows, kind) {
    var max = rows.reduce(function (m, r) { return Math.max(m, r.amount); }, 0) || 1;
    return rows.map(function (r) {
      var meta = kind === 'category' ? catMeta(r.name) : { icon: '', color: memberColor(r.name) };
      var bubble = kind === 'category'
        ? '<span class="bubble" style="--c:' + meta.color + ';background:' + meta.color + '">' + icon(meta.icon) + '</span>'
        : '<span class="bubble" style="--c:' + meta.color + ';background:' + meta.color + '">' + esc(r.name.slice(0, 1)) + '</span>';
      return '<div class="bar-row" style="--c:' + meta.color + '">' +
        '<span class="bar-name">' + bubble + esc(r.name) + ' <span class="bar-pct">' + (r.share * 100).toFixed(0) + '%</span></span>' +
        '<span class="bar-amt">' + C.formatMoney(r.amount) + '</span>' +
        '<span class="bar-track"><span class="bar-fill" style="width:' + (r.amount / max * 100).toFixed(1) + '%"></span></span></div>';
    }).join('');
  }

  function donutHtml(rows, total) {
    var R = 54, CIRC = 2 * Math.PI * R, offset = 0;
    var segs = rows.map(function (r, i) {
      var len = total ? r.amount / total * CIRC : 0;
      var seg = '<circle cx="66" cy="66" r="' + R + '" fill="none" stroke="' + memberColor(r.name) + '" stroke-width="20" ' +
        'stroke-dasharray="' + Math.max(len - 2, 0.5).toFixed(2) + ' ' + (CIRC - Math.max(len - 2, 0.5)).toFixed(2) + '" ' +
        'stroke-dashoffset="' + (-offset).toFixed(2) + '" stroke-linecap="butt"/>';
      offset += len;
      return seg;
    }).join('');
    var legend = rows.map(function (r) {
      return '<div class="legend-item" style="--c:' + memberColor(r.name) + '">' +
        '<span class="sw"></span><span class="nm">' + esc(r.name) + '</span>' +
        '<span class="vl">' + C.formatMoney(r.amount) + '</span>' +
        '<span class="pc">' + (r.share * 100).toFixed(0) + '%</span></div>';
    }).join('');
    return '<div class="donut-wrap"><div class="donut"><svg width="132" height="132" viewBox="0 0 132 132">' +
      '<circle cx="66" cy="66" r="' + R + '" fill="none" stroke="#f0f1f7" stroke-width="20"/>' + segs + '</svg>' +
      '<div class="donut-center"><small>合计（元）</small><b>' + Math.round(total / 100).toLocaleString('zh-CN') + '</b></div></div>' +
      '<div class="legend">' + legend + '</div></div>';
  }

  function trendHtml(points, key) {
    var max = points.reduce(function (m, p) { return Math.max(m, p.total); }, 0) || 1;
    return '<div class="trend">' + points.map(function (p) {
      var h = Math.max(Math.round(p.total / max * 100), p.total ? 4 : 1);
      var val = p.total ? Math.round(p.total / 100).toLocaleString('zh-CN') : '—';
      return '<div class="trend-col' + (p.month === key ? ' on' : '') + '">' +
        '<span class="trend-val">' + val + '</span>' +
        '<span class="trend-bar" style="height:' + h + '%"></span>' +
        '<span class="trend-lab">' + esc(p.label) + '</span></div>';
    }).join('') + '</div>';
  }

  function topEntryHtml(e) {
    var meta = catMeta(e.category);
    return '<div class="top-entry"><span class="bubble" style="--c:' + meta.color + ';background:' + meta.color + '">' + icon(meta.icon) + '</span>' +
      '<span class="info"><b>' + esc(e.category) + (e.note ? ' · ' + esc(e.note) : '') + '</b>' +
      '<span>' + dateLabel(e.date) + ' · ' + esc(e.member) + '</span></span>' +
      '<span class="amt">' + C.formatMoney(e.amount_fen) + '</span></div>';
  }

  // ---------- 月份菜单 ----------
  function toggleMonthMenu() {
    var menu = $('#monthMenu');
    if (!menu.hidden) { menu.hidden = true; return; }
    var months = C.listMonths(state.expenses, currentMonth());
    if (months.indexOf(currentMonth()) === -1) months.unshift(currentMonth());
    var items = months.map(function (m) {
      return '<button type="button" data-month="' + m + '" class="' + (activeMonth() === m ? 'on' : '') + '">' + C.monthLabel(m) + '</button>';
    }).join('');
    var hasOther = state.expenses.some(function (e) { return C.monthKey(e.date) !== currentMonth(); });
    if (hasOther) items += '<button type="button" data-month="" class="' + (activeMonth() === '' ? 'on' : '') + '">全部月份</button>';
    menu.innerHTML = items;
    var rect = $('#monthPick').getBoundingClientRect();
    menu.hidden = false;
    var w = menu.offsetWidth;
    menu.style.top = Math.round(rect.bottom + 6) + 'px';
    menu.style.left = Math.max(12, Math.min(rect.left, window.innerWidth - w - 12)) + 'px';
  }

  function refresh() {
    renderSummary();
    if (ui.view === 'records') renderRecords();
    if (ui.view === 'stats') renderStats();
    if (addForm) addForm.renderChoices();
  }

  // ---------- 事件 ----------
  function wire() {
    addAmount = $('#addAmount'); addAmountErr = $('#addAmountErr');
    editAmount = $('#editAmount'); editAmountErr = $('#editAmountErr');

    $$('.tab, .nav-btn').forEach(function (b) {
      b.addEventListener('click', function () { setView(b.dataset.view); });
    });

    addAmount.addEventListener('input', function () {
      syncQuick();
      var r = C.parseAmountToFen(addAmount.value);
      addAmount.classList.toggle('invalid', addAmount.value.trim() !== '' && !r.ok);
      addAmountErr.textContent = addAmount.value.trim() === '' ? '' : (r.ok ? '' : r.error);
    });
    addAmount.addEventListener('keydown', function (e) { if (e.key === 'Enter') submitAdd(); });
    $('#addQuick').addEventListener('click', function (e) {
      var b = e.target.closest('[data-quick]'); if (!b) return;
      addAmount.value = String(b.dataset.quick);
      addAmount.dispatchEvent(new Event('input'));
      addAmountErr.textContent = '';
      addAmount.classList.remove('invalid');
    });
    $('#addFormHost').addEventListener('keydown', function (e) { if (e.key === 'Enter') submitAdd(); });

    // 账单页
    $('#prevMonth').addEventListener('click', function () { setMonthKeep(C.shiftMonth(activeMonth(), -1)); });
    $('#nextMonth').addEventListener('click', function () {
      var next = C.shiftMonth(activeMonth(), 1);
      if (next <= currentMonth()) setMonthKeep(next);
    });
    $('#monthPick').addEventListener('click', function (e) { e.stopPropagation(); toggleMonthMenu(); });
    $('#monthMenu').addEventListener('click', function (e) {
      var b = e.target.closest('[data-month]'); if (!b) return;
      setMonthKeep(b.dataset.month);
      $('#monthMenu').hidden = true;
    });
    document.addEventListener('click', function () { $('#monthMenu').hidden = true; });
    $('#searchInput').addEventListener('input', function () {
      ui.query = $('#searchInput').value;
      $('#clearSearch').hidden = !ui.query;
      renderRecords();
    });
    $('#clearSearch').addEventListener('click', function () {
      ui.query = ''; $('#searchInput').value = ''; renderRecords(); $('#searchInput').focus();
    });
    $('#memberFilter').addEventListener('click', function (e) {
      var b = e.target.closest('[data-fmember]'); if (!b) return;
      ui.member = b.dataset.fmember; renderRecords();
    });
    $('#categoryFilter').addEventListener('click', function (e) {
      var b = e.target.closest('[data-fcategory]'); if (!b) return;
      ui.category = b.dataset.fcategory; renderRecords();
    });
    $('#recordsList').addEventListener('click', function (e) {
      var goto = e.target.closest('[data-goto]');
      if (goto) { setView(goto.dataset.goto); return; }
      if (e.target.closest('#resetFilters')) {
        ui.query = ''; ui.member = ''; ui.category = ''; renderRecords(); return;
      }
      var rec = e.target.closest('[data-edit]');
      if (rec) openEdit(rec.dataset.edit);
    });

    // 统计页
    $('#statPrev').addEventListener('click', function () { setMonthKeep(C.shiftMonth(activeMonth(), -1)); });
    $('#statNext').addEventListener('click', function () {
      var next = C.shiftMonth(activeMonth(), 1);
      if (next <= currentMonth()) setMonthKeep(next);
    });

    // 弹层
    $('#sheetClose').addEventListener('click', closeEdit);
    $('#backdrop').addEventListener('click', function (e) { if (e.target === $('#backdrop')) closeEdit(); });
    $('#saveEdit').addEventListener('click', saveEdit);
    $('#deleteBtn').addEventListener('click', function () { $('#confirmRow').hidden = false; });
    $('#cancelDelete').addEventListener('click', function () { $('#confirmRow').hidden = true; });
    $('#confirmDelete').addEventListener('click', deleteCurrent);
    $('#editAmount').addEventListener('input', function () {
      var r = C.parseAmountToFen(editAmount.value);
      editAmount.classList.toggle('invalid', editAmount.value.trim() !== '' && !r.ok);
      editAmountErr.textContent = editAmount.value.trim() === '' ? '' : (r.ok ? '' : r.error);
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') { closeEdit(); $('#monthMenu').hidden = true; }
      if (e.key === 'Enter' && !$('#backdrop').hidden) saveEdit();
    });

    // 快捷保存：Ctrl/Cmd + Enter
    document.addEventListener('keydown', function (e) {
      if ((e.metaKey || e.ctrlKey) && e.key === 'Enter' && ui.view === 'add' && $('#backdrop').hidden) submitAdd();
    });
  }

  function setMonthKeep(m) {
    ui.month = m;
    $('#monthMenu').hidden = true;
    refresh();
  }

  function init() {
    state = loadState();
    ui.month = currentMonth();
    ui.lastMember = state.members[0] || '';
    ui.lastCategory = state.categories[0] || '';
    wire();
    renderAdd();
    var formHost = $('#addFormHost');
    var submit = document.createElement('div');
    submit.className = 'submit-row';
    submit.innerHTML = '<button class="btn primary" id="addSubmit" style="width:100%">' + icon('i-check') + ' 保存这笔开支</button>' +
      '<p class="hint">手机端可直接回车保存 · 桌面端 Ctrl/⌘ + Enter</p>';
    formHost.appendChild(submit);
    $('#addSubmit').addEventListener('click', submitAdd);
    setView('add');
    if (window.innerWidth >= 860) addAmount.focus();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
