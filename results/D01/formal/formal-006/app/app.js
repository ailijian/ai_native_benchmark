(function () {
  'use strict';
  var SEED = window.SEED;
  var BIZ = SEED.business_date;
  var CUR_MONTH = BIZ.slice(0, 7);
  var STORE_KEY = 'family-ledger-v1';

  var CAT_STYLE = {
    '餐饮': { c: '#e8930c', icon: '<path d="M5 9h11v5.5a5.5 5.5 0 0 1-5.5 5.5h0A5.5 5.5 0 0 1 5 14.5V9z"/><path d="M16 10.2h1.4a2.4 2.4 0 0 1 0 4.8H16"/><path d="M7.6 3.2c.7.7 1.4.7 2.1 0"/><path d="M11.9 3.2c.7.7 1.4.7 2.1 0"/>' },
    '日用': { c: '#3d7ff0', icon: '<path d="M5.8 8.5h12.4l.7 10.8a1.2 1.2 0 0 1-1.2 1.3H6.3a1.2 1.2 0 0 1-1.2-1.3L5.8 8.5z"/><path d="M9 10.5V7.2a3 3 0 0 1 6 0v3.3"/>' },
    '交通': { c: '#8a5cf6', icon: '<rect x="5" y="4" width="14" height="12" rx="2.5"/><path d="M5 10h14"/><circle cx="8.5" cy="13.2" r="1"/><circle cx="15.5" cy="13.2" r="1"/><path d="M7.5 16v2.5"/><path d="M16.5 16v2.5"/>' },
    '教育': { c: '#ec5f9e', icon: '<path d="M12 6.6C10 5.1 7 4.9 4.5 5.9v12.9c2.5-1 5.5-.8 7.5.7 2-1.5 5-1.7 7.5-.7V5.9C17 4.9 14 5.1 12 6.6z"/><path d="M12 6.6v12.9"/>' },
    '健康': { c: '#e0533f', icon: '<path d="M12 20.3C7.2 16.9 4 13.6 4 10 4 7.2 6.1 5.1 8.7 5.1c1.3 0 2.5.6 3.3 1.6.8-1 2-1.6 3.3-1.6 2.6 0 4.7 2.1 4.7 4.9 0 3.6-3.2 6.9-8 10.3z"/>' },
    '居住': { c: '#18a999', icon: '<path d="M4.5 11 12 4.5l7.5 6.5"/><path d="M6.7 9.6v9.9h10.6V9.6"/><path d="M10.3 19.5v-4.7h3.4v4.7"/>' }
  };
  var FALLBACK_CAT = { c: '#7c8b86', icon: '<circle cx="12" cy="12" r="7"/>' };
  var MEMBER_COLORS = ['#0ea5e9', '#f97316', '#65a30d', '#a855f7', '#e11d48', '#0d9488', '#ca8a04'];
  var WD = ['日', '一', '二', '三', '四', '五', '六'];

  function load() {
    try {
      var raw = localStorage.getItem(STORE_KEY);
      if (raw) {
        var s = JSON.parse(raw);
        if (s && Array.isArray(s.expenses) && Array.isArray(s.members) && Array.isArray(s.categories)) return s;
      }
    } catch (e) { }
    return null;
  }
  function fresh() {
    return {
      members: SEED.members.slice(),
      categories: SEED.categories.slice(),
      expenses: SEED.expenses.map(function (e) { return { id: e.id, date: e.date, member: e.member, category: e.category, amount_fen: e.amount_fen, note: e.note }; })
    };
  }
  var state = load() || fresh();
  var storeWarned = false;
  function persist() {
    try { localStorage.setItem(STORE_KEY, JSON.stringify(state)); }
    catch (err) {
      if (!storeWarned) { storeWarned = true; setTimeout(function () { toast('本机存储不可用，本次修改可能不会被保存'); }, 0); }
    }
  }

  var idSeq = 1;
  function uid() { return 'N' + Date.now().toString(36) + (idSeq++); }

  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; });
  }
  function fmtFen(f) {
    var s = f < 0 ? '-' : ''; f = Math.abs(f);
    var y = String(Math.floor(f / 100)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    return s + y + '.' + String(f % 100).padStart(2, '0');
  }
  function yuan(f) { return '¥' + fmtFen(f); }
  function monthLabel(mk) { return mk.slice(0, 4) + '年' + Number(mk.slice(5, 7)) + '月'; }
  function shiftMonth(mk, d) {
    var y = +mk.slice(0, 4), m = +mk.slice(5, 7) + d;
    if (m < 1) { m = 12; y--; } if (m > 12) { m = 1; y++; }
    return y + '-' + String(m).padStart(2, '0');
  }
  function daysInMonth(mk) { return new Date(+mk.slice(0, 4), +mk.slice(5, 7), 0).getDate(); }
  function weekdayOf(ds) { return WD[new Date(+ds.slice(0, 4), +ds.slice(5, 7), +ds.slice(8, 10)).getDay()]; }
  function sum(arr) { return arr.reduce(function (a, e) { return a + e.amount_fen; }, 0); }
  function monthExp(mk) { return state.expenses.filter(function (e) { return e.date.slice(0, 7) === mk; }); }
  function catStyle(c) { return CAT_STYLE[c] || FALLBACK_CAT; }
  function memberColor(name) {
    var i = state.members.indexOf(name);
    return MEMBER_COLORS[(i < 0 ? 0 : i) % MEMBER_COLORS.length];
  }
  function svgIcon(inner, size) {
    return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"' + (size ? ' width="' + size + '" height="' + size + '"' : '') + '>' + inner + '</svg>';
  }

  var route = 'report';
  var reportMonth = CUR_MONTH;
  var ledgerMonth = CUR_MONTH;
  var filters = { q: '', category: '', member: '' };

  function monthNavHTML(prefix, mk) {
    var back = mk !== CUR_MONTH ? '<button class="m-today" data-nav="' + prefix + 'today">回到本月</button>' : '<span></span>';
    return '<div class="month-nav"><button class="m-btn" data-nav="' + prefix + 'prev" aria-label="上一月">‹</button>' +
      '<div class="m-title">' + monthLabel(mk) + (mk === CUR_MONTH ? ' <span style="font-size:12px;color:var(--sub);font-weight:500">本月</span>' : '') + '</div>' +
      '<span style="display:flex;align-items:center;gap:8px">' + back +
      '<button class="m-btn" data-nav="' + prefix + 'next" aria-label="下一月">›</button></span></div>';
  }

  function renderApp() {
    var view = document.getElementById('view');
    view.innerHTML = route === 'report' ? reportHTML() : ledgerHTML();
    document.querySelectorAll('[data-route]').forEach(function (b) { b.classList.toggle('active', b.getAttribute('data-route') === route); });
    var st = document.getElementById('side-total');
    if (st) st.innerHTML = '<div class="st-label">' + monthLabel(CUR_MONTH) + '支出</div><div class="st-amount num">' + yuan(sum(monthExp(CUR_MONTH))) + '</div>';
    if (route === 'ledger') bindLedger();
  }

  /* ================= 报表 ================= */
  function reportHTML() {
    var es = monthExp(reportMonth);
    var html = monthNavHTML('r', reportMonth);
    if (!es.length) {
      return html + '<div class="card empty"><div class="e-title">' + monthLabel(reportMonth) + '还没有记录</div><div>点击下方“+ 记一笔”，三十秒记完一条账单</div>' +
        '<button class="e-btn" data-action="open-add">去记一笔</button></div>';
    }
    var total = sum(es);
    var prevTotal = sum(monthExp(shiftMonth(reportMonth, -1)));
    var days = reportMonth === CUR_MONTH ? +BIZ.slice(8, 10) : daysInMonth(reportMonth);
    var avg = Math.round(total / Math.max(1, days));
    var delta = '';
    if (prevTotal > 0) {
      var pct = (total - prevTotal) / prevTotal * 100;
      delta = '比上月' + (pct >= 0 ? '+' : '-') + Math.abs(pct).toFixed(1) + '%';
    } else {
      delta = '上月无支出';
    }
    html += '<div class="hero"><div class="h-label">' + monthLabel(reportMonth) + '总支出</div>' +
      '<div class="h-amount num"><small>¥</small>' + fmtFen(total) + '</div>' +
      '<div class="h-sub"><span>共 ' + es.length + ' 笔</span><span>日均 ¥' + fmtFen(avg) + '</span><span class="pill-delta">' + delta + '</span></div></div>';

    /* 分类构成：环形图 + 图例 */
    var byCat = {};
    es.forEach(function (e) { byCat[e.category] = (byCat[e.category] || 0) + e.amount_fen; });
    var cats = Object.keys(byCat).sort(function (a, b) { return byCat[b] - byCat[a]; });
    var maxCat = byCat[cats[0]];
    var R = 56, C = 2 * Math.PI * R, acc = 0;
    var segs = cats.map(function (c) {
      var frac = byCat[c] / total, len = frac * C;
      var seg = '<circle cx="74" cy="74" r="' + R + '" fill="none" stroke="' + catStyle(c).c + '" stroke-width="18" stroke-dasharray="' + (len - 2 > 0 ? len - 2 : 0.5) + ' ' + (C - len + 2) + '" stroke-dashoffset="' + (-acc) + '"/>';
      acc += len;
      return seg;
    }).join('');
    var legend = cats.map(function (c) {
      var v = byCat[c], p = (v / total * 100).toFixed(1);
      var s = catStyle(c);
      return '<div class="lg-row"><span class="lg-ico" style="color:' + s.c + ';background:' + s.c + '1a">' + svgIcon(s.icon) + '</span>' +
        '<span class="lg-name">' + esc(c) + '</span>' +
        '<span class="lg-bar"><i style="width:' + (v / maxCat * 100).toFixed(1) + '%;background:' + s.c + '"></i></span>' +
        '<span class="lg-val num"><b>' + yuan(v) + '</b><span>' + p + '%</span></span></div>';
    }).join('');
    html += '<div class="card"><h3>钱花在哪里<span class="hint">按分类</span></h3><div class="donut-wrap">' +
      '<div class="donut"><svg width="148" height="148" viewBox="0 0 148 148">' +
      '<circle cx="74" cy="74" r="56" fill="none" stroke="#f0efe9" stroke-width="18"/>' + segs + '</svg>' +
      '<div class="d-center"><span class="dc-label">总支出</span><span class="dc-amount num">' + yuan(total) + '</span></div></div>' +
      '<div class="legend">' + legend + '</div></div></div>';

    /* 家庭成员 */
    var byMem = {};
    es.forEach(function (e) { if (!byMem[e.member]) byMem[e.member] = { t: 0, n: 0 }; byMem[e.member].t += e.amount_fen; byMem[e.member].n++; });
    var mems = Object.keys(byMem).sort(function (a, b) { return byMem[b].t - byMem[a].t; });
    var maxMem = byMem[mems[0]].t;
    var memHTML = mems.map(function (m) {
      var d = byMem[m], col = memberColor(m);
      return '<div class="mem-row"><span class="avatar" style="background:' + col + '">' + esc(m.charAt(0)) + '</span>' +
        '<div class="mem-info"><div class="mem-top"><b>' + esc(m) + '</b></div>' +
        '<div class="mem-bar"><i style="width:' + (d.t / maxMem * 100).toFixed(1) + '%;background:' + col + '"></i></div></div>' +
        '<div class="mem-val num"><b>' + yuan(d.t) + '</b><span>' + d.n + '笔 · ' + (d.t / total * 100).toFixed(1) + '%</span></div></div>';
    }).join('');
    html += '<div class="card"><h3>谁花得多<span class="hint">按成员</span></h3>' + memHTML + '</div>';

    /* 近 7 日趋势（仅本月） */
    if (reportMonth === CUR_MONTH) {
      var daysArr = [];
      for (var i = 6; i >= 0; i--) {
        var dt = new Date(+BIZ.slice(0, 4), +BIZ.slice(5, 7) - 1, +BIZ.slice(8, 10) - i);
        var key = dt.getFullYear() + '-' + String(dt.getMonth() + 1).padStart(2, '0') + '-' + String(dt.getDate()).padStart(2, '0');
        daysArr.push({ key: key, label: (dt.getMonth() + 1) + '/' + dt.getDate(), amt: sum(monthExp(key.slice(0, 7)).filter(function (e) { return e.date === key; })) });
      }
      var maxDay = Math.max.apply(null, daysArr.map(function (d) { return d.amt; }));
      var bars = daysArr.map(function (d, idx) {
        var h = d.amt > 0 && maxDay > 0 ? Math.max(6, Math.round(d.amt / maxDay * 58)) : 3;
        return '<div class="sp-col" title="' + d.label + ' 支出 ' + yuan(d.amt) + '">' +
          '<span class="sp-val num">' + (d.amt > 0 ? Math.round(d.amt / 100) : '') + '</span>' +
          '<div class="sp-bar' + (d.amt > 0 ? ' hot' : '') + '" style="height:' + h + 'px"></div>' +
          '<span class="sp-day' + (idx === 6 ? ' today' : '') + '">' + d.label + '</span></div>';
      }).join('');
      html += '<div class="card"><h3>近 7 日<span class="hint">单位：元</span></h3><div class="spark">' + bars + '</div></div>';
    }
    return html;
  }

  /* ================= 账单 ================= */
  function filteredLedger() {
    var q = filters.q.trim().toLowerCase();
    return monthExp(ledgerMonth).filter(function (e) {
      if (filters.category && e.category !== filters.category) return false;
      if (filters.member && e.member !== filters.member) return false;
      if (q) {
        var hay = (e.note + ' ' + e.category + ' ' + e.member).toLowerCase();
        if (hay.indexOf(q) < 0) return false;
      }
      return true;
    }).sort(function (a, b) { return a.date < b.date ? 1 : a.date > b.date ? -1 : (a.id < b.id ? 1 : -1); });
  }

  function ledgerHTML() {
    var html = monthNavHTML('l', ledgerMonth);
    var catChips = '<button class="chip' + (filters.category === '' ? ' active' : '') + '" data-fcat="">全部类别</button>' +
      state.categories.map(function (c) {
        return '<button class="chip' + (filters.category === c ? ' active' : '') + '" data-fcat="' + esc(c) + '">' + esc(c) + '</button>';
      }).join('');
    var memOpts = '<option value="">全部成员</option>' + state.members.map(function (m) {
      return '<option value="' + esc(m) + '"' + (filters.member === m ? ' selected' : '') + '>' + esc(m) + '</option>';
    }).join('');
    html += '<div class="tools">' +
      '<div class="search-box">' + svgIcon('<circle cx="11" cy="11" r="6.5"/><path d="m20 20-3.8-3.8"/>') +
      '<input id="q" type="text" placeholder="搜索备注、类别或成员" autocomplete="off"></div>' +
      '<div class="chip-row" id="cat-chips">' + catChips + '</div>' +
      '<div class="selects"><label class="mini-select">成员<select id="f-member">' + memOpts + '</select></label></div>' +
      '</div><div id="ledger-list"></div>';
    return html;
  }

  function ledgerListHTML() {
    var list = filteredLedger();
    var head = '<div class="result-sum"><span>共 ' + list.length + ' 笔</span><span class="num">合计 ' + yuan(sum(list)) + '</span></div>';
    if (!list.length) {
      var hasAny = monthExp(ledgerMonth).length > 0;
      return head + '<div class="card empty"><div class="e-title">' + (hasAny ? '没有符合条件的记录' : monthLabel(ledgerMonth) + '还没有账单') + '</div>' +
        '<div>' + (hasAny ? '试试更换关键词或筛选条件' : '点击下方“+”开始记录') + '</div>' +
        (hasAny ? '<button class="e-btn" data-action="clear-filters" style="background:#e8e6df;color:var(--ink)">清空筛选</button>' : '<button class="e-btn" data-action="open-add">去记一笔</button>') + '</div>';
    }
    var groups = [], map = {};
    list.forEach(function (e) {
      if (!map[e.date]) { map[e.date] = []; groups.push(e.date); }
      map[e.date].push(e);
    });
    return head + groups.map(function (d) {
      var items = map[d].map(function (e) {
        var s = catStyle(e.category);
        return '<button class="tx" data-edit="' + esc(e.id) + '">' +
          '<span class="tx-ico" style="color:' + s.c + ';background:' + s.c + '1a">' + svgIcon(s.icon) + '</span>' +
          '<span class="tx-body"><span class="tx-title">' + esc(e.note || e.category) + '</span>' +
          '<span class="tx-meta"><span class="tx-tag">' + esc(e.category) + '</span><span>' + esc(e.member) + '</span></span></span>' +
          '<span class="tx-amt num">' + yuan(e.amount_fen) + '</span></button>';
      }).join('');
      var daySum = sum(map[d]);
      return '<div class="day-group"><div class="day-head"><span><span class="dh-date">' + Number(d.slice(5, 7)) + '月' + Number(d.slice(8, 10)) + '日</span><span class="dh-wd">周' + weekdayOf(d) + '</span></span><span class="dh-sum num">' + yuan(daySum) + '</span></div>' + items + '</div>';
    }).join('');
  }

  function bindLedger() {
    var q = document.getElementById('q');
    if (q) {
      q.value = filters.q;
      q.addEventListener('input', function () { filters.q = q.value; updateLedgerList(); });
    }
    updateLedgerList();
  }
  function updateLedgerList() {
    var box = document.getElementById('ledger-list');
    if (box) box.innerHTML = ledgerListHTML();
    var chips = document.getElementById('cat-chips');
    if (chips) {
      chips.querySelectorAll('.chip').forEach(function (c) { c.classList.toggle('active', (c.getAttribute('data-fcat') || '') === filters.category); });
    }
  }

  /* ================= 记账弹窗 ================= */
  function fenToStr(f) {
    var y = Math.floor(f / 100), c = f % 100;
    return c ? y + '.' + String(c).padStart(2, '0') : String(y);
  }
  function strToFen(s) {
    if (!s) return NaN;
    var p = s.split('.');
    var y = parseInt(p[0] || '0', 10);
    var c = p[1] ? parseInt((p[1] + '00').slice(0, 2), 10) : 0;
    return y * 100 + c;
  }
  function dispAmt(s) {
    if (!s) return '0';
    var p = s.split('.');
    var int = p[0].replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    return s.indexOf('.') >= 0 ? int + '.' + p[1] : int;
  }

  function openEntry(exp) {
    var editing = !!exp;
    var selCat = editing ? exp.category : '';
    var selMem = editing ? exp.member : '';
    var amtStr = editing ? fenToStr(exp.amount_fen) : '';
    var root = document.getElementById('modal-root');

    root.innerHTML =
      '<div class="mask" id="mask"><div class="sheet" id="sheet">' +
      '<div class="sheet-head"><span class="s-title">' + (editing ? '编辑账单' : '记一笔') + '</span><span style="display:flex;align-items:center;gap:6px">' +
      (editing ? '<button class="s-del" id="btn-del">删除</button>' : '') +
      '<button class="s-close" id="btn-close">✕</button></span></div>' +
      '<div class="sheet-body">' +
      '<div class="amount-card" id="amt-card"><div class="amount-line"><span class="cur">¥</span><span class="val num" id="amt-val">' + dispAmt(amtStr) + '</span><span class="caret"></span></div><div class="err-line" id="amt-err"></div></div>' +
      '<div class="field"><div class="f-label">类别</div><div class="f-chips" id="m-cats"></div></div>' +
      '<div class="field"><div class="f-label">家庭成员</div><div class="f-chips" id="m-mems"></div>' +
      '<div class="new-member" id="new-member" hidden><input id="nm-input" maxlength="8" placeholder="成员昵称，最多 8 个字"><button id="nm-ok">添加</button></div></div>' +
      '<div class="two-col"><div class="field"><div class="f-label">日期</div><input type="date" class="date-input" id="f-date" value="' + (editing ? exp.date : BIZ) + '" max="' + BIZ + '"></div>' +
      '<div class="field" style="flex:2.2"><div class="f-label">备注（可选）</div><input class="txt-input" id="f-note" maxlength="30" placeholder="如：早餐、加油" value="' + (editing ? esc(exp.note) : '') + '"></div></div>' +
      '</div>' +
      '<div class="keypad" id="keypad"></div>' +
      '</div></div>';

    var sheet = root.querySelector('#sheet');
    var valEl = root.querySelector('#amt-val');
    var errEl = root.querySelector('#amt-err');
    var addNew = false, delArmed = false, delTimer = null;

    function setErr(msg) {
      errEl.textContent = msg || '';
      if (msg) {
        var card = root.querySelector('#amt-card');
        card.classList.remove('shake'); void card.offsetWidth; card.classList.add('shake');
      }
    }
    function renderAmt() { valEl.textContent = dispAmt(amtStr); }

    function buildCats() {
      root.querySelector('#m-cats').innerHTML = state.categories.map(function (c) {
        var s = catStyle(c), on = selCat === c;
        return '<button class="f-chip' + (on ? ' active' : '') + '" data-cat="' + esc(c) + '" style="color:' + (on ? s.c : '') + ';background:' + (on ? s.c + '14' : '') + '">' + svgIcon(s.icon) + esc(c) + '</button>';
      }).join('');
    }
    function buildMems() {
      root.querySelector('#m-mems').innerHTML = state.members.map(function (m) {
        var on = selMem === m, col = memberColor(m);
        return '<button class="f-chip' + (on ? ' active' : '') + '" data-mem="' + esc(m) + '" style="color:' + (on ? col : '') + ';background:' + (on ? col + '14' : '') + '"><span style="width:8px;height:8px;border-radius:50%;background:' + col + ';display:inline-block"></span>' + esc(m) + '</button>';
      }).join('') + '<button class="f-chip add-member" data-mem-add>＋ 新成员</button>';
    }
    buildCats(); buildMems();

    var keys = [[7, 8, 9, 'del'], [4, 5, 6, '.'], [1, 2, 3, 'save'], ['00', 0]];
    root.querySelector('#keypad').innerHTML = keys.map(function (row) {
      return row.map(function (k) {
        if (k === 'del') return '<button class="key k-del" data-key="del">⌫</button>';
        if (k === 'save') return '<button class="key k-save" data-key="save" style="grid-area:3/4/5/5">' + (editing ? '更新' : '保存') + '</button>';
        if (k === '00') return '<button class="key" data-key="00" style="grid-area:4/1/5/2">00</button>';
        if (k === 0) return '<button class="key" data-key="0" style="grid-area:4/2/5/4">0</button>';
        if (k === '.') return '<button class="key" data-key=".">.</button>';
        return '<button class="key" data-key="' + k + '">' + k + '</button>';
      }).join('');
    }).join('');

    function pressDigit(d) {
      var p = amtStr.split('.');
      if (p.length > 1 && p[1].length >= 2) return;
      if (amtStr.indexOf('.') >= 0) { amtStr += d; return; }
      if (amtStr === '0') { amtStr = d === '0' ? '0' : d; return; }
      if (p[0].length >= 8) return;
      amtStr += d;
    }

    sheet.addEventListener('click', function (ev) {
      var t = ev.target;
      var key = t.closest('[data-key]');
      if (key) {
        var k = key.getAttribute('data-key');
        if (k === 'del') { amtStr = amtStr.slice(0, -1); setErr(''); }
        else if (k === '.') { if (amtStr.indexOf('.') < 0) amtStr = (amtStr === '' ? '0' : amtStr) + '.'; setErr(''); }
        else if (k === 'save') { commit(); return; }
        else if (k === '00') { pressDigit('0'); pressDigit('0'); setErr(''); }
        else { pressDigit(k); setErr(''); }
        renderAmt(); return;
      }
      var cat = t.closest('[data-cat]');
      if (cat) { selCat = cat.getAttribute('data-cat'); setErr(''); buildCats(); return; }
      var mem = t.closest('[data-mem]');
      if (mem) { selMem = mem.getAttribute('data-mem'); setErr(''); buildMems(); return; }
      if (t.closest('[data-mem-add]')) {
        var nm = root.querySelector('#new-member');
        addNew = !addNew; nm.hidden = !addNew;
        if (addNew) nm.querySelector('input').focus();
        return;
      }
    });

    root.querySelector('#nm-ok').addEventListener('click', function () {
      var input = root.querySelector('#nm-input');
      var name = input.value.trim();
      if (!name) { setErr('请输入新成员昵称'); return; }
      if (name.length > 8) { setErr('成员昵称最多 8 个字'); return; }
      if (state.members.indexOf(name) >= 0) { setErr('成员「' + name + '」已存在'); return; }
      state.members.push(name); persist();
      selMem = name; addNew = false;
      root.querySelector('#new-member').hidden = true;
      input.value = ''; setErr(''); buildMems();
      toast('已添加成员「' + name + '」');
    });
    root.querySelector('#nm-input').addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); root.querySelector('#nm-ok').click(); } });

    function commit() {
      var fen = strToFen(amtStr);
      if (!amtStr || isNaN(fen) || fen <= 0) { setErr('请输入大于 0 的金额'); return; }
      if (!selCat) { setErr('请选择一个类别'); return; }
      if (!selMem) { setErr('请选择家庭成员'); return; }
      var date = root.querySelector('#f-date').value;
      if (!date) { setErr('请选择日期'); return; }
      if (date > BIZ) { setErr('不能记录晚于今天（' + BIZ + '）的日期'); return; }
      var note = root.querySelector('#f-note').value.trim().slice(0, 30);
      if (editing) {
        var target = null;
        state.expenses.forEach(function (e) { if (e.id === exp.id) target = e; });
        if (target) { target.date = date; target.member = selMem; target.category = selCat; target.amount_fen = fen; target.note = note; }
      } else {
        state.expenses.push({ id: uid(), date: date, member: selMem, category: selCat, amount_fen: fen, note: note });
      }
      persist(); closeModal();
      renderApp();
      toast(editing ? '已更新这笔账单' : '已记录 ' + yuan(fen));
    }

    var delBtn = root.querySelector('#btn-del');
    if (delBtn) delBtn.addEventListener('click', function () {
      if (!delArmed) {
        delArmed = true; delBtn.textContent = '确认删除？'; delBtn.classList.add('armed');
        delTimer = setTimeout(function () { delArmed = false; delBtn.textContent = '删除'; delBtn.classList.remove('armed'); }, 2500);
        return;
      }
      clearTimeout(delTimer);
      state.expenses = state.expenses.filter(function (e) { return e.id !== exp.id; });
      persist(); closeModal(); renderApp(); toast('已删除这笔账单');
    });

    root.querySelector('#btn-close').addEventListener('click', closeModal);
    root.querySelector('#mask').addEventListener('click', function (e) { if (e.target === this) closeModal(); });
  }

  function closeModal() { document.getElementById('modal-root').innerHTML = ''; }

  /* ================= 交互 ================= */
  var toastTimer = null;
  function toast(msg) {
    var t = document.getElementById('toast');
    t.textContent = msg; t.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.hidden = true; }, 1800);
  }

  document.addEventListener('click', function (ev) {
    var nav = ev.target.closest('[data-nav]');
    if (nav) {
      var n = nav.getAttribute('data-nav');
      if (n === 'rprev') reportMonth = shiftMonth(reportMonth, -1);
      if (n === 'rnext') reportMonth = shiftMonth(reportMonth, 1);
      if (n === 'rtoday') reportMonth = CUR_MONTH;
      if (n === 'lprev') ledgerMonth = shiftMonth(ledgerMonth, -1);
      if (n === 'lnext') ledgerMonth = shiftMonth(ledgerMonth, 1);
      if (n === 'ltoday') ledgerMonth = CUR_MONTH;
      renderApp(); return;
    }
    var r = ev.target.closest('[data-route]');
    if (r) { route = r.getAttribute('data-route'); renderApp(); window.scrollTo(0, 0); return; }
    var a = ev.target.closest('[data-action]');
    if (a) {
      if (a.getAttribute('data-action') === 'open-add') openEntry(null);
      if (a.getAttribute('data-action') === 'clear-filters') { filters = { q: '', category: '', member: '' }; renderApp(); }
      return;
    }
    var fc = ev.target.closest('[data-fcat]');
    if (fc) { filters.category = fc.getAttribute('data-fcat'); updateLedgerList(); return; }
    var ed = ev.target.closest('[data-edit]');
    if (ed) {
      var id = ed.getAttribute('data-edit'), target = null;
      state.expenses.forEach(function (e) { if (e.id === id) target = e; });
      if (target) openEntry(target);
    }
  });
  document.addEventListener('change', function (ev) {
    if (ev.target.id === 'f-member') { filters.member = ev.target.value; updateLedgerList(); }
  });
  document.addEventListener('keydown', function (ev) { if (ev.key === 'Escape') closeModal(); });

  renderApp();
})();
