/* ==========================================================================
   ui.js —— 界面渲染与弹层
   包含：本月总览、账单（搜索/筛选/修改）、编辑弹层、设置弹层、轻提示
   ========================================================================== */
(function (global) {
  'use strict';

  var Store = global.Store;
  var Charts = global.Charts;

  /* ---------------- 小工具 ---------------- */

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  function $(sel, root) { return (root || document).querySelector(sel); }
  function $$(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }

  function money(fen) { return Store.formatYuan(fen); }

  function pctText(p) { return (Math.round(p * 10) / 10).toFixed(1).replace(/\.0$/, '') + '%'; }

  function avatar(name, color, size) {
    return '<span class="chip-avatar" style="background:' + esc(color) + (size ? ';width:' + size + 'px;height:' + size + 'px' : '') + '" aria-hidden="true">'
      + esc(Store.initial(name)) + '</span>';
  }

  function catDot(name) {
    return '<span class="dot" style="background:' + esc(Store.categoryColor(name)) + '" aria-hidden="true"></span>';
  }

  /* ==========================================================
     本月总览
     ========================================================== */

  var overviewMonth = null;

  function renderOverview(monthKey) {
    var root = $('#view-overview');
    if (!monthKey) {
      var keys = Store.monthKeys();
      monthKey = overviewMonth && keys.indexOf(overviewMonth) >= 0 ? overviewMonth : keys[0];
    }
    overviewMonth = monthKey;

    var s = Store.monthSummary(monthKey);
    var keys = Store.monthKeys();
    var newest = keys[0];
    var oldest = keys[keys.length - 1];
    var businessMonth = Store.businessDate().slice(0, 7);
    var p = [];

    /* ---- 月份切换 ---- */
    p.push('<div class="month-switch">'
      + '<button type="button" data-month-nav="-1" aria-label="上一月"' + (monthKey <= oldest ? ' disabled' : '') + '><svg viewBox="0 0 24 24"><path d="m15 5-7 7 7 7"/></svg></button>'
      + '<span class="month-label">' + esc(Store.monthLabel(monthKey)) + (monthKey === businessMonth ? ' · 本月' : '') + '</span>'
      + '<button type="button" data-month-nav="1" aria-label="下一月"' + (monthKey >= newest ? ' disabled' : '') + '><svg viewBox="0 0 24 24"><path d="m9 5 7 7-7 7"/></svg></button>'
      + '</div>');
    if (monthKey !== businessMonth && monthKey <= newest) {
      p.push('<div style="text-align:center;margin-top:-4px"><button class="link-btn" type="button" data-goto-current="1">回到本月</button>'
        + '<span class="hint" style="font-size:12px;color:var(--ink-3)">' + (s.count ? '' : '（这个月还没有账单）') + '</span></div>');
    }

    if (!s.count) {
      p.push(emptyMonthCard(monthKey, oldest, newest));
      root.innerHTML = p.join('');
      bindOverview(root, oldest, newest);
      return;
    }

    /* ---- 总支出 ---- */
    var changePill;
    if (s.changePct === null) {
      changePill = '<span class="hero-pill">' + esc(Store.monthShort(s.prevKey)) + '没有记录</span>';
    } else {
      var up = s.changePct > 0;
      changePill = '<span class="hero-pill">'
        + (up ? '↑' : s.changePct < 0 ? '↓' : '·') + ' 比' + esc(Store.monthShort(s.prevKey))
        + (s.changePct === 0 ? '持平' : (up ? '多 ' : '少 ') + Math.abs(s.changePct) + '%')
        + '</span>';
    }

    p.push('<section class="hero" aria-label="本月支出合计">'
      + '<div class="hero-top"><span>' + esc(Store.monthLabel(monthKey)) + '总支出</span><span>' + s.count + ' 笔</span></div>'
      + '<div class="hero-total"><small>¥</small>' + Store.formatFen(s.totalFen) + '</div>'
      + '<div class="hero-meta">'
      + changePill
      + '<span class="hero-pill">日均 <b class="num">' + money(s.avgPerDay) + '</b></span>'
      + (monthKey === businessMonth ? '<span class="hero-pill">已记到 ' + (+Store.businessDate().slice(8, 10)) + ' 日</span>' : '')
      + (s.forecastFen ? '<span class="hero-pill">预计全月 <b class="num">' + money(s.forecastFen) + '</b></span>' : '')
      + '</div></section>');

    /* ---- 三个小指标 ---- */
    var top = s.byCategory[0];
    p.push('<div class="stat-row">'
      + '<div class="stat-box"><p class="s-label">最大一笔</p><p class="s-value">' + money(s.biggest.amountFen) + '</p>'
      + '<p class="s-sub">' + esc(s.biggest.note || s.biggest.category) + ' · ' + (+s.biggest.date.slice(8, 10)) + '日</p></div>'
      + '<div class="stat-box"><p class="s-label">花得最多的地方</p><p class="s-value">' + esc(top.name) + '</p>'
      + '<p class="s-sub">' + money(top.fen) + ' · 占 ' + pctText(top.pct) + '</p></div>'
      + '<div class="stat-box"><p class="s-label">花钱最多的一天</p><p class="s-value">' + s.busiestDay.day + ' 日</p>'
      + '<p class="s-sub">' + money(s.busiestDay.fen) + ' · ' + s.busiestDay.count + ' 笔</p></div>'
      + '</div>');

    /* ---- 支出构成（环形图 + 排行） ---- */
    p.push('<div class="two-col"><section class="card">'
      + '<div class="section-head"><h3>钱花在哪些方面</h3><span class="hint">' + s.byCategory.length + ' 个类别</span></div>'
      + '<div class="split-card"><div class="donut-wrap">' + Charts.donut(s.byCategory, { totalFen: s.totalFen, centerLabel: Store.monthShort(monthKey) + '合计' }) + '</div>'
      + '<div>' + breakdown(s.byCategory, 'category') + '</div></div>'
      + '</section>');

    /* ---- 家庭成员 ---- */
    p.push('<section class="card">'
      + '<div class="section-head"><h3>每位家人的支出</h3><span class="hint">点击查看明细</span></div>'
      + breakdown(s.byMember, 'member')
      + '</section></div>');

    /* ---- 每日支出 ---- */
    p.push('<section class="card">'
      + '<div class="section-head"><h3>这个月每天的支出</h3><span class="hint">灰底是周末 · 黄色是今天</span></div>'
      + Charts.dailyBars(s.byDay, { monthKey: monthKey, today: Store.businessDate(), aria: Store.monthLabel(monthKey) + '每日支出' })
      + '<p class="hint" style="font-size:12px;color:var(--ink-3);margin-top:8px">点击任意一天，可以看当天记了哪些账</p>'
      + '</section>');

    /* ---- 月度趋势 ---- */
    var trend = monthlyTrend(monthKey);
    if (trend) {
      p.push('<section class="card">'
        + '<div class="section-head"><h3>最近几个月对比</h3><span class="hint">合计 ' + money(trend.total) + '</span></div>'
        + Charts.trendSpark(trend.points, { currentKey: monthKey })
        + '</section>');
    }

    /* ---- 最近的账单 ---- */
    p.push('<section class="card">'
      + '<div class="section-head"><h3>最近的账单</h3><button class="link-btn" type="button" data-open-ledger="' + monthKey + '">查看全部 ' + s.count + ' 笔</button></div>'
      + billList(s.list.slice(0, 5), { showDate: true })
      + '</section>');

    root.innerHTML = p.join('');
    bindOverview(root, oldest, newest);
  }

  function monthlyTrend(currentKey) {
    var keys = Store.monthKeys().slice(0, 6).reverse();
    if (keys.length < 2) return null;
    var points = keys.map(function (k) {
      var sm = Store.monthSummary(k);
      return { key: k, fen: sm.totalFen, count: sm.count };
    });
    return { points: points, total: points.reduce(function (a, b) { return a + b.fen; }, 0) };
  }

  function breakdown(items, kind) {
    var max = items.reduce(function (m, it) { return it.fen > m ? it.fen : m; }, 0) || 1;
    var rows = items.map(function (it) {
      var color = kind === 'member' ? it.color : it.color;
      var left = kind === 'member'
        ? avatar(it.name, color, 22) + '<span class="bd-name">' + esc(it.name) + '</span>'
        : catDot(it.name) + '<span class="bd-name">' + esc(it.name) + '</span>';
      return '<div class="bd-row">'
        + '<div class="bd-left">' + left + '<span class="bd-pct">' + pctText(it.pct) + '</span></div>'
        + '<div class="bd-amt">' + money(it.fen) + '</div>'
        + '<div class="bd-bar"><i style="width:' + (it.fen / max * 100).toFixed(1) + '%;background:' + esc(color) + '"></i></div>'
        + '</div>';
    }).join('');
    return '<div class="breakdown" data-breakdown="' + kind + '">' + rows + '</div>';
  }

  function emptyMonthCard(monthKey, oldest, newest) {
    var hasOther = Store.overall().count > 0;
    return '<section class="card"><div class="empty">'
      + '<svg viewBox="0 0 24 24"><path d="M4 7h16v13H4zM4 7l2-3h12l2 3M9 12h6"/></svg>'
      + '<p><strong>' + esc(Store.monthLabel(monthKey)) + '还没有记账</strong><br>'
      + '点下面的“记一笔”，输入金额、选个类别就好。<br>'
      + (hasOther ? '也可以先看看之前月份的账单。' : '') + '</p>'
      + '</div>'
      + '<div class="sheet-actions">'
      + (hasOther ? '<button class="btn" type="button" data-goto-month="' + oldest + '">看' + esc(Store.monthShort(oldest)) + '的账单</button>' : '')
      + '<button class="btn btn-primary" type="button" data-goto-add="1">去记一笔</button>'
      + '</div></section>';
  }

  function bindOverview(root, oldest, newest) {
    $$('[data-month-nav]', root).forEach(function (btn) {
      btn.addEventListener('click', function () {
        var next = Store.shiftMonth(overviewMonth, +btn.getAttribute('data-month-nav'));
        renderOverview(next);
        scrollTop();
      });
    });
    var cur = $('[data-goto-current]', root);
    if (cur) cur.addEventListener('click', function () { renderOverview(Store.businessDate().slice(0, 7)); scrollTop(); });
    var go = $('[data-goto-month]', root);
    if (go) go.addEventListener('click', function () { renderOverview(go.getAttribute('data-goto-month')); scrollTop(); });
    var add = $('[data-goto-add]', root);
    if (add) add.addEventListener('click', function () { global.App.switchView('add'); });
    var led = $('[data-open-ledger]', root);
    if (led) led.addEventListener('click', function () { global.App.openLedger({ month: overviewMonth }); });

    $$('[data-breakdown] .bd-row', root).forEach(function (row) {
      row.addEventListener('click', function () {
        var kind = row.parentNode.getAttribute('data-breakdown');
        var name = $('.bd-name', row).textContent;
        var f = { month: overviewMonth };
        f[kind] = name;
        global.App.openLedger(f);
      });
      row.style.cursor = 'pointer';
    });

    $$('.bar-col', root).forEach(function (g) {
      g.addEventListener('click', function () {
        var date = g.getAttribute('data-date');
        global.App.openDaySheet(date);
      });
    });

    bindBillItems(root);
  }

  function scrollTop() {
    try { window.scrollTo({ top: 0, behavior: 'smooth' }); } catch (e) { window.scrollTo(0, 0); }
  }

  /* ---- 账单列表（本月/账单页共用） ---- */

  function billItem(e, opts) {
    var o = opts || {};
    var color = Store.categoryColor(e.category);
    var note = e.note || e.category;
    return '<button class="bill-item" type="button" data-edit="' + esc(e.id) + '" aria-label="' + esc(Store.monthShort(e.date.slice(0, 7)) + (+e.date.slice(8, 10)) + '日 ' + note + ' ' + money(e.amountFen)) + '">'
      + '<span class="bill-icon" style="background:' + esc(color) + '">' + esc(Store.initial(e.category)) + '</span>'
      + '<span class="bill-main">'
      + '<span class="bill-note">' + highlight(esc(note), o.q) + '</span>'
      + '<span class="bill-meta">' + catDot(e.category) + '<span>' + esc(e.category) + '</span><span>·</span>'
      + avatar(e.member, Store.memberColor(e.member), 16)
      + '<span>' + esc(e.member) + '</span>'
      + (o.showDate ? '<span>·</span><span>' + (+e.date.slice(5, 7)) + '月' + (+e.date.slice(8, 10)) + '日</span>' : '')
      + '</span></span>'
      + '<span class="bill-amt">' + money(e.amountFen) + '</span>'
      + '</button>';
  }

  function highlight(escaped, q) {
    if (!q) return escaped;
    var needle = esc(q).replace(/[.*+?^${}()|[\]\\]/g, '');
    if (!needle) return escaped;
    var i = escaped.toLowerCase().indexOf(needle.toLowerCase());
    if (i < 0) return escaped;
    return escaped.slice(0, i) + '<mark>' + escaped.slice(i, i + needle.length) + '</mark>' + escaped.slice(i + needle.length);
  }

  function billList(list, opts) {
    var o = opts || {};
    if (!list.length) return '';
    return '<div>' + list.map(function (e) { return billItem(e, o); }).join('') + '</div>';
  }

  function bindBillItems(root) {
    $$('[data-edit]', root).forEach(function (btn) {
      btn.addEventListener('click', function () { global.App.openEditor(btn.getAttribute('data-edit')); });
    });
  }

  global.UI = {
    esc: esc, $: $, $$: $$, money: money, pctText: pctText,
    renderOverview: renderOverview, overviewMonthRef: function () { return overviewMonth; },
    billItem: billItem, billList: billList, bindBillItems: bindBillItems, bindOverview: bindOverview,
    breakdown: breakdown, scrollTop: scrollTop, avatar: avatar, catDot: catDot
  };

  global.__uiReady = true;
})(window);

