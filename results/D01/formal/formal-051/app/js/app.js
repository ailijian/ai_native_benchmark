(function () {
  'use strict';

  var STORE_KEY = 'family-ledger-v1';
  var CATEGORY_META = {
    '餐饮': '🍜', '日用': '🧺', '交通': '🚌',
    '教育': '📚', '健康': '💊', '居住': '🏠', '其他': '🧾'
  };
  var CAT_COLORS = ['#e8734a', '#f2b134', '#5aa26f', '#4f8cc9', '#a86fc4', '#d9608c', '#7a6c5d', '#3fb3b0'];

  // ---------- 工具 ----------
  function $(id) { return document.getElementById(id); }
  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function fenToYuan(f) { return (f / 100).toFixed(2); }
  function fmtMoney(f) {
    var n = f / 100, s = n.toFixed(2), p = s.split('.');
    return p[0].replace(/\B(?=(\d{3})+(?!\d))/g, ',') + '.' + p[1];
  }
  function todayStr() {
    var d = new Date();
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }
  function parseDate(s) { var p = s.split('-').map(Number); return new Date(p[0], p[1] - 1, p[2]); }
  function dayLabel(s, refStr) {
    var d = parseDate(s), ref = parseDate(refStr || todayStr());
    var diff = Math.round((ref - d) / 86400000);
    if (diff === 0) return '今天';
    if (diff === 1) return '昨天';
    if (diff === 2) return '前天';
    var w = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'][d.getDay()];
    return (d.getMonth() + 1) + '月' + d.getDate() + '日 ' + w;
  }
  function monthOf(s) { return s.slice(0, 7); }
  function monthLabel(m) { var p = m.split('-'); return p[0] + '年' + Number(p[1]) + '月'; }
  function shiftMonth(m, k) {
    var p = m.split('-').map(Number), i = p[0] * 12 + (p[1] - 1) + k;
    return String(Math.floor(i / 12)).padStart(4, '0') + '-' + String(i % 12 + 1).padStart(2, '0');
  }

  // ---------- 状态 ----------
  var state = null;

  function loadState() {
    try {
      var raw = localStorage.getItem(STORE_KEY);
      if (raw) return JSON.parse(raw);
    } catch (e) { /* 损坏则重建 */ }
    return null;
  }
  function saveState() {
    try { localStorage.setItem(STORE_KEY, JSON.stringify(state)); }
    catch (e) { toast('保存失败：浏览器存储不可用'); }
  }
  function initState() {
    var s = loadState();
    if (s && Array.isArray(s.expenses)) {
      s.categories = s.categories || Object.keys(CATEGORY_META);
      s.members = s.members || [];
      return s;
    }
    var seed = window.SEED_DATA;
    return {
      business_date: seed.business_date,
      members: seed.members.slice(),
      categories: seed.categories.slice(),
      expenses: seed.expenses.map(function (e) { return Object.assign({}, e); })
    };
  }
  function bizToday() { return state.business_date || todayStr(); }
  function nextId() {
    var max = 0;
    state.expenses.forEach(function (e) {
      var n = parseInt(String(e.id).replace(/\D/g, ''), 10);
      if (!isNaN(n) && n > max) max = n;
    });
    return 'E' + String(max + 1).padStart(3, '0');
  }
  function syncMembers() {
    state.expenses.forEach(function (e) {
      if (state.members.indexOf(e.member) === -1) state.members.push(e.member);
    });
    state.categories.forEach(function (c) { if (!CATEGORY_META[c]) CATEGORY_META[c] = '🧾'; });
  }

  // ---------- Toast ----------
  var toastTimer = null;
  function toast(msg) {
    var t = $('toast');
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.classList.remove('show'); }, 2200);
  }

  // ---------- 校验 ----------
  function parseAmount(str) {
    var s = String(str).trim().replace(/。/g, '.').replace(/[，,\s￥¥]/g, '');
    if (!s) return { err: '请填写金额' };
    if (!/^\d{1,7}(\.\d{1,2})?$/.test(s)) return { err: '金额格式不对，最多两位小数，比如 36.50' };
    var fen = Math.round(parseFloat(s) * 100);
    if (fen <= 0) return { err: '金额要大于 0' };
    return { fen: fen };
  }
  function validate(v) {
    var out = { amount: {}, member: {}, date: {} };
    var a = parseAmount(v.amount);
    if (a.err) out.amount.err = a.err; else out.amount.fen = a.fen;

    var m = String(v.member || '').trim();
    if (!m) out.member.err = '请填写是谁花的';
    else if (m.length > 8) out.member.err = '成员名字最多 8 个字';
    else out.member.name = m;

    var d = String(v.date || '').trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(d) || isNaN(parseDate(d).getTime())) out.date.err = '请选择日期';
    else if (d > bizToday()) out.date.err = '还不能记未来的日期哦';
    else if (d < '2000-01-01') out.date.err = '日期太早了，请在 2000 年之后';
    else out.date.value = d;

    out.category = v.category || '';
    if (!out.category) out.categoryErr = '请选择一个类别';
    out.note = String(v.note || '').trim().slice(0, 20);
    return out;
  }

  // ---------- 记账表单 ----------
  var formCat = '';

  function renderChips(containerId, list, getActive, onPick, memberMode) {
    var box = $(containerId);
    box.innerHTML = '';
    list.forEach(function (name) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'chip' + (memberMode ? ' member' : '') + (getActive(name) ? ' active' : '');
      b.innerHTML = memberMode ? esc(name) : '<span class="ico">' + (CATEGORY_META[name] || '🧾') + '</span><span>' + esc(name) + '</span>';
      b.setAttribute('role', 'radio');
      b.setAttribute('aria-checked', getActive(name) ? 'true' : 'false');
      b.addEventListener('click', function () { onPick(name); });
      box.appendChild(b);
    });
  }

  function renderRecordForm(reset) {
    renderChips('cat-chips', state.categories, function (c) { return c === formCat; }, function (c) {
      formCat = c;
      renderRecordForm();
    });
    renderChips('member-chips', state.members, function (m) { return m === $('inp-member').value; }, function (m) {
      $('inp-member').value = m;
      renderRecordForm();
    }, true);
    var dl = $('member-list');
    dl.innerHTML = state.members.map(function (m) { return '<option value="' + esc(m) + '">'; }).join('');
    if (reset) {
      $('inp-date').value = bizToday();
      $('inp-date').max = bizToday();
    }
  }


  $('record-form').addEventListener('submit', function (ev) {
    ev.preventDefault();
    var v = {
      amount: $('inp-amount').value, category: formCat, member: $('inp-member').value,
      date: $('inp-date').value, note: $('inp-note').value
    };
    var r = readErrors(v);
    if (!r.ok) {
      if (r.amountErr) { $('err-amount').textContent = r.amountErr; $('inp-amount').focus(); }
      if (r.memberErr) $('err-member').textContent = r.memberErr;
      if (r.dateErr) $('err-date').textContent = r.dateErr;
      if (r.catErr) toast(r.catErr);
      return;
    }
    ['err-amount', 'err-member', 'err-date'].forEach(function (id) { $(id).textContent = ''; });

    var e = r.data;
    e.id = nextId();
    state.expenses.push(e);
    if (state.members.indexOf(e.member) === -1) state.members.push(e.member);
    saveState();
    toast('已记账：￥' + fmtMoney(e.amount_fen) + ' · ' + e.category);
    $('inp-amount').value = '';
    $('inp-note').value = '';
    $('inp-amount').focus();
    renderAll();
  });

  // 简化的校验+取数据（供新增与编辑共用）
  function readErrors(v, amountErrId, memberErrId, dateErrId, catBoxId) {
    var r = validate(v);
    var out = { ok: true, data: { date: r.date.value, member: r.member.name, category: r.category, amount_fen: r.amount.fen, note: r.note } };
    if (r.amount.err) { out.ok = false; out.amountErr = r.amount.err; }
    if (r.member.err) { out.ok = false; out.memberErr = r.member.err; }
    if (r.date.err) { out.ok = false; out.dateErr = r.date.err; }
    if (!v.category) { out.ok = false; out.catErr = '先选一个类别吧'; }
    return out;
  }

  // ---------- 最近/账单列表 ----------
  function sortedExpenses() {
    return state.expenses.slice().sort(function (a, b) {
      return a.date === b.date ? (a.id < b.id ? 1 : -1) : (a.date < b.date ? 1 : -1);
    });
  }
  function billItemHTML(e, showDate) {
    var mo = monthOf(e.date), bm = monthOf(bizToday());
    var dateText = showDate ? (mo === bm ? dayLabel(e.date, bizToday()) : e.date.slice(5).replace('-', '/')) : '';
    return '<button class="bill-item" type="button" data-edit="' + esc(e.id) + '">' +
      '<span class="bill-ico">' + (CATEGORY_META[e.category] || '🧾') + '</span>' +
      '<span class="bill-info"><span class="bill-cat">' + esc(e.note || e.category) + '</span>' +
      '<span class="bill-sub"><span class="tag">' + esc(e.category) + '</span><span class="tag">' + esc(e.member) + '</span>' +
      (dateText ? '<span>' + dateText + '</span>' : '') + '</span></span>' +
      '<span class="bill-amt">￥' + fmtMoney(e.amount_fen) + '</span>' +
      '<span class="bill-arrow">✎</span></button>';
  }

  function renderRecent() {
    var list = sortedExpenses().slice(0, 5);
    $('recent-list').innerHTML = list.length
      ? '<div class="bill-list">' + list.map(function (e) { return billItemHTML(e, true); }).join('') + '</div>'
      : '<div class="empty"><span class="big">🌱</span>还没有账单，记下第一笔吧</div>';
  }

  var billsMonth = 'all', billsKeyword = '';
  function renderBills() {
    var months = {};
    state.expenses.forEach(function (e) { months[monthOf(e.date)] = true; });
    var mKeys = Object.keys(months).sort().reverse();
    var sel = $('sel-month');
    var cur = sel.value || billsMonth;
    sel.innerHTML = '<option value="all">全部月份</option>' +
      mKeys.map(function (m) { return '<option value="' + m + '">' + monthLabel(m) + '</option>'; }).join('');
    sel.value = mKeys.indexOf(cur) >= 0 || cur === 'all' ? cur : 'all';

    var kw = billsKeyword.trim().toLowerCase();
    var list = sortedExpenses().filter(function (e) {
      if (billsMonth !== 'all' && monthOf(e.date) !== billsMonth) return false;
      if (!kw) return true;
      return (e.note + ' ' + e.member + ' ' + e.category + ' ' + fenToYuan(e.amount_fen) + ' ' + e.date)
        .toLowerCase().indexOf(kw) >= 0;
    });
    $('bills-count').textContent = '共 ' + state.expenses.length + ' 笔' + (kw || billsMonth !== 'all' ? '，筛出 ' + list.length + ' 笔' : '');

    if (!list.length) {
      $('bills-list').innerHTML = '<div class="empty"><span class="big">🔍</span>' +
        (state.expenses.length ? '没有符合条件的账单，换个关键词或月份试试' : '还没有账单，先去记一笔吧') + '</div>';
      return;
    }
    var groups = [], byDay = {};
    list.forEach(function (e) {
      if (!byDay[e.date]) { byDay[e.date] = []; groups.push(e.date); }
      byDay[e.date].push(e);
    });
    $('bills-list').innerHTML = groups.map(function (d) {
      var sum = byDay[d].reduce(function (s, e) { return s + e.amount_fen; }, 0);
      return '<div class="day-group"><div class="day-head"><span>' + dayLabel(d, bizToday()) + '</span>' +
        '<span>支出 <b>￥' + fmtMoney(sum) + '</b></span></div>' +
        '<div class="bill-list">' + byDay[d].map(function (e) { return billItemHTML(e, false); }).join('') + '</div></div>';
    }).join('');
  }

  // ---------- 月报 ----------
  var reportMonth = '';
  function monthData(m) {
    return state.expenses.filter(function (e) { return monthOf(e.date) === m; });
  }
  function sumBy(list, key) {
    var map = {};
    list.forEach(function (e) { map[e[key]] = (map[e[key]] || 0) + e.amount_fen; });
    return Object.keys(map).map(function (k) { return { name: k, fen: map[k] }; })
      .sort(function (a, b) { return b.fen - a.fen; });
  }

  function renderDonut(total, byCat) {
    var svg = $('donut');
    if (!total) { svg.innerHTML = ''; return; }
    var cx = 60, cy = 60, r = 44, C = 2 * Math.PI * r, acc = 0, html = '';
    html += '<circle cx="' + cx + '" cy="' + cy + '" r="' + r + '" fill="none" stroke="#f1ece3" stroke-width="14"/>';
    byCat.forEach(function (c, i) {
      var frac = c.fen / total, len = frac * C;
      var color = CAT_COLORS[i % CAT_COLORS.length];
      html += '<circle cx="' + cx + '" cy="' + cy + '" r="' + r + '" fill="none" stroke="' + color + '" stroke-width="14"' +
        ' stroke-dasharray="' + len + ' ' + (C - len) + '" stroke-dashoffset="' + (-acc) + '"' +
        ' transform="rotate(-90 ' + cx + ' ' + cy + ')" stroke-linecap="butt"/>';
      acc += len;
    });
    svg.innerHTML = html;
  }

  function minDataMonth() {
    if (!state.expenses.length) return monthOf(bizToday());
    return monthOf(state.expenses.reduce(function (a, e) { return a.date < e.date ? a : e; }).date);
  }
  function renderReport() {
    var m = reportMonth;
    $('report-title').textContent = monthLabel(m);
    $('prev-month').disabled = m <= minDataMonth();
    $('next-month').disabled = m >= monthOf(bizToday());

    var list = monthData(m);
    var total = list.reduce(function (s, e) { return s + e.amount_fen; }, 0);
    $('report-total').textContent = '￥' + fmtMoney(total);

    if (!list.length) {
      $('report-meta').innerHTML = '';
      $('report-compare').textContent = '';
      $('cat-legend').innerHTML = '<div class="empty">这个月还没有账单</div>';
      $('member-stats').innerHTML = '<div class="empty">暂无数据</div>';
      $('trend-chart').innerHTML = '';
      $('donut').innerHTML = '';
      renderTrend();
      return;
    }
    var days = Number(m.slice(5)) , y = Number(m.slice(0,4));
    var isCur = m === monthOf(bizToday());
    var dayCount = isCur ? Number(bizToday().slice(8)) : new Date(y, days, 0).getDate();
    var byCat = sumBy(list, 'category'), byMem = sumBy(list, 'member');
    $('report-meta').innerHTML = '<span>' + list.length + ' 笔</span><span>日均 ￥' +
      fmtMoney(Math.round(total / Math.max(dayCount, 1))) + '</span><span>最大一笔 ￥' +
      fmtMoney(Math.max.apply(null, list.map(function (e) { return e.amount_fen; }))) + '</span>';

    var prev = monthData(shiftMonth(m, -1));
    var prevTotal = prev.reduce(function (s, e) { return s + e.amount_fen; }, 0);
    var cmp = $('report-compare');
    if (prevTotal > 0) {
      var diff = total - prevTotal, pct = Math.round(Math.abs(diff) / prevTotal * 100);
      cmp.textContent = diff === 0 ? '与上月（￥' + fmtMoney(prevTotal) + '）基本持平'
        : (diff > 0 ? '比上月多花 ￥' + fmtMoney(diff) + '（+' + pct + '%）'
          : '比上月少花 ￥' + fmtMoney(-diff) + '（−' + pct + '%）');
    } else cmp.textContent = prev.length ? '' : '上月没有账单，无法对比';

    renderDonut(total, byCat);
    $('cat-legend').innerHTML = byCat.map(function (c, i) {
      var color = CAT_COLORS[i % CAT_COLORS.length], pct = Math.round(c.fen / total * 100);
      return '<div class="legend-item"><span class="dot" style="background:' + color + '"></span>' +
        '<span class="legend-name">' + (CATEGORY_META[c.name] || '🧾') + ' ' + esc(c.name) + '</span>' +
        '<span class="legend-bar"><i style="width:' + pct + '%;background:' + color + '"></i></span>' +
        '<span class="legend-val"><b>￥' + fmtMoney(c.fen) + '</b> · ' + pct + '%</span></div>';
    }).join('');

    var maxMem = byMem[0].fen;
    $('member-stats').innerHTML = byMem.map(function (mm) {
      var pct = Math.round(mm.fen / total * 100);
      var cnt = list.filter(function (e) { return e.member === mm.name; }).length;
      return '<div class="mstat"><div class="mstat-head"><span>' + esc(mm.name) +
        '<span class="sub">' + cnt + ' 笔</span></span><span>￥' + fmtMoney(mm.fen) + ' · ' + pct + '%</span></div>' +
        '<div class="mstat-bar"><i style="width:' + Math.max(Math.round(mm.fen / maxMem * 100), 3) + '%"></i></div></div>';
    }).join('');

    renderTrend();
  }

  function renderTrend() {
    var months = [], cur = monthOf(bizToday());
    for (var i = 5; i >= 0; i--) months.push(shiftMonth(cur, -i));
    var minMonth = state.expenses.length ? monthOf(state.expenses.reduce(function (a, e) { return a.date < e.date ? a : e; }).date) : cur;
    if (months[0] < minMonth) { var extra = []; for (var j = 0; j < 6; j++) extra.push(shiftMonth(minMonth, j)); months = extra; }
    var totals = months.map(function (m) {
      return monthData(m).reduce(function (s, e) { return s + e.amount_fen; }, 0);
    });
    var max = Math.max.apply(null, totals.concat(1));
    $('trend-chart').innerHTML = months.map(function (m, i) {
      var h = totals[i] > 0 ? Math.max(Math.round(totals[i] / max * 100), 4) : 2;
      var isCur = m === reportMonth;
      var label = Number(m.slice(5)) + '月';
      var val = totals[i] > 0 ? (totals[i] >= 10000000 ? (totals[i] / 100000).toFixed(1) + 'k' : fmtMoney(totals[i])) : '';
      return '<div class="trend-col"><span class="trend-val">' + val + '</span>' +
        '<div class="trend-bar' + (isCur ? ' cur' : '') + '" style="height:' + h + '%"></div>' +
        '<span class="trend-mon' + (isCur ? ' cur' : '') + '">' + label + '</span></div>';
    }).join('');
  }

  // ---------- 编辑弹层 ----------
  var editingId = null, editCat = '';
  function openEdit(id) {
    var e = state.expenses.find(function (x) { return x.id === id; });
    if (!e) return;
    editingId = id; editCat = e.category;
    $('edit-amount').value = fenToYuan(e.amount_fen);
    $('edit-member').value = e.member;
    $('edit-date').value = e.date;
    $('edit-date').max = bizToday();
    $('edit-note').value = e.note || '';
    ['edit-err-amount', 'edit-err-member', 'edit-err-date'].forEach(function (i) { $(i).textContent = ''; });
    renderEditChips();
    $('edit-modal').hidden = false;
    document.body.style.overflow = 'hidden';
  }
  function renderEditChips() {
    renderChips('edit-cat-chips', state.categories, function (c) { return c === editCat; }, function (c) {
      editCat = c; renderEditChips();
    });
  }
  function closeModal(id) {
    $(id).hidden = true;
    document.body.style.overflow = '';
  }

  $('edit-form').addEventListener('submit', function (ev) {
    ev.preventDefault();
    var v = {
      amount: $('edit-amount').value, category: editCat, member: $('edit-member').value,
      date: $('edit-date').value, note: $('edit-note').value
    };
    var r = readErrors(v);
    $('edit-err-amount').textContent = r.amountErr || '';
    $('edit-err-member').textContent = r.memberErr || '';
    $('edit-err-date').textContent = r.dateErr || '';
    if (!r.ok) {
      if (r.catErr) toast(r.catErr);
      return;
    }
    var e = state.expenses.find(function (x) { return x.id === editingId; });
    if (e) {
      Object.assign(e, r.data);
      if (state.members.indexOf(e.member) === -1) state.members.push(e.member);
      saveState();
      toast('已更新这笔账单');
      renderAll();
    }
    closeModal('edit-modal');
  });

  var confirmAction = null;
  function askConfirm(text, fn) {
    $('confirm-text').textContent = text;
    confirmAction = fn;
    $('confirm-modal').hidden = false;
  }
  $('confirm-ok').addEventListener('click', function () {
    closeModal('confirm-modal');
    if (confirmAction) { confirmAction(); confirmAction = null; }
  });

  $('btn-delete').addEventListener('click', function () {
    var id = editingId;
    askConfirm('确定删除这笔 ￥' + (function () {
      var e = state.expenses.find(function (x) { return x.id === id; });
      return e ? fmtMoney(e.amount_fen) : '';
    })() + ' 的账单吗？', function () {
      state.expenses = state.expenses.filter(function (x) { return x.id !== id; });
      saveState();
      closeModal('edit-modal');
      toast('已删除');
      renderAll();
    });
  });

  // ---------- 导航 ----------
  function switchTab(name) {
    ['record', 'report', 'bills'].forEach(function (t) {
      $('page-' + t).hidden = t !== name;
    });
    document.querySelectorAll('.tab').forEach(function (b) {
      var on = b.dataset.tab === name;
      b.classList.toggle('active', on);
      b.setAttribute('aria-selected', on ? 'true' : 'false');
    });
    if (name === 'report') { reportMonth = monthOf(bizToday()); renderReport(); }
    window.scrollTo(0, 0);
  }
  document.querySelectorAll('.tab, [data-goto]').forEach(function (b) {
    b.addEventListener('click', function () { switchTab(b.dataset.tab || b.dataset.goto); });
  });

  $('prev-month').addEventListener('click', function () {
    if (reportMonth > minDataMonth()) { reportMonth = shiftMonth(reportMonth, -1); renderReport(); }
  });
  $('next-month').addEventListener('click', function () {
    if (reportMonth < monthOf(bizToday())) { reportMonth = shiftMonth(reportMonth, 1); renderReport(); }
  });

  $('inp-search').addEventListener('input', function () { billsKeyword = this.value; renderBills(); });
  $('sel-month').addEventListener('change', function () { billsMonth = this.value; renderBills(); });

  document.addEventListener('click', function (ev) {
    var item = ev.target.closest('[data-edit]');
    if (item) openEdit(item.dataset.edit);
    var closer = ev.target.closest('.modal [data-close]');
    if (closer) { closeModal('edit-modal'); closeModal('confirm-modal'); }
  });
  document.addEventListener('keydown', function (ev) {
    if (ev.key === 'Escape') { closeModal('edit-modal'); closeModal('confirm-modal'); }
  });

  // ---------- 渲染 ----------
  function renderAll() {
    syncMembers();
    var d = parseDate(bizToday());
    $('today-label').textContent = d.getFullYear() + '年' + (d.getMonth() + 1) + '月' + d.getDate() + '日';
    renderRecordForm(true);
    renderRecent();
    renderBills();
    if (!$('page-report').hidden) renderReport();
  }

  try { localStorage.getItem('__probe'); } catch (e) {
    setTimeout(function () { toast('当前浏览器禁用了本地存储，账单可能无法保存'); }, 600);
  }
  state = initState();
  reportMonth = monthOf(bizToday());
  renderAll();
})();
