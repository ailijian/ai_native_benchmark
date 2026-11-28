/* 暖暖账本 · 视图与交互 */
(function () {
  'use strict';
  var M = window.FLModel;
  var esc = M.escapeHtml;

  var state = M.load();            // { expenses, today }
  var route = 'overview';
  var ovMonth = M.monthOf(state.today);
  var filters = { month: ovMonth, category: '', member: '', keyword: '' };

  var main = document.getElementById('main');
  var mask = document.getElementById('mask');
  var sheet = document.getElementById('sheet');
  var toastEl = document.getElementById('toast');
  var topSub = document.getElementById('topSub');
  var toastTimer = null;
  var currentForm = null;

  function toast(msg) {
    toastEl.textContent = msg;
    toastEl.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { toastEl.hidden = true; }, 2000);
  }
  function persist() { M.save(state); }

  /* ================= 路由 ================= */
  var SUBS = {
    overview: '一家人的账，一屏看得清',
    add: '金额、类别、成员，三步记完',
    list: '点击任意账单即可修改或删除'
  };
  function go(r) {
    if (location.hash !== '#/' + r) { location.hash = '#/' + r; return; } // hashchange 会触发 render
    render();
  }
  function routeFromHash() {
    var h = (location.hash || '').replace(/^#\//, '');
    if (h.indexOf('edit/') === 0) return { route: 'list', editId: h.slice(5) };
    if (h === 'add' || h === 'list' || h === 'overview') return { route: h };
    return { route: 'overview' };
  }
  window.addEventListener('hashchange', function () {
    var r = routeFromHash();
    route = r.route;
    render();
    if (r.editId) openEditSheet(r.editId);
  });

  document.getElementById('tabbar').addEventListener('click', function (ev) {
    var btn = ev.target.closest('.tab');
    if (!btn) return;
    go(btn.dataset.tab);
  });

  function render() {
    closeSheet();
    document.querySelectorAll('.tab').forEach(function (t) {
      t.classList.toggle('active', t.dataset.tab === route);
    });
    topSub.textContent = SUBS[route];
    if (route !== 'add') currentForm = null;
    if (route === 'overview') renderOverview();
    else if (route === 'add') renderAdd();
    else renderList();
    window.scrollTo(0, 0);
  }

  function monthNavHtml(month, today) {
    var isNow = month === M.monthOf(today);
    return '<div class="monthnav">' +
      '<button class="m-btn" data-mnav="-1" aria-label="上个月">‹</button>' +
      '<span class="m-label">' + M.monthLabel(month) + '</span>' +
      '<button class="m-btn" data-mnav="1" aria-label="下个月">›</button>' +
      (isNow ? '' : '<button class="m-today" data-mnav="back">回到本月</button>') +
      '</div>';
  }
  function bindMonthNav(getMonth, setMonth) {
    main.querySelectorAll('[data-mnav]').forEach(function (b) {
      b.addEventListener('click', function () {
        var v = b.dataset.mnav;
        setMonth(v === 'back' ? M.monthOf(state.today) : M.shiftMonth(getMonth(), parseInt(v, 10)));
        render();
      });
    });
  }

  function dateLabelCN(dateStr) {
    var p = dateStr.split('-');
    return parseInt(p[1], 10) + '月' + parseInt(p[2], 10) + '日';
  }
  function weekdayCN(dateStr) {
    return ['周日', '周一', '周二', '周三', '周四', '周五', '周六'][new Date(dateStr + 'T00:00:00').getDay()];
  }

  function txRowHtml(e) {
    var cm = M.catMeta(e.category);
    var mc = M.memberColor(e.member);
    return '<button class="tx-row" type="button" data-edit="' + esc(e.id) + '">' +
      '<span class="tx-ico" style="background:' + cm.color + '1A">' + cm.icon + '</span>' +
      '<span class="tx-body">' +
        '<p class="tx-note">' + esc(e.note || e.category) + '</p>' +
        '<p class="tx-sub"><span class="tx-tag" style="background:' + mc.color + '">' + esc(e.member) + '</span>' +
        '<span>' + esc(e.category) + '</span><span>' + dateLabelCN(e.date) + '</span>' +
        (e.updated ? '<span>已修改</span>' : '') + '</p>' +
      '</span>' +
      '<span class="tx-amt"><span class="sym">¥</span>' + M.formatYuanOnly(e.amount_fen) + '</span>' +
      '</button>';
  }

  /* ================= 总览 ================= */
  function renderOverview() {
    var monthExp = M.filterExpenses(state.expenses, { month: ovMonth });
    var sum = M.summarize(monthExp);
    var prev = M.summarize(M.filterExpenses(state.expenses, { month: M.shiftMonth(ovMonth, -1) }));

    var days = M.daysInMonth(ovMonth);
    var elapsed = ovMonth === M.monthOf(state.today) ? parseInt(state.today.slice(8), 10) : days;
    var daily = elapsed > 0 ? Math.round(sum.total_fen / elapsed) : 0;

    var momChip;
    if (prev.total_fen > 0 && sum.total_fen > 0) {
      var pct = (sum.total_fen - prev.total_fen) / prev.total_fen * 100;
      if (pct > 0.05) momChip = '<span class="mom-up">↑ 比上月 ' + pct.toFixed(1) + '%</span>';
      else if (pct < -0.05) momChip = '<span class="mom-down">↓ 比上月 ' + Math.abs(pct).toFixed(1) + '%</span>';
      else momChip = '<span class="mom-flat">≈ 与上月持平</span>';
    } else if (sum.total_fen > 0) {
      momChip = '<span class="mom-flat">上月没有记录</span>';
    } else {
      momChip = '';
    }

    var cats = M.breakdown(monthExp, 'category');
    var mems = M.breakdown(monthExp, 'member');
    var recent = M.sortDesc(state.expenses).slice(0, 6);

    var html = monthNavHtml(ovMonth, state.today);

    html += '<div class="ov-grid">' +
      '<section class="card total-card">' +
        '<p class="t-label">' + M.monthLabel(ovMonth) + '总支出</p>' +
        '<p class="t-value">' + M.formatMoney(sum.total_fen) + '</p>' +
        '<div class="t-meta">' +
          '<span class="t-chip">共 ' + sum.count + ' 笔</span>' +
          '<span class="t-chip">日均 ' + M.formatMoney(daily) + '</span>' +
          momChip +
        '</div>' +
      '</section>';

    /* 支出构成 */
    html += '<section class="card"><div class="card-title"><h2>钱花在哪了</h2></div>';
    if (!cats.length) {
      html += emptyBlock('本月还没有记录', true);
    } else {
      html += '<div class="compose">' + donutHtml(cats, sum.total_fen) + '<div class="legend">';
      cats.forEach(function (c) {
        var cm = M.catMeta(c.key);
        var pct = c.value_fen / sum.total_fen * 100;
        html += '<button class="legend-row" type="button" data-jump-cat="' + esc(c.key) + '">' +
          '<span class="legend-dot" style="background:' + cm.color + '"></span>' +
          '<span class="legend-name">' + cm.icon + ' ' + esc(c.key) + '</span>' +
          '<span class="legend-bar"><i style="width:' + pct.toFixed(1) + '%;background:' + cm.color + '"></i></span>' +
          '<span class="legend-amount">' + M.formatMoney(c.value_fen) + '</span>' +
          '<span class="legend-pct">' + pct.toFixed(1) + '%</span>' +
          '</button>';
      });
      html += '</div></div>';
    }
    html += '</section>';

    /* 按成员 */
    html += '<section class="card"><div class="card-title"><h2>谁花得多</h2></div>';
    if (!mems.length) {
      html += '<p style="color:var(--ink-3);font-size:13.5px;margin:4px 2px">本月暂无记录</p>';
    } else {
      mems.forEach(function (m) {
        var color = M.memberColor(m.key);
        var pct = m.value_fen / sum.total_fen * 100;
        html += '<button class="member-row" type="button" data-jump-member="' + esc(m.key) + '">' +
          '<span class="avatar" style="background:' + color + '">' + esc(m.key.slice(0, 1)) + '</span>' +
          '<span class="member-name">' + esc(m.key) + '</span>' +
          '<span class="member-bar"><i style="width:' + pct.toFixed(1) + '%;background:' + color + '"></i></span>' +
          '<span class="member-amount">' + M.formatMoney(m.value_fen) + '</span>' +
          '<span class="member-pct">' + pct.toFixed(1) + '%</span>' +
          '</button>';
      });
    }
    html += '</section>';

    /* 最近支出 */
    html += '<section class="card ov-recent"><div class="card-title"><h2>最近支出</h2>' +
      '<button class="more" type="button" data-goto="list">全部账单 ›</button></div>';
    if (!recent.length) {
      html += '<p style="color:var(--ink-3);font-size:13.5px;margin:4px 2px">还没有任何账单，点下方“记一笔”开始吧</p>';
    } else {
      html += '<div class="tx-list-grid">';
      recent.forEach(function (e) { html += txRowHtml(e); });
      html += '</div>';
    }
    html += '</section></div>';

    main.innerHTML = html;

    bindMonthNav(function () { return ovMonth; }, function (m) { ovMonth = m; });
    main.querySelectorAll('[data-jump-cat]').forEach(function (b) {
      b.addEventListener('click', function () { jumpToList({ month: ovMonth, category: b.dataset.jumpCat, member: '', keyword: '' }); });
    });
    main.querySelectorAll('[data-jump-member]').forEach(function (b) {
      b.addEventListener('click', function () { jumpToList({ month: ovMonth, category: '', member: b.dataset.jumpMember, keyword: '' }); });
    });
    bindRowEdit();
    var gotoBtn = main.querySelector('[data-goto]');
    if (gotoBtn) gotoBtn.addEventListener('click', function () { jumpToList({ month: ovMonth, category: '', member: '', keyword: '' }); });
    var addBtn = main.querySelector('[data-empty-add]');
    if (addBtn) addBtn.addEventListener('click', function () { go('add'); });
  }

  function emptyBlock(msg, withBtn) {
    return '<div class="empty"><span class="e-ico">🧾</span><p>' + msg + '</p>' +
      (withBtn ? '<button class="btn-primary" type="button" data-empty-add>去记一笔</button>' : '') + '</div>';
  }

  function donutHtml(slices, total) {
    var r = 56, C = 2 * Math.PI * r, off = 0, segs = '';
    slices.forEach(function (s) {
      var cm = M.catMeta(s.key);
      var len = s.value_fen / total * C;
      var gap = slices.length > 1 ? Math.min(2.5, len * 0.15) : 0;
      segs += '<circle cx="72" cy="72" r="' + r + '" fill="none" stroke="' + cm.color + '" stroke-width="20"' +
        ' stroke-dasharray="' + Math.max(len - gap, 0.5) + ' ' + (C - Math.max(len - gap, 0.5)) + '"' +
        ' stroke-dashoffset="' + (-(off + gap / 2)) + '" transform="rotate(-90 72 72)"/>';
      off += len;
    });
    return '<div class="donut-wrap"><svg viewBox="0 0 144 144" role="img" aria-label="类别占比图">' +
      '<circle cx="72" cy="72" r="' + r + '" fill="none" stroke="#F0EFE9" stroke-width="20"/>' + segs +
      '</svg><div class="donut-center"><div><b>' + slices.length + ' 类</b><span>共 ' + M.formatMoney(total) + '</span></div></div></div>';
  }

  /* ================= 账单列表 ================= */
  function jumpToList(f) {
    filters = f; ovMonth = f.month || ovMonth;
    route = 'list';
    go('list');
  }

  function renderList() {
    var res = M.filterExpenses(state.expenses, filters);
    var sum = M.summarize(res);
    var hasFilter = filters.category || filters.member || filters.keyword || filters.month;

    var chipsCat = '<button class="chip' + (filters.category ? '' : ' on') + '" data-fcat="">全部</button>' +
      M.CATEGORIES.map(function (c) {
        return '<button class="chip' + (filters.category === c.name ? ' on' : '') + '" data-fcat="' + esc(c.name) + '">' + c.icon + ' ' + c.name + '</button>';
      }).join('');
    var chipsMem = '<button class="chip' + (filters.member ? '' : ' on') + '" data-fmem="">全部</button>' +
      M.MEMBERS.map(function (m) {
        return '<button class="chip' + (filters.member === m ? ' on' : '') + '" data-fmem="' + esc(m) + '">' + esc(m) + '</button>';
      }).join('');

    var html = '<div class="list-wrap">' + monthNavHtml(filters.month, state.today) +
      '<section class="card filter-card">' +
        '<div class="search-box"><span class="s-ico">🔍</span>' +
        '<input id="searchInput" type="search" placeholder="搜索备注、类别、成员或金额" value="' + esc(filters.keyword) + '"></div>' +
        '<span class="f-label">类别</span><div class="chips" id="catChips">' + chipsCat + '</div>' +
        '<span class="f-label">成员</span><div class="chips" id="memChips">' + chipsMem + '</div>' +
      '</section>' +
      '<div class="filter-summary"><span>共 <b>' + sum.count + '</b> 笔，合计 <b>' + M.formatMoney(sum.total_fen) + '</b>' +
      (hasFilter ? '</span><button class="clear-filter" id="clearFilter" type="button">清除筛选</button>' : '</span>') +
      '</div><div id="listResults">' + listResultsHtml(res) + '</div></div>';

    main.innerHTML = html;
    bindMonthNav(function () { return filters.month; }, function (m) { filters.month = m; render(); });

    main.querySelectorAll('[data-fcat]').forEach(function (b) {
      b.addEventListener('click', function () { filters.category = b.dataset.fcat; render(); });
    });
    main.querySelectorAll('[data-fmem]').forEach(function (b) {
      b.addEventListener('click', function () { filters.member = b.dataset.fmem; render(); });
    });
    var clearBtn = main.querySelector('#clearFilter');
    if (clearBtn) clearBtn.addEventListener('click', function () {
      filters = { month: M.monthOf(state.today), category: '', member: '', keyword: '' };
      ovMonth = filters.month; render();
    });

    var input = main.querySelector('#searchInput');
    var debounce = null;
    input.addEventListener('input', function () {
      clearTimeout(debounce);
      debounce = setTimeout(function () {
        filters.keyword = input.value;
        main.querySelector('#listResults').innerHTML = listResultsHtml(M.filterExpenses(state.expenses, filters));
        bindRowEdit();
      }, 140);
    });
    bindRowEdit();
  }

  function listResultsHtml(res) {
    if (!res.length) {
      return '<div class="empty"><span class="e-ico">🔍</span><p>没有找到匹配的账单<br>试试切换月份或清除筛选</p></div>';
    }
    var sorted = M.sortDesc(res);
    var out = '', curDay = null, daySum = 0, buf = [];
    function flush() {
      if (curDay === null) return;
      out += '<div class="day-group"><div class="day-head"><b>' + dateLabelCN(curDay) + ' ' + weekdayCN(curDay) + '</b>' +
        '<span class="d-sum">支出 ' + M.formatMoney(daySum) + '</span></div>' + buf.join('') + '</div>';
      buf = []; daySum = 0;
    }
    sorted.forEach(function (e) {
      if (e.date !== curDay) { flush(); curDay = e.date; }
      daySum += e.amount_fen;
      buf.push(txRowHtml(e));
    });
    flush();
    return out;
  }

  function bindRowEdit() {
    main.querySelectorAll('[data-edit]').forEach(function (b) {
      b.addEventListener('click', function () {
        location.hash = '#/edit/' + b.dataset.edit;
      });
    });
  }

  /* ================= 记账表单（新增/编辑复用） ================= */
  function mountForm(container, initial) {
    var buf = initial ? M.fenToYuanStr(initial.amount_fen) : '';
    var category = initial ? initial.category : M.CATEGORIES[0].name;
    var member = initial ? initial.member : M.MEMBERS[0];
    var date = initial ? initial.date : state.today;
    var note = initial ? (initial.note || '') : '';

    container.innerHTML =
      '<div class="pad" id="pad">' +
        ['1','2','3','4','5','6','7','8','9','.','0','back'].map(function (k) {
          var label = k === 'back' ? '⌫' : k;
          return '<button type="button" class="pad-key' + (k === '.' || k === 'back' ? ' fn' : '') + '" data-key="' + k + '">' + label + '</button>';
        }).join('') +
      '</div>';

    var disp = container.parentElement.querySelector('.amount-display .amt');

    function refresh() {
      var empty = buf === '';
      disp.className = 'amt' + (empty ? ' amt-empty' : '');
      var dot = buf.indexOf('.');
      var int = dot < 0 ? buf : buf.slice(0, dot);
      var rest = dot < 0 ? '' : buf.slice(dot);
      disp.textContent = empty ? '0.00' : (M.groupDigits(int || '0') + rest);
    }
    function press(k) {
      if (k === 'back') { buf = buf.slice(0, -1); refresh(); return; }
      if (k === '.') { if (buf === '') buf = '0'; if (buf.indexOf('.') === -1) buf += '.'; refresh(); return; }
      var dot = buf.indexOf('.');
      if (dot < 0) {
        if (buf.replace(/^0+(?=\d)/, '').length >= 8) return;
        buf = (buf === '0' ? '' : buf) + k;
      } else {
        if (buf.length - dot - 1 >= 2) return;
        if (buf === '0.') return;
        buf += k;
      }
      refresh();
    }
    container.addEventListener('click', function (ev) {
      var b = ev.target.closest('[data-key]');
      if (b) press(b.dataset.key);
    });

    return {
      refresh: refresh,
      getAmount: function () { return M.yuanToFen(buf); },
      amountRaw: function () { return buf; }
    };
  }

  function formHtml(hint) {
    return '<div class="amount-display"><span class="cur">¥</span><span class="amt amt-empty">0.00</span></div>' +
      '<div class="amount-hint">' + hint + '</div>';
  }

  function metaHtml(sel) {
    var catChips = M.CATEGORIES.map(function (c) {
      return '<button type="button" class="chip' + (sel.category === c.name ? ' on' : '') + '" data-cat="' + esc(c.name) + '">' + c.icon + ' ' + c.name + '</button>';
    }).join('');
    var memChips = M.MEMBERS.map(function (m) {
      return '<button type="button" class="chip' + (sel.member === m ? ' on' : '') + '" data-mem="' + esc(m) + '">' + esc(m) + '</button>';
    }).join('');
    return '<span class="f-label">类别</span><div class="chips" data-group="cat">' + catChips + '</div>' +
      '<span class="f-label">成员</span><div class="chips" data-group="mem">' + memChips + '</div>' +
      '<span class="f-label">日期</span>' +
      '<div class="date-row">' +
        '<button type="button" class="chip" data-quickdate="today">今天</button>' +
        '<button type="button" class="chip" data-quickdate="yesterday">昨天</button>' +
        '<input type="date" class="date-input" value="' + sel.date + '" max="' + state.today + '">' +
      '</div>' +
      '<span class="f-label">备注（选填）</span>' +
      '<input class="note-input" maxlength="30" placeholder="例如：买菜、加油…" value="' + esc(sel.note) + '">';
  }

  function bindMeta(root, sel, rerenderMeta) {
    root.querySelectorAll('[data-cat]').forEach(function (b) {
      b.addEventListener('click', function () { sel.category = b.dataset.cat; rerenderMeta(); });
    });
    root.querySelectorAll('[data-mem]').forEach(function (b) {
      b.addEventListener('click', function () { sel.member = b.dataset.mem; rerenderMeta(); });
    });
    root.querySelectorAll('[data-quickdate]').forEach(function (b) {
      b.addEventListener('click', function () {
        sel.date = b.dataset.quickdate === 'today' ? state.today : yesterdayOf(state.today);
        var di = root.querySelector('.date-input'); if (di) di.value = sel.date;
      });
    });
    var di = root.querySelector('.date-input');
    di.addEventListener('change', function () { sel.date = di.value; });
  }
  function yesterdayOf(dateStr) {
    var p = dateStr.split('-');
    var d = new Date(parseInt(p[0], 10), parseInt(p[1], 10) - 1, parseInt(p[2], 10) - 1);
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }

  /* ================= 记一笔（新增） ================= */
  function renderAdd() {
    var sel = { category: lastAdd.category, member: lastAdd.member, date: state.today, note: '' };
    var html =
      '<div class="add-wrap">' +
        '<section class="card add-col-a" style="padding-top:20px">' + formHtml('输入金额，类别和成员选默认即可') +
          '<div id="padHost"></div>' +
        '</section>' +
        '<section class="card add-col-b">' +
          '<div id="metaHost">' + metaHtml(sel) + '</div>' +
          '<div class="form-err" id="formErr" hidden></div>' +
          '<button class="btn-primary" id="saveBtn" type="button">保存这笔支出</button>' +
        '</section>' +
      '</div>';
    main.innerHTML = html;

    var form = mountForm(main.querySelector('#padHost'), null);
    form.refresh();
    var rootMeta = main.querySelector('#metaHost');
    function rerenderMeta() {
      rootMeta.innerHTML = metaHtml(sel);
      bindMeta(rootMeta, sel, rerenderMeta);
    }
    bindMeta(rootMeta, sel, rerenderMeta);

    var noteInput = rootMeta.querySelector('.note-input');
    noteInput.addEventListener('input', function () { sel.note = noteInput.value; });

    currentForm = form;

    main.querySelector('#saveBtn').addEventListener('click', function () {
      submitAdd(form, sel);
    });
  }

  var lastAdd = { category: '餐饮', member: '林岚' };
  document.addEventListener('keydown', function (ev) {
    if (route !== 'add' || !currentForm) return;
    onAddKeys(currentForm, ev);
  });

  function onAddKeys(form, ev) {
    if (document.activeElement && ['INPUT', 'TEXTAREA'].indexOf(document.activeElement.tagName) !== -1) return;
    if (/^[0-9]$/.test(ev.key)) { form && clickKey(form, ev.key); }
    else if (ev.key === '.') { clickKey(form, '.'); }
    else if (ev.key === 'Backspace') { clickKey(form, 'back'); }
    else if (ev.key === 'Enter') { var sb = main.querySelector('#saveBtn'); if (sb) sb.click(); }
  }
  function clickKey(form, k) {
    var b = main.querySelector('[data-key="' + (k === '.' ? '\\.' : k) + '"]');
    if (b) b.click();
  }

  function submitAdd(form, sel) {
    var errEl = main.querySelector('#formErr');
    var amount = form.getAmount();
    var note = sel.note;
    var input = { amount_fen: amount, date: sel.date, member: sel.member, category: sel.category, note: note };
    var err = M.validateExpense(input, state.today);
    if (err) {
      errEl.hidden = false;
      errEl.innerHTML = '<span aria-hidden="true">⚠️</span><span>' + esc(err) + '</span>';
      return;
    }
    errEl.hidden = true;
    var e = M.addExpense(state, input);
    lastAdd = { category: e.category, member: e.member };
    persist();
    ovMonth = M.monthOf(e.date); filters.month = ovMonth;
    toast('已记账 · ' + dateLabelCN(e.date) + ' · ' + e.category + ' · ' + M.formatMoney(e.amount_fen));
    go('overview');
  }

  /* ================= 编辑弹层 ================= */
  function openEditSheet(id) {
    var exp = null;
    state.expenses.forEach(function (e) { if (e.id === id) exp = e; });
    if (!exp) { toast('未找到账单 ' + esc(id)); sheetBack(); return; }

    var sel = { category: exp.category, member: exp.member, date: exp.date, note: exp.note || '' };
    sheet.innerHTML =
      '<div class="sheet-head"><div><h3>编辑账单</h3><p class="s-sub">编号 ' + esc(exp.id) + ' · ' +
        dateLabelCN(exp.date) + ' ' + weekdayCN(exp.date) + ' · ' + esc(exp.source === 'fixture' ? '初始示例数据' : '手动记录') + '</p></div>' +
        '<button class="sheet-close" id="sheetClose" aria-label="关闭">✕</button></div>' +
      '<section class="card" style="padding-top:18px">' + formHtml('使用数字键盘修改金额') +
        '<div id="padHost"></div></section>' +
      '<section class="card"><div id="metaHost">' + metaHtml(sel) + '</div>' +
        '<div class="form-err" id="formErr" hidden></div>' +
        '<div class="sheet-actions">' +
          '<button class="btn-danger-outline" id="delBtn" type="button">删除</button>' +
          '<button class="btn-primary" id="editSave" type="button">保存修改</button>' +
        '</div>' +
        '<div id="delZone"></div>' +
      '</section>';
    mask.hidden = false;
    document.body.style.overflow = 'hidden';

    var form = mountForm(sheet.querySelector('#padHost'), exp);
    form.refresh();
    var rootMeta = sheet.querySelector('#metaHost');
    function rerenderMeta() {
      rootMeta.innerHTML = metaHtml(sel);
      bindMeta(rootMeta, sel, rerenderMeta);
    }
    bindMeta(rootMeta, sel, rerenderMeta);
    var noteInput = rootMeta.querySelector('.note-input');
    noteInput.addEventListener('input', function () { sel.note = noteInput.value; });

    sheet.querySelector('#sheetClose').addEventListener('click', sheetBack);
    sheet.addEventListener('click', function (ev) { if (ev.target === sheet) sheetBack(); });

    sheet.querySelector('#editSave').addEventListener('click', function () {
      var errEl = sheet.querySelector('#formErr');
      var input = { amount_fen: form.getAmount(), date: sel.date, member: sel.member, category: sel.category, note: sel.note };
      var err = M.validateExpense(input, state.today);
      if (err) {
        errEl.hidden = false;
        errEl.innerHTML = '<span aria-hidden="true">⚠️</span><span>' + esc(err) + '</span>';
        return;
      }
      M.updateExpense(state, exp.id, input);
      persist();
      filters.month = M.monthOf(input.date); ovMonth = filters.month;
      sheetBack();
      toast('已更新账单 ' + exp.id);
    });

    sheet.querySelector('#delBtn').addEventListener('click', function () {
      var zone = sheet.querySelector('#delZone');
      zone.innerHTML = '<div class="del-confirm"><p>确认删除这笔 <b>' + esc(exp.category) + ' · ' + M.formatMoney(exp.amount_fen) + '</b> 的支出？删除后无法恢复。</p>' +
        '<div class="dc-row"><button class="btn-ghost" id="delCancel" type="button">取消</button>' +
        '<button class="btn-danger" id="delOk" type="button">确认删除</button></div></div>';
      zone.querySelector('#delCancel').addEventListener('click', function () { zone.innerHTML = ''; });
      zone.querySelector('#delOk').addEventListener('click', function () {
        M.deleteExpense(state, exp.id);
        persist();
        sheetBack();
        toast('已删除账单 ' + exp.id);
      });
    });
  }

  function closeSheet() {
    mask.hidden = true;
    sheet.innerHTML = '';
    document.body.style.overflow = '';
  }
  function sheetBack() {
    if (location.hash === '#/list') { closeSheet(); render(); }
    else { location.hash = '#/list'; }
  }
  mask.addEventListener('click', function (ev) {
    if (ev.target === mask) sheetBack();
  });

  /* ================= 启动 ================= */
  var boot = routeFromHash();
  route = boot.route;
  render();
  if (boot.editId) openEditSheet(boot.editId);
})();