/* ==========================================================================
   ui.js（第二部分）—— 账单页、编辑/删除、每日明细、设置、导入导出、轻提示
   ========================================================================== */
(function (global) {
  'use strict';

  var Store = global.Store;
  var UI = global.UI;
  function esc(s) { return UI.esc(s); }
  function $(sel, root) { return (root || document).querySelector(sel); }
  function $$(sel, root) { return UI.$$ (sel, root); }
  function money(fen) { return Store.formatYuan(fen); }

  /* ---------------- 弹层基础 ---------------- */

  var sheetStack = [];

  function sheetMarkup(opts) {
    return '<div class="sheet" role="dialog" aria-modal="true" aria-label="' + esc(opts.title || '详情') + '">'
      + '<div class="sheet-head"><div><h2>' + esc(opts.title || '') + '</h2>'
      + (opts.sub ? '<p class="sub">' + esc(opts.sub) + '</p>' : '') + '</div>'
      + '<button class="icon-btn" type="button" data-close-sheet aria-label="关闭"><svg viewBox="0 0 24 24"><path d="M7 7l10 10M17 7 7 17"/></svg></button></div>'
      + '<div class="sheet-body">' + (opts.body || '') + '</div>'
      + (opts.actions ? '<div class="sheet-actions">' + opts.actions + '</div>' : '')
      + '</div>';
  }

  function paintSheet() {
    var layer = $('#sheet-root');
    if (!sheetStack.length) {
      layer.hidden = true;
      layer.className = 'sheet-layer';
      layer.innerHTML = '';
      return layer;
    }
    var top = sheetStack[sheetStack.length - 1];
    layer.hidden = false;
    layer.className = 'sheet-layer' + (top.opts.center ? ' center' : '');
    layer.innerHTML = sheetMarkup(top.opts);
    $$('[data-close-sheet]', layer).forEach(function (b) { b.addEventListener('click', function () { closeSheet(); }); });
    if (typeof top.opts.onMount === 'function') top.opts.onMount(layer);
    return layer;
  }

  function bindBackdrop() {
    var layer = $('#sheet-root');
    if (layer.__bound) return;
    layer.__bound = true;
    layer.addEventListener('mousedown', function (e) { if (e.target === layer) closeSheet(); });
    layer.addEventListener('touchstart', function (e) { if (e.target === layer) closeSheet(); }, { passive: true });
  }

  function focusSheet() {
    var layer = $('#sheet-root');
    var f = $('input:not([readonly]):not([type=hidden]), textarea:not([readonly]), select, .btn-primary', layer);
    if (f) { try { f.focus({ preventScroll: true }); } catch (e) { try { f.focus(); } catch (e2) {} } }
  }

  function openSheet(opts) {
    bindBackdrop();
    sheetStack.push({ opts: opts, prevFocus: document.activeElement });
    var layer = paintSheet();
    focusSheet();
    return layer;
  }

  // 用新内容替换当前弹层（例：新增类别后刷新管理列表）
  function replaceSheet(opts) {
    var top = sheetStack.pop();
    sheetStack.push({ opts: opts, prevFocus: (top && top.prevFocus) || document.activeElement });
    return paintSheet();
  }

  function closeSheet() {
    var top = sheetStack.pop();
    paintSheet();
    if (!sheetStack.length && top && top.prevFocus && top.prevFocus.focus) {
      try { top.prevFocus.focus({ preventScroll: true }); } catch (e) {}
    }
  }

  function closeAllSheets() {
    var bottom = sheetStack[0];
    sheetStack.length = 0;
    paintSheet();
    if (bottom && bottom.prevFocus && bottom.prevFocus.focus) {
      try { bottom.prevFocus.focus({ preventScroll: true }); } catch (e) {}
    }
  }

  function confirmSheet(opts) {
    openSheet({
      center: true,
      title: opts.title,
      sub: opts.sub,
      body: '<p style="font-size:14px;color:var(--ink-2);line-height:1.7">' + opts.body + '</p>',
      actions: '<button class="btn" type="button" data-close-sheet>取消</button>'
        + '<button class="btn ' + (opts.danger ? 'btn-danger' : 'btn-primary') + '" type="button" data-confirm-ok>' + esc(opts.confirmText || '确定') + '</button>',
      onMount: function (layer) {
        $('[data-confirm-ok]', layer).addEventListener('click', function () {
          closeSheet();
          if (opts.onConfirm) opts.onConfirm();
        });
      }
    });
  }

  /* ---------------- 轻提示 ---------------- */

  function toast(msg, opts) {
    var o = opts || {};
    var root = $('#toast-root');
    var node = document.createElement('div');
    node.className = 'toast' + (o.type ? ' ' + o.type : '');
    node.innerHTML = '<span>' + esc(msg) + '</span>';
    if (o.actionText) {
      var b = document.createElement('button');
      b.type = 'button';
      b.textContent = o.actionText;
      b.addEventListener('click', function () {
        if (o.onAction) o.onAction();
        remove();
      });
      node.appendChild(b);
    }
    root.appendChild(node);
    var timer = setTimeout(remove, o.duration || (o.actionText ? 5200 : 2600));
    function remove() {
      clearTimeout(timer);
      if (!node.parentNode) return;
      node.classList.add('fadeout');
      setTimeout(function () { if (node.parentNode) node.parentNode.removeChild(node); }, 260);
    }
  }

  /* ==========================================================
     账单页
     ========================================================== */

  var filters = { q: '', month: '', member: '', category: '', minText: '', maxText: '', sort: 'date-desc' };
  var ledgerBuilt = false;

  function setFilters(patch, rebuild) {
    Object.keys(patch).forEach(function (k) { filters[k] = patch[k]; });
    if (rebuild) renderLedger(true);
    else renderLedgerList();
  }

  function activeFilterCount() {
    var n = 0;
    if (filters.q) n++;
    if (filters.month) n++;
    if (filters.member) n++;
    if (filters.category) n++;
    if (filters.minText || filters.maxText) n++;
    if (filters.sort !== 'date-desc') n++;
    return n;
  }

  function renderLedger(forceRebuild) {
    var root = $('#view-ledger');
    if (!root) return;
    if (!forceRebuild && ledgerBuilt && $('#ledger-list')) { renderLedgerList(); return; }

    var act = document.activeElement;
    var keepCaret = act && act.id === 'l-search' ? act.selectionStart : -1;

    var months = Store.monthKeys();
    if (filters.month && months.indexOf(filters.month) < 0) filters.month = '';

    var p = [];
    p.push('<div class="card toolbar">'
      + '<div class="search-wrap">'
      + '<svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="6.5"/><path d="m16 16 4 4"/></svg>'
      + '<input class="text-input" id="l-search" type="search" placeholder="搜备注、类别、家人或金额" autocomplete="off" value="' + esc(filters.q) + '">'
      + '</div>'
      + '<div class="filter-row">'
      + selectHtml('l-month', '月份', filters.month, months.map(function (k) { return { v: k, t: Store.monthLabel(k) }; }))
      + selectHtml('l-member', '家庭成员', filters.member, Store.getState().members.map(function (m) { return { v: m, t: m }; }))
      + selectHtml('l-category', '类别', filters.category, Store.getState().categories.map(function (c) { return { v: c, t: c }; }))
      + '</div>'
      + '<div class="filter-row">'
      + '<button class="btn btn-sm" type="button" id="l-more">更多筛选' + (filters.minText || filters.maxText || filters.sort !== 'date-desc' ? ' · 已设置' : '') + '</button>'
      + (activeFilterCount() ? '<button class="link-btn" type="button" id="l-clear">清除筛选（' + activeFilterCount() + '）</button>' : '')
      + '</div>'
      + '</div>');

    p.push('<div class="filter-summary" id="l-summary"></div>');
    p.push('<div id="ledger-list"></div>');

    root.innerHTML = p.join('');
    ledgerBuilt = true;

    $('#l-search').addEventListener('input', function (e) { filters.q = e.target.value; renderLedgerList(); });
    ['l-month', 'l-member', 'l-category'].forEach(function (id) {
      var node = $('#' + id);
      if (!node) return;
      node.addEventListener('change', function (e) {
        filters[{ 'l-month': 'month', 'l-member': 'member', 'l-category': 'category' }[id]] = e.target.value;
        renderLedger(true);
      });
    });
    $('#l-more').addEventListener('click', openMoreFilters);
    var clr = $('#l-clear');
    if (clr) clr.addEventListener('click', function () {
      setFilters({ q: '', month: '', member: '', category: '', minText: '', maxText: '', sort: 'date-desc' }, true);
    });

    renderLedgerList();

    if (keepCaret >= 0) {
      var again = $('#l-search');
      if (again) { again.focus(); try { again.setSelectionRange(keepCaret, keepCaret); } catch (e) {} }
    }
  }

  function selectHtml(id, label, value, options) {
    var head = '<option value="">' + label + '：全部</option>';
    var body = options.map(function (o) {
      return '<option value="' + esc(o.v) + '"' + (o.v === value ? ' selected' : '') + '>' + esc(o.t) + '</option>';
    }).join('');
    return '<select class="select" id="' + id + '" aria-label="' + label + '">' + head + body + '</select>';
  }

  function renderLedgerList() {
    var box = $('#ledger-list');
    var sum = $('#l-summary');
    if (!box) return;
    if (filters.month && Store.monthKeys().indexOf(filters.month) < 0) filters.month = '';
    var res = Store.filterExpenses(filters);
    var list = res.list;

    if (sum) {
      sum.innerHTML = '<span>筛选出 <b class="num">' + list.length + '</b> 笔' + (activeFilterCount() ? '' : '（全部账单）') + '</span>'
        + '<span>合计 <b class="num">' + money(res.totalFen) + '</b></span>';
    }

    if (!list.length) {
      box.innerHTML = '<div class="empty"><svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="6.5"/><path d="m16 16 4 4"/></svg>'
        + '<p><strong>没有符合条件的账单</strong><br>换个关键词，或' + (activeFilterCount() ? '点上面的“清除筛选”试试' : '先去记一笔') + '</p></div>';
      return;
    }

    var groups = [];
    var current = null;
    list.forEach(function (e) {
      if (!current || current.date !== e.date) {
        current = { date: e.date, fen: 0, items: [] };
        groups.push(current);
      }
      current.items.push(e);
      current.fen += e.amountFen;
    });

    box.innerHTML = groups.map(function (g) {
      return '<section class="day-group">'
        + '<div class="day-head"><span class="d-label">' + esc(Store.dayLabel(g.date, Store.businessDate())) + '</span>'
        + '<span class="d-total">' + g.items.length + ' 笔 · ' + money(g.fen) + '</span></div>'
        + UI.billList(g.items, { showDate: false, q: filters.q })
        + '</section>';
    }).join('');

    UI.bindBillItems(box);
  }

  function openMoreFilters() {
    openSheet({
      title: '更多筛选',
      sub: '按金额区间或排序方式查找账单',
      body: '<div class="sheet-block"><p class="card-eyebrow">金额区间（元）</p>'
        + '<div class="filter-row">'
        + '<input class="text-input" id="m-min" type="text" inputmode="decimal" placeholder="最小，如 100" value="' + esc(filters.minText) + '">'
        + '<span style="color:var(--ink-3)">—</span>'
        + '<input class="text-input" id="m-max" type="text" inputmode="decimal" placeholder="最大，如 500" value="' + esc(filters.maxText) + '">'
        + '</div><p class="field-error" id="m-err" role="alert" hidden></p></div>'
        + '<div class="sheet-block"><p class="card-eyebrow">排序</p>'
        + '<div class="chip-row" id="m-sort">' + sortChip('date-desc', '时间：新 → 旧') + sortChip('date-asc', '时间：旧 → 新')
        + sortChip('amount-desc', '金额：大 → 小') + sortChip('amount-asc', '金额：小 → 大') + '</div></div>'
        + '<p class="hint" style="font-size:12px;color:var(--ink-3);margin-top:14px">提示：日期、成员、类别筛选可以在账单页上方直接选。</p>',
      actions: '<button class="btn" type="button" data-reset-more>清空条件</button>'
        + '<button class="btn btn-primary" type="button" data-apply-more>应用筛选</button>',
      onMount: function (layer) {
        var chosen = filters.sort;
        $$('[data-sort]', layer).forEach(function (c) {
          c.addEventListener('click', function () {
            chosen = c.getAttribute('data-sort');
            $$('[data-sort]', layer).forEach(function (x) { x.setAttribute('aria-pressed', String(x === c)); });
          });
        });
        $('[data-reset-more]', layer).addEventListener('click', function () {
          filters.minText = ''; filters.maxText = ''; chosen = 'date-desc';
          $('#m-min', layer).value = ''; $('#m-max', layer).value = '';
          $$('[data-sort]', layer).forEach(function (x) { x.setAttribute('aria-pressed', String(x.getAttribute('data-sort') === 'date-desc')); });
        });
        $('[data-apply-more]', layer).addEventListener('click', function () {
          var minV = $('#m-min', layer).value.trim(), maxV = $('#m-max', layer).value.trim();
          var err = $('#m-err', layer);
          var msg = '';
          if (minV) { var a = Store.parseAmountText(minV); if (!a.ok) msg = '最小金额：' + a.msg; }
          if (!msg && maxV) { var b = Store.parseAmountText(maxV); if (!b.ok) msg = '最大金额：' + b.msg; }
          if (!msg && minV && maxV) {
            var af = Store.parseAmountText(minV).fen, bf = Store.parseAmountText(maxV).fen;
            if (af > bf) msg = '最小金额不能大于最大金额';
          }
          if (msg) { err.textContent = msg; err.hidden = false; err.classList.add('shake'); setTimeout(function () { err.classList.remove('shake'); }, 320); return; }
          filters.minText = minV; filters.maxText = maxV; filters.sort = chosen;
          closeSheet();
          renderLedger(true);
        });
      }
    });
  }

  function sortChip(v, label) {
    return '<button class="chip" type="button" data-sort="' + v + '" aria-pressed="' + (filters.sort === v ? 'true' : 'false') + '">' + esc(label) + '</button>';
  }

  /* ==========================================================
     每日明细（点柱状图某一天）
     ========================================================== */

  function openDaySheet(dateStr) {
    var res = Store.filterExpenses({ month: dateStr.slice(0, 7) }).list.filter(function (e) { return e.date === dateStr; });
    var total = res.reduce(function (s, e) { return s + e.amountFen; }, 0);
    openSheet({
      title: Store.dayLabel(dateStr, Store.businessDate()),
      sub: res.length ? res.length + ' 笔 · 合计 ' + money(total) : '这一天没有记账',
      body: res.length
        ? UI.billList(res, { showDate: false })
        : '<div class="empty"><p>这一天没有记账记录。</p></div>',
      actions: '<button class="btn" type="button" data-close-sheet>关闭</button>'
        + '<button class="btn btn-primary" type="button" data-add-on-date="' + esc(dateStr) + '">这一天补记一笔</button>',
      onMount: function (layer) {
        UI.bindBillItems(layer);
        var b = $('[data-add-on-date]', layer);
        if (b) b.addEventListener('click', function () {
          closeAllSheets();
          global.App.prepareAdd(dateStr);
        });
      }
    });
  }

  /* ==========================================================
     编辑 / 删除一笔账单
     ========================================================== */

  function fenToText(fen) {
    return Math.floor(fen / 100) + '.' + Store.pad2(fen % 100);
  }

  function openEditor(id) {
    var st = Store.getState();
    var target = st.expenses.filter(function (e) { return e.id === id; })[0];
    if (!target) { toast('这笔账单已经被删掉了', { type: 'err' }); return; }

    var draft = {
      amountText: fenToText(target.amountFen),
      category: target.category,
      member: target.member,
      date: target.date,
      note: target.note
    };
    var needSave = false;
    if (st.categories.indexOf(draft.category) < 0) { st.categories.push(draft.category); needSave = true; }
    if (st.members.indexOf(draft.member) < 0) { st.members.push(draft.member); needSave = true; }
    if (needSave) Store.save();

    openSheet({
      title: '修改这笔账单',
      sub: '编号 ' + target.id + ' · 原金额 ' + money(target.amountFen),
      body: '<div class="sheet-block"><label class="card-eyebrow" for="e-amount">金额（元）</label>'
        + '<input class="text-input amount-text" id="e-amount" type="text" inputmode="decimal" value="' + esc(draft.amountText) + '">' 
        + '<p class="field-error" id="e-err-amount" hidden></p></div>'
        + '<div class="sheet-block"><p class="card-eyebrow">花在哪里</p><div class="chip-row" id="e-category">'
        + st.categories.map(function (c) { return chipBtn('cat', c, Store.categoryColor(c), c === draft.category, false); }).join('')
        + '</div><p class="field-error" id="e-err-category" hidden></p></div>'
        + '<div class="sheet-block"><p class="card-eyebrow">为哪位家人</p><div class="chip-row" id="e-member">'
        + st.members.map(function (m) { return chipBtn('mem', m, Store.memberColor(m), m === draft.member, true); }).join('')
        + '</div><p class="field-error" id="e-err-member" hidden></p></div>'
        + '<div class="sheet-block"><label class="card-eyebrow" for="e-date">日期</label>'
        + '<input class="text-input" id="e-date" type="date" max="' + Store.businessDate() + '" value="' + esc(draft.date) + '">'
        + '<p class="field-error" id="e-err-date" hidden></p></div>'
        + '<div class="sheet-block"><label class="card-eyebrow" for="e-note">备注</label>'
        + '<input class="text-input" id="e-note" type="text" maxlength="24" value="' + esc(draft.note) + '" placeholder="这笔钱用来做什么">'
        + '<p class="field-error" id="e-err-note" hidden></p></div>',
      actions: '<button class="btn btn-danger" type="button" data-del-bill>删除</button>'
        + '<button class="btn" type="button" data-close-sheet>取消</button>'
        + '<button class="btn btn-primary" type="button" data-save-bill>保存修改</button>',
      onMount: function (layer) {
        bindChips(layer, '#e-category', 'cat', draft, 'category');
        bindChips(layer, '#e-member', 'mem', draft, 'member');
        var amt = $('#e-amount', layer);
        amt.addEventListener('input', function () {
          var v = amt.value.trim();
          if (v.indexOf('.') === 0) { amt.value = '0' + v; v = amt.value; }
          var r = Store.parseAmountText(v);
          showErr('#e-err-amount', r.ok ? '' : r.msg);
        });
        $('#e-note', layer).addEventListener('input', function () { draft.note = $('#e-note', layer).value; });

        $('[data-save-bill]', layer).addEventListener('click', function () {
          draft.amountText = amt.value;
          draft.date = $('#e-date', layer).value;
          draft.note = $('#e-note', layer).value;
          var res = Store.updateExpense(id, draft);
          if (!res.ok) {
            if (res.errors && Object.keys(res.errors).length) paintErrors(res.errors, layer);
            toast(res.storageError || res.msg || '没有保存，请再检查一下', { type: 'err' });
            return;
          }
          closeAllSheets();
          global.App.refreshAll();
          toast('已修改：' + money(res.expense.amountFen), { type: 'ok' });
        });

        $('[data-del-bill]', layer).addEventListener('click', function () {
          confirmSheet({
            center: true,
            title: '删除这笔账单？',
            body: money(target.amountFen) + ' · ' + esc(target.category) + ' · ' + esc(target.member) + '<br>删除后可以从提示条里“撤销”。',
            confirmText: '确认删除',
            danger: true,
            onConfirm: function () {
              var res = Store.deleteExpense(id);
              if (!res.ok) { toast(res.msg || '删除失败', { type: 'err' }); return; }
              closeAllSheets();
              global.App.refreshAll();
              toast('已删除 ' + money(res.expense.amountFen), {
                actionText: '撤销',
                onAction: function () {
                  Store.restoreExpense(res.expense, res.index);
                  global.App.refreshAll();
                  toast('已恢复这笔账单', { type: 'ok' });
                }
              });
            }
          });
        });
      }
    });
  }

  function chipBtn(kind, name, color, active, isAvatar) {
    return '<button class="chip" type="button" data-chip-kind="' + kind + '" data-chip="' + esc(name) + '" aria-pressed="' + (active ? 'true' : 'false') + '">'
      + (isAvatar ? avatarSpan(name, color) : '<span class="dot" style="background:' + esc(color) + '"></span>')
      + esc(name) + '</button>';
  }

  function avatarSpan(name, color) {
    return '<span class="chip-avatar" style="background:' + esc(color) + ';width:20px;height:20px;font-size:11px">' + esc(Store.initial(name)) + '</span>';
  }

  function bindChips(layer, boxSel, kind, draft, field) {
    $$(boxSel + ' [data-chip]', layer).forEach(function (btn) {
      btn.addEventListener('click', function () {
        draft[field] = btn.getAttribute('data-chip');
        $$(boxSel + ' [data-chip]', layer).forEach(function (x) { x.setAttribute('aria-pressed', String(x === btn)); });
        showErr('#e-err-' + field, '');
      });
    });
  }

  function showErr(sel, msg) {
    var node = $(sel);
    if (!node) return;
    if (msg) { node.textContent = msg; node.hidden = false; }
    else { node.textContent = ''; node.hidden = true; }
  }

  function paintErrors(errors, layer) {
    ['amount', 'category', 'member', 'date', 'note'].forEach(function (k) {
      showErr('#e-err-' + k, errors && errors[k] ? errors[k] : '', layer);
    });
    var first = null;
    $$('.field-error', layer).forEach(function (n) { if (!n.hidden && !first) first = n; });
    if (first) {
      first.classList.add('shake');
      setTimeout(function () { first.classList.remove('shake'); }, 340);
    }
  }

  /* ==========================================================
     设置 / 成员与类别管理 / 数据备份
     ========================================================== */

/* ==========================================================
     首次使用说明
     ========================================================== */

  function guideOpts() {
    return {
      center: true,
      title: '欢迎使用我们家的账本',
      sub: '三个按钮就能用完全部功能',
      body: '<div class="set-list">'
        + setRow('g-add', '① 记一笔', '输入金额 → 选类别 → 选家人 → 保存，大概 5 秒')
        + setRow('g-overview', '② 看本月', '总花销、花在哪些方面、每位家人花了多少')
        + setRow('g-ledger', '③ 翻账单', '按月份、家人、类别或关键词找到旧账单，点一下就能改')
        + '</div>'
        + '<p style="font-size:12.5px;color:var(--ink-3);margin-top:12px;line-height:1.7">'
        + '账本只保存在这台设备的浏览器里，关掉网页也不会丢；想换设备可以用“设置 → 导出备份”。'
        + '现在看到的是示例账本，可以随时删除或改成自己家的。</p>',
      actions: '<button class="btn" type="button" data-guide-close>以后再看</button>'
        + '<button class="btn btn-primary" type="button" data-guide-add>现在记一笔</button>',
      onMount: function (layer) {
        $('[data-guide-close]', layer).addEventListener('click', function () { markSeen(); closeSheet(); });
        $('[data-guide-add]', layer).addEventListener('click', function () { markSeen(); closeAllSheets(); global.App.switchView('add'); });
        $$('[data-set]', layer).forEach(function (b) {
          b.addEventListener('click', function () {
            var k = b.getAttribute('data-set');
            markSeen();
            closeAllSheets();
            if (k === 'g-add') global.App.switchView('add');
            else if (k === 'g-overview') global.App.switchView('overview');
            else global.App.openLedger({});
          });
        });
      }
    };
  }

  function markSeen() {
    Store.getState().settings.guideSeen = true;
    Store.save();
  }

  function openGuide() { openSheet(guideOpts()); }

  function openSettings() {
    var st = Store.getState();
    var o = Store.overall();
    var theme = st.settings.theme;
    openSheet({
      title: '设置',
      sub: '账本保存在这台设备的浏览器里，不会上传',
      body: '<div class="set-list">'
        + setRow('m-member', '家庭成员', st.members.length + ' 位：' + st.members.join('、'))
        + setRow('m-category', '支出类别', st.categories.length + ' 个：' + st.categories.join('、'))
        + '</div>'
        + '<div class="sheet-block"><p class="card-eyebrow">外观</p>'
        + '<div class="chip-row" id="theme-row">'
        + themeChip('auto', '跟随系统') + themeChip('light', '浅色') + themeChip('dark', '深色')
        + '</div></div>'
        + '<div class="sheet-block"><p class="card-eyebrow">数据</p><div class="set-list">'
        + setRow('d-export', '导出备份', '复制文本或下载 JSON 文件')
        + setRow('d-import', '导入数据', '粘贴之前导出的 JSON 覆盖当前账本')
        + setRow('d-reset', '恢复示例数据', '把 ' + o.count + ' 笔当前账单换成最初的示例账本')
        + setRow('d-guide', '查看使用说明', '忘记按钮在哪里时可以再看一遍')
        + '</div></div>'
        + '<div class="sheet-block"><p class="card-eyebrow">账本概况</p>'
        + '<p style="font-size:13.5px;color:var(--ink-2);line-height:1.8">共 <b>' + o.count + '</b> 笔支出，合计 <b>' + money(o.totalFen) + '</b>，'
        + '覆盖 <b>' + o.months + '</b> 个月。<br>最早 ' + (o.firstDate || '—') + '，最近 ' + (o.lastDate || '—') + '。<br>'
        + '业务日期（今天）：<b>' + Store.businessDate() + '</b></p></div>',
      actions: '<button class="btn btn-primary" type="button" data-close-sheet>好，知道了</button>',
      onMount: function (layer) {
        $$('[data-theme]', layer).forEach(function (b) {
          b.addEventListener('click', function () {
            Store.setTheme(b.getAttribute('data-theme'));
            global.App.applyTheme();
            $$('[data-theme]', layer).forEach(function (x) { x.setAttribute('aria-pressed', String(x === b)); });
            toast('已切换到' + b.textContent.trim() + '模式');
          });
        });
        $('[data-set="m-member"]', layer).addEventListener('click', function () { openManage('member'); });
        $('[data-set="m-category"]', layer).addEventListener('click', function () { openManage('category'); });
        $('[data-set="d-export"]', layer).addEventListener('click', function () { openExport(); });
        $('[data-set="d-import"]', layer).addEventListener('click', function () { openImport(); });
        $('[data-set="d-guide"]', layer).addEventListener('click', function () { closeSheet(); openGuide(); });
        $('[data-set="d-reset"]', layer).addEventListener('click', function () {
          confirmSheet({
            center: true, title: '恢复示例数据？', danger: true, confirmText: '覆盖并恢复',
            body: '当前记的 ' + Store.overall().count + ' 笔账单会被最初的示例账本替换，这个操作不能撤销。<br>建议先在“导出备份”里复制一份。',
            onConfirm: function () {
              var res = Store.resetSample();
              if (!res.ok) { toast(res.msg || '恢复失败', { type: 'err' }); return; }
              closeAllSheets();
              global.App.refreshAll(true);
              toast('已恢复到示例账本', { type: 'ok' });
            }
          });
        });
      }
    });
  }

  function setRow(key, title, desc) {
    return '<button class="set-row" type="button" data-set="' + key + '">'
      + '<span class="sr-main"><span class="sr-title">' + esc(title) + '</span><span class="sr-desc">' + esc(desc) + '</span></span>'
      + '<svg viewBox="0 0 24 24"><path d="m9 5 7 7-7 7"/></svg></button>';
  }

  function themeChip(v, label) {
    var cur = Store.getState().settings.theme;
    return '<button class="chip" type="button" data-theme="' + v + '" aria-pressed="' + (cur === v ? 'true' : 'false') + '">' + esc(label) + '</button>';
  }

  function manageOpts(kind) {
    var st = Store.getState();
    var list = kind === 'member' ? st.members : st.categories;
    var label = kind === 'member' ? '家庭成员' : '支出类别';
    var colorFn = kind === 'member' ? Store.memberColor : Store.categoryColor;

    return {
      title: '管理' + label,
      sub: '新增的' + label + '会立刻出现在记账和统计里',
      body: '<div class="manage-list">'
        + list.map(function (name) {
            var used = Store.usageCount(kind, name);
            return '<div class="manage-row">'
              + (kind === 'member' ? avatarSpan(name, colorFn(name)) : '<span class="dot" style="background:' + esc(colorFn(name)) + '"></span>')
              + '<span class="name">' + esc(name) + '</span>'
              + '<span class="cnt">' + used + ' 笔</span>'
              + '<button class="btn btn-sm" type="button" data-mg-del="' + esc(name) + '"' + (used > 0 || list.length <= 1 ? ' disabled' : '') + '>移除</button>'
              + '</div>';
          }).join('')
        + '</div>'
        + '<div class="add-inline">'
        + '<input class="text-input" id="mg-new" type="text" maxlength="8" placeholder="新增' + label + '，最多 8 个字">'
        + '<button class="btn btn-primary btn-sm" type="button" id="mg-add">添加</button>'
        + '</div><p class="field-error" id="mg-err" role="alert" hidden></p>'
        + '<p class="hint" style="font-size:12px;color:var(--ink-3);margin-top:10px">已有账单在用' + label + '不能移除，避免统计里丢掉东西。</p>',
      actions: '<button class="btn" type="button" data-back-to-settings>返回设置</button>'
        + '<button class="btn btn-primary" type="button" data-close-sheet>完成</button>',
      onMount: function (layer) {
        var back = $('[data-back-to-settings]', layer);
        if (back) back.addEventListener('click', function () { closeSheet(); openSettings(); });

        function fail(msg) {
          var err = $('#mg-err', layer);
          err.textContent = msg; err.hidden = false;
          err.classList.add('shake');
          setTimeout(function () { err.classList.remove('shake'); }, 320);
        }

        function doAdd() {
          var input = $('#mg-new', layer);
          var res = kind === 'member' ? Store.addMember(input.value) : Store.addCategory(input.value);
          if (!res.ok) { fail(res.msg); return; }
          toast('已添加“' + res.name + '”', { type: 'ok' });
          global.App.refreshAll();
          replaceSheet(manageOpts(kind));
        }

        $('#mg-add', layer).addEventListener('click', doAdd);
        $('#mg-new', layer).addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); doAdd(); } });

        $$('[data-mg-del]', layer).forEach(function (b) {
          if (b.disabled) return;
          b.addEventListener('click', function () {
            var name = b.getAttribute('data-mg-del');
            var res = Store.removeItem(kind, name);
            if (!res.ok) { fail(res.msg); return; }
            toast('已移除“' + name + '”', { type: 'ok' });
            global.App.refreshAll();
            replaceSheet(manageOpts(kind));
          });
        });
      }
    };
  }

  function openManage(kind) { openSheet(manageOpts(kind)); }

  function openExport() {
    var text = Store.exportText();
    openSheet({
      title: '导出备份',
      sub: '共 ' + Store.getState().expenses.length + ' 笔账单',
      body: '<textarea class="text-input" id="ex-text" rows="10" readonly spellcheck="false">' + esc(text) + '</textarea>'
        + '<p class="hint" style="font-size:12px;color:var(--ink-3);margin-top:8px">可以下载成文件保存，也可以全选复制后存到备忘录里。</p>',
      actions: '<button class="btn" type="button" data-copy>复制</button>'
        + '<button class="btn btn-primary" type="button" data-download>下载 JSON</button>',
      onMount: function (layer) {
        $('[data-copy]', layer).addEventListener('click', function () {
          var ta = $('#ex-text', layer);
          ta.focus(); ta.select();
          var done = false;
          try { done = document.execCommand && document.execCommand('copy'); } catch (e) { done = false; }
          if (navigator.clipboard && navigator.clipboard.writeText) {
            navigator.clipboard.writeText(ta.value).then(function () { toast('已复制备份内容', { type: 'ok' }); },
              function () { toast(done ? '已复制备份内容' : '请长按文本框全选后手动复制'); });
          } else {
            toast(done ? '已复制备份内容' : '请长按文本框全选后手动复制');
          }
        });
        $('[data-download]', layer).addEventListener('click', function () {
          try {
            var blob = new Blob([text], { type: 'application/json' });
            var a = document.createElement('a');
            a.href = URL.createObjectURL(blob);
            a.download = '家庭账本-' + Store.businessDate() + '.json';
            document.body.appendChild(a); a.click();
            setTimeout(function () { URL.revokeObjectURL(a.href); document.body.removeChild(a); }, 400);
            toast('已开始下载备份', { type: 'ok' });
          } catch (e) { toast('下载失败，请改用“复制”', { type: 'err' }); }
        });
      }
    });
  }

  function openImport() {
    openSheet({
      title: '导入数据',
      sub: '粘贴之前导出的 JSON，会覆盖当前账本',
      body: '<textarea class="text-input" id="im-text" rows="10" placeholder="例：{ &quot;expenses&quot;: [ ... ] }" spellcheck="false"></textarea>'
        + '<p class="field-error" id="im-err" role="alert" hidden></p>',
      actions: '<button class="btn" type="button" data-close-sheet>取消</button>'
        + '<button class="btn btn-primary" type="button" data-do-import>导入</button>',
      onMount: function (layer) {
        $('[data-do-import]', layer).addEventListener('click', function () {
          var raw = $('#im-text', layer).value;
          if (!raw.trim()) { showErr('#im-err', '请先粘贴内容'); return; }
          var res = Store.importText(raw);
          if (!res.ok) { showErr('#im-err', res.msg); return; }
          closeSheet();
          global.App.refreshAll(true);
          toast('已导入 ' + res.count + ' 笔账单', { type: 'ok' });
        });
      }
    });
  }

  global.UI = Object.assign(global.UI || {}, {
    renderLedger: renderLedger,
    renderLedgerList: renderLedgerList,
    setFilters: function (patch, rebuild) { setFilters(patch, rebuild); },
    getFilters: function () { return Object.assign({}, filters); },
    resetLedgerShell: function () { ledgerBuilt = false; },
    openSheet: openSheet,
    closeSheet: closeSheet,
    replaceSheet: replaceSheet,
    closeAllSheets: closeAllSheets,
    sheetOpen: function () { return sheetStack.length > 0; },
    confirmSheet: confirmSheet,
    toast: toast,
    openEditor: openEditor,
    openDaySheet: openDaySheet,
    openSettings: openSettings,
    openGuide: openGuide,
    openManage: openManage,
    openExport: openExport,
    openImport: openImport,
    chipBtn: chipBtn,
    showErr: showErr,
    paintErrors: paintErrors,
    fenToText: fenToText,
    avatarSpan: avatarSpan
  });
})(window);
