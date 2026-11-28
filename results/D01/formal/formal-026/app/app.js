(function () {
  'use strict';

  const $ = sel => document.querySelector(sel);

  const CAT_META = {
    '\u9910\u996e': { icon: '\ud83c\udf5c', color: '#f76707' },
    '\u65e5\u7528': { icon: '\ud83e\uddfa', color: '#1098ad' },
    '\u4ea4\u901a': { icon: '\ud83d\ude8c', color: '#7048e8' },
    '\u6559\u80b2': { icon: '\ud83d\udcda', color: '#f59f00' },
    '\u5065\u5eb7': { icon: '\ud83d\udc8a', color: '#e64980' },
    '\u5c45\u4f4f': { icon: '\ud83c\udfe0', color: '#37b24d' }
  };
  const CAT_FALLBACK = { icon: '\ud83d\udce6', color: '#868e96' };
  const MEMBER_COLORS = ['#4c6ef5', '#f76707', '#12b886', '#e64980', '#7048e8', '#1098ad'];

  function catMeta(c) { return CAT_META[c] || CAT_FALLBACK; }

  const App = { state: null, view: 'add', viewMonth: '', listQuery: '' };
  let addFormApi = null, sheetFormApi = null, editingId = null;

  const fmt = fen => Store.formatFen(fen);

  function memberColor(m) {
    const i = App.state.members.indexOf(m);
    return MEMBER_COLORS[(i < 0 ? 0 : i) % MEMBER_COLORS.length];
  }

  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, c => (
      { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
    ));
  }

  function weekday(dateStr) {
    const names = ['\u5468\u65e5', '\u5468\u4e00', '\u5468\u4e8c', '\u5468\u4e09', '\u5468\u56db', '\u5468\u4e94', '\u5468\u516d'];
    const d = new Date(dateStr + 'T00:00:00');
    return names[d.getDay()];
  }

  function monthShort() { return parseInt(App.viewMonth.split('-')[1], 10) + '\u6708'; }

  let toastTimer = null;
  function showToast(msg) {
    const t = $('#toast');
    t.textContent = msg;
    t.hidden = false;
    requestAnimationFrame(() => t.classList.add('show'));
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      t.classList.remove('show');
      setTimeout(() => { t.hidden = true; }, 250);
    }, 2200);
  }

  /* ---------- expense form builder ---------- */

  function buildExpenseForm(host) {
    const st = App.state;
    host.innerHTML =
      '<div class="field" data-w="amount">' +
        '<label>\u91d1\u989d</label>' +
        '<div class="amount-input"><span class="yen">\u00a5</span>' +
        '<input type="text" inputmode="decimal" autocomplete="off" placeholder="0.00" data-f="amount" aria-label="\u91d1\u989d"></div>' +
        '<div class="field-error" data-e="amount"></div>' +
      '</div>' +
      '<div class="field" data-w="category">' +
        '<label>\u7c7b\u522b</label>' +
        '<div class="chip-grid" data-f="category">' +
          st.categories.map(c => {
            const m = catMeta(c);
            return '<button type="button" class="chip" data-v="' + escapeHtml(c) + '">' +
              '<span>' + m.icon + '</span>' + escapeHtml(c) + '</button>';
          }).join('') +
        '</div>' +
        '<div class="field-error" data-e="category"></div>' +
      '</div>' +
      '<div class="field" data-w="member">' +
        '<label>\u8c01\u82b1\u7684</label>' +
        '<div class="chip-row" data-f="member">' +
          st.members.map(m =>
            '<button type="button" class="chip" data-v="' + escapeHtml(m) + '">' +
            '<span class="dot" style="background:' + memberColor(m) + '"></span>' + escapeHtml(m) + '</button>'
          ).join('') +
        '</div>' +
        '<div class="field-error" data-e="member"></div>' +
      '</div>' +
      '<div class="field-row">' +
        '<div class="field date-field" data-w="date">' +
          '<label>\u65e5\u671f</label>' +
          '<input type="date" data-f="date" aria-label="\u65e5\u671f">' +
          '<div class="field-error" data-e="date"></div>' +
        '</div>' +
        '<div class="field note-field">' +
          '<label>\u5907\u6ce8 <span class="dim">\uff08\u53ef\u9009\uff09</span></label>' +
          '<input type="text" class="text-input" maxlength="30" placeholder="\u5982\uff1a\u8d85\u5e02\u4e70\u83dc" autocomplete="off" data-f="note" aria-label="\u5907\u6ce8">' +
        '</div>' +
      '</div>';

    const amountInput = host.querySelector('[data-f="amount"]');
    const dateInput = host.querySelector('[data-f="date"]');
    const noteInput = host.querySelector('[data-f="note"]');
    const sel = { category: null, member: null };

    function syncChips() {
      host.querySelectorAll('[data-f="category"] .chip').forEach(b =>
        b.classList.toggle('selected', b.dataset.v === sel.category));
      host.querySelectorAll('[data-f="member"] .chip').forEach(b =>
        b.classList.toggle('selected', b.dataset.v === sel.member));
    }

    function clearError(name) {
      const w = host.querySelector('[data-w="' + name + '"]');
      if (w) w.classList.remove('has-error');
    }

    host.querySelectorAll('[data-f="category"] .chip').forEach(b => b.addEventListener('click', () => {
      sel.category = b.dataset.v; syncChips(); clearError('category');
    }));
    host.querySelectorAll('[data-f="member"] .chip').forEach(b => b.addEventListener('click', () => {
      sel.member = b.dataset.v; syncChips(); clearError('member');
    }));
    amountInput.addEventListener('input', () => clearError('amount'));
    dateInput.addEventListener('input', () => clearError('date'));

    function setError(name, msg) {
      const w = host.querySelector('[data-w="' + name + '"]');
      if (!w) return;
      w.classList.add('has-error');
      w.querySelector('[data-e="' + name + '"]').textContent = msg;
    }

    const api = {
      reset() {
        amountInput.value = '';
        noteInput.value = '';
        dateInput.value = st.businessDate;
        sel.category = null; sel.member = null;
        syncChips();
        host.querySelectorAll('.field').forEach(f => f.classList.remove('has-error'));
      },
      fill(e) {
        amountInput.value = (e.amount_fen / 100).toFixed(2);
        noteInput.value = e.note || '';
        dateInput.value = e.date;
        sel.category = e.category; sel.member = e.member;
        syncChips();
        host.querySelectorAll('.field').forEach(f => f.classList.remove('has-error'));
      },
      read() {
        host.querySelectorAll('.field').forEach(f => f.classList.remove('has-error'));
        const values = {};
        let ok = true, firstBad = null;
        function fail(name, msg, el) {
          setError(name, msg); ok = false;
          if (!firstBad) firstBad = el;
        }
        const raw = amountInput.value.trim();
        if (!raw) {
          fail('amount', '\u8bf7\u8f93\u5165\u91d1\u989d', amountInput);
        } else {
          const fen = Store.parseAmountToFen(raw);
          if (fen === null) fail('amount', '\u91d1\u989d\u683c\u5f0f\u4e0d\u6b63\u786e\uff0c\u6700\u591a\u4fdd\u7559\u4e24\u4f4d\u5c0f\u6570\uff0c\u5982 12.50', amountInput);
          else if (fen === 0) fail('amount', '\u91d1\u989d\u9700\u5927\u4e8e 0', amountInput);
          else values.amount_fen = fen;
        }
        if (!sel.category) fail('category', '\u8bf7\u9009\u62e9\u7c7b\u522b', null);
        else values.category = sel.category;
        if (!sel.member) fail('member', '\u8bf7\u9009\u62e9\u8c01\u82b1\u7684', null);
        else values.member = sel.member;
        const dv = dateInput.value;
        if (!dv) {
          fail('date', '\u8bf7\u9009\u62e9\u65e5\u671f', dateInput);
        } else if (!/^\d{4}-\d{2}-\d{2}$/.test(dv)) {
          fail('date', '\u65e5\u671f\u683c\u5f0f\u4e0d\u6b63\u786e', dateInput);
        } else {
          const p = dv.split('-').map(Number);
          const dt = new Date(p[0], p[1] - 1, p[2]);
          if (dt.getFullYear() !== p[0] || dt.getMonth() !== p[1] - 1 || dt.getDate() !== p[2])
            fail('date', '\u65e5\u671f\u4e0d\u5b58\u5728\uff0c\u8bf7\u91cd\u65b0\u9009\u62e9', dateInput);
          else values.date = dv;
        }
        values.note = noteInput.value.trim();
        if (firstBad) firstBad.focus();
        return { ok: ok, values: values };
      }
    };
    api.reset();
    return api;
  }

  /* ---------- views ---------- */

  function monthNavHtml() {
    return '<div class="month-nav">' +
      '<button type="button" class="nav-btn" data-d="-1" aria-label="\u4e0a\u4e2a\u6708">\u2039</button>' +
      '<div class="nav-month">' + Store.monthLabel(App.viewMonth) + '</div>' +
      '<button type="button" class="nav-btn" data-d="1" aria-label="\u4e0b\u4e2a\u6708">\u203a</button>' +
      '</div>';
  }

  function wireMonthNav(host, rerender) {
    host.querySelectorAll('.nav-btn').forEach(b => b.addEventListener('click', () => {
      App.viewMonth = Store.shiftMonth(App.viewMonth, parseInt(b.dataset.d, 10));
      rerender();
    }));
  }

  function wireGoto(host) {
    host.querySelectorAll('[data-goto]').forEach(b => b.addEventListener('click', () => switchView(b.dataset.goto)));
  }

  function emptyHtml(title, sub, cta) {
    return '<div class="card empty"><span class="empty-icon">\ud83d\uddd2\ufe0f</span>' +
      '<h3>' + escapeHtml(title) + '</h3><p>' + escapeHtml(sub) + '</p>' +
      (cta ? '<button type="button" class="btn-ghost" data-goto="add">\u53bb\u8bb0\u4e00\u7b14</button>' : '') +
      '</div>';
  }

  function entryHtml(e, fullDate) {
    const m = catMeta(e.category);
    const note = e.note || e.category;
    return '<button type="button" class="entry" data-id="' + e.id + '">' +
      '<span class="entry-icon" style="background:' + m.color + '1f">' + m.icon + '</span>' +
      '<span class="entry-main"><span class="entry-note">' + escapeHtml(note) + '</span>' +
      '<span class="entry-meta">' + escapeHtml(e.category) + ' \u00b7 ' + escapeHtml(e.member) +
      (fullDate ? '' : '') + '</span></span>' +
      '<span class="entry-amount">' + fmt(e.amount_fen) + '</span>' +
      '</button>';
  }

  function groupsHtml(list, fullDate) {
    const groups = [];
    let cur = null;
    for (const e of list) {
      if (!cur || cur.date !== e.date) { cur = { date: e.date, items: [], total: 0 }; groups.push(cur); }
      cur.items.push(e); cur.total += e.amount_fen;
    }
    return groups.map(g => {
      const p = g.date.split('-').map(Number);
      const label = fullDate
        ? p[0] + '\u5e74' + p[1] + '\u6708' + p[2] + '\u65e5 ' + weekday(g.date)
        : p[1] + '\u6708' + p[2] + '\u65e5 ' + weekday(g.date);
      return '<div class="day-group"><div class="day-head"><span>' + label + '</span>' +
        '<span class="day-total">' + fmt(g.total) + '</span></div>' +
        '<div class="card entry-list">' + g.items.map(e => entryHtml(e, fullDate)).join('') + '</div></div>';
    }).join('');
  }

  function renderAddView() {
    const host = $('#view-add');
    host.innerHTML =
      '<div class="page-head"><h1>\u8bb0\u4e00\u7b14</h1>' +
      '<p class="sub">\u5341\u51e0\u79d2\u8bb0\u4e0b\u4e00\u7b14\u652f\u51fa\uff0c\u6708\u5e95\u4e0d\u518d\u7cca\u6d82</p></div>' +
      '<div class="card"><form id="add-form" novalidate></form>' +
      '<button type="button" id="add-save" class="btn-primary">\u4fdd\u5b58\u8fd9\u7b14\u652f\u51fa</button></div>';
    addFormApi = buildExpenseForm($('#add-form'));
    $('#add-save').addEventListener('click', () => {
      const r = addFormApi.read();
      if (!r.ok) return;
      const e = Store.add(App.state, r.values);
      App.viewMonth = e.date.slice(0, 7);
      addFormApi.reset();
      showToast('\u5df2\u8bb0\u4e0b ' + fmt(e.amount_fen) + ' \u00b7 ' + e.category);
    });
    $('#add-form').addEventListener('submit', ev => {
      ev.preventDefault();
      $('#add-save').click();
    });
  }

  function renderListView() {
    const host = $('#view-list');
    const q = App.listQuery;
    host.innerHTML =
      '<div class="page-head"><h1>\u8d26\u5355</h1>' +
      '<p class="sub">\u70b9\u51fb\u4efb\u4e00\u8d26\u5355\u5373\u53ef\u4fee\u6539\u6216\u5220\u9664</p></div>' +
      monthNavHtml() +
      '<div class="search-box"><input id="search-input" type="search" placeholder="\u641c\u7d22\u5907\u6ce8\u3001\u6210\u5458\u3001\u7c7b\u522b\u6216\u91d1\u989d\u2026" value="' + escapeHtml(q) + '">' +
      (q ? '<button type="button" id="search-clear" class="clear-btn" aria-label="\u6e05\u9664">\u2715</button>' : '') +
      '</div>' +
      '<div id="list-body"></div>';

    const input = $('#search-input');
    input.addEventListener('input', () => {
      App.listQuery = input.value;
      const pos = input.selectionStart;
      renderListView();
      const ni = $('#search-input');
      ni.focus();
      try { ni.setSelectionRange(pos, pos); } catch (e) { /* type=search */ }
    });
    const clearBtn = $('#search-clear');
    if (clearBtn) clearBtn.addEventListener('click', () => { App.listQuery = ''; renderListView(); });
    wireMonthNav(host, renderListView);

    const body = $('#list-body');
    if (q.trim()) {
      const results = Store.search(App.state, q);
      body.innerHTML = results.length
        ? '<div class="list-hint">\u5168\u90e8\u65f6\u95f4\u4e2d\u627e\u5230 ' + results.length + ' \u7b14\u4e0e\u300c' + escapeHtml(q.trim()) + '\u300d\u76f8\u5173\u7684\u8d26\u5355</div>' + groupsHtml(results, true)
        : emptyHtml('\u6ca1\u6709\u627e\u5230\u5339\u914d\u7684\u8d26\u5355', '\u6362\u4e2a\u5173\u952e\u8bcd\u8bd5\u8bd5\uff0c\u6216\u70b9\u53f3\u4e0a\u89d2 \u2715 \u6e05\u9664\u641c\u7d22', false);
    } else {
      const monthList = Store.byMonth(App.state, App.viewMonth);
      body.innerHTML = monthList.length
        ? '<div class="card month-summary"><div><div class="ms-label">' + monthShort() + '\u652f\u51fa</div>' +
          '<div class="ms-value">' + fmt(Store.total(monthList)) + '</div></div>' +
          '<div class="ms-count">\u5171 ' + monthList.length + ' \u7b14</div></div>' +
          groupsHtml(monthList, false)
        : emptyHtml(monthShort() + '\u8fd8\u6ca1\u6709\u8d26\u5355', '\u8bb0\u4e0b\u7b2c\u4e00\u7b14\u5427', true);
    }
    wireGoto(body);
    body.querySelectorAll('.entry').forEach(el =>
      el.addEventListener('click', () => openSheet(el.dataset.id)));
  }

  function compareHtml(cur, prev) {
    if (prev <= 0) return cur > 0 ? ' \u00b7 \u4e0a\u6708\u65e0\u652f\u51fa\u8bb0\u5f55' : '';
    const pct = (cur - prev) / prev * 100;
    if (Math.abs(pct) < 0.05) return ' \u00b7 \u4e0e\u4e0a\u6708\u6301\u5e73';
    const cls = pct > 0 ? 'up' : 'down';
    const arrow = pct > 0 ? '\u2191' : '\u2193';
    return ' \u00b7 <span class="' + cls + '">\u6bd4\u4e0a\u6708' + arrow + Math.abs(pct).toFixed(1) + '%</span>';
  }

  function donutSvg(items, totalFen) {
    const R = 54, C = 2 * Math.PI * R;
    let acc = 0;
    const segs = items.map(it => {
      const frac = it.total / totalFen;
      const len = Math.max(frac * C - 1.5, 0.5);
      const seg = '<circle cx="70" cy="70" r="' + R + '" fill="none" stroke="' + catMeta(it.key).color +
        '" stroke-width="18" stroke-dasharray="' + len.toFixed(2) + ' ' + (C - len).toFixed(2) +
        '" stroke-dashoffset="' + (-acc).toFixed(2) + '"/>';
      acc += frac * C;
      return seg;
    }).join('');
    const totalText = fmt(totalFen).replace(/\.\d+$/, '');
    return '<svg viewBox="0 0 140 140" class="donut" role="img" aria-label="\u7c7b\u522b\u5360\u6bd4">' +
      '<g transform="rotate(-90 70 70)">' + segs + '</g>' +
      '<text x="70" y="68" text-anchor="middle" class="donut-total">' + totalText + '</text>' +
      '<text x="70" y="86" text-anchor="middle" class="donut-label">\u603b\u652f\u51fa</text></svg>';
  }

  function legendRow(c, totalFen) {
    const m = catMeta(c.key);
    const pct = totalFen ? c.total / totalFen * 100 : 0;
    return '<div class="legend-row">' +
      '<span class="legend-icon" style="background:' + m.color + '1f">' + m.icon + '</span>' +
      '<span class="legend-name">' + escapeHtml(c.key) + '</span>' +
      '<span class="legend-val">' + fmt(c.total) + '</span>' +
      '<span class="legend-pct">' + pct.toFixed(1) + '%</span></div>';
  }

  function memberRow(m, totalFen) {
    const color = memberColor(m.key);
    const pct = totalFen ? m.total / totalFen * 100 : 0;
    return '<div class="bar-row">' +
      '<span class="bar-name"><span class="dot" style="background:' + color + '"></span>' + escapeHtml(m.key) + '</span>' +
      '<span class="bar-track"><span class="bar-fill" style="width:' + pct.toFixed(1) + '%;background:' + color + '"></span></span>' +
      '<span class="bar-val">' + fmt(m.total) + '<em>' + pct.toFixed(0) + '%</em></span></div>';
  }

  function renderStats() {
    const host = $('#view-stats');
    host.innerHTML =
      '<div class="page-head"><h1>\u6708\u62a5</h1>' +
      '<p class="sub">\u4e00\u773c\u770b\u61c2\u8fd9\u4e2a\u6708\u7684\u94b1\u82b1\u5728\u54ea</p></div>' +
      monthNavHtml() + '<div id="stats-body"></div>';
    wireMonthNav(host, renderStats);

    const body = $('#stats-body');
    const cur = Store.byMonth(App.state, App.viewMonth);
    if (!cur.length) {
      body.innerHTML = emptyHtml(monthShort() + '\u8fd8\u6ca1\u6709\u652f\u51fa', '\u8bb0\u5f55\u8d26\u5355\u540e\uff0c\u8fd9\u91cc\u4f1a\u81ea\u52a8\u751f\u6210\u6708\u5ea6\u62a5\u544a', true);
      wireGoto(body);
      return;
    }
    const curTotal = Store.total(cur);
    const prevTotal = Store.total(Store.byMonth(App.state, Store.shiftMonth(App.viewMonth, -1)));
    const cats = Store.groupSum(cur, 'category');
    const members = Store.groupSum(cur, 'member');

    body.innerHTML =
      '<div class="card total-card">' +
        '<div class="total-label">' + monthShort() + '\u603b\u652f\u51fa</div>' +
        '<div class="total-value">' + fmt(curTotal) + '</div>' +
        '<div class="total-sub">\u5171 ' + cur.length + ' \u7b14' + compareHtml(curTotal, prevTotal) + '</div>' +
        '<div class="total-hint">\ud83d\udca1 \u82b1\u5f97\u6700\u591a\u7684\u662f\u300c' + escapeHtml(cats[0].key) + '\u300d\uff0c\u5171 ' + fmt(cats[0].total) + '</div>' +
      '</div>' +
      '<div class="card"><h2>\u6309\u7c7b\u522b</h2><div class="cat-layout">' +
        donutSvg(cats, curTotal) +
        '<div class="legend">' + cats.map(c => legendRow(c, curTotal)).join('') + '</div>' +
      '</div></div>' +
      '<div class="card"><h2>\u6309\u6210\u5458</h2>' +
        members.map(m => memberRow(m, curTotal)).join('') +
      '</div>';
  }

  /* ---------- edit sheet ---------- */

  function openSheet(id) {
    const e = App.state.expenses.find(x => x.id === id);
    if (!e) return;
    editingId = id;
    sheetFormApi = buildExpenseForm($('#sheet-form'));
    sheetFormApi.fill(e);
    $('#sheet-backdrop').hidden = false;
  }

  function closeSheet() {
    $('#sheet-backdrop').hidden = true;
    editingId = null; sheetFormApi = null;
  }

  function renderCurrent() {
    if (App.view === 'list') renderListView();
    else if (App.view === 'stats') renderStats();
  }

  /* ---------- navigation ---------- */

  function switchView(v) {
    App.view = v;
    document.querySelectorAll('#tabbar .tab').forEach(b => b.classList.toggle('active', b.dataset.view === v));
    document.querySelectorAll('.view').forEach(s => s.classList.toggle('active', s.id === 'view-' + v));
    if (v === 'list') renderListView();
    else if (v === 'stats') renderStats();
    window.scrollTo(0, 0);
  }

  /* ---------- boot ---------- */

  async function boot() {
    let state;
    try {
      state = await Store.init(url =>
        fetch(url, { cache: 'no-store' }).then(r => {
          if (!r.ok) throw new Error('HTTP ' + r.status);
          return r.json();
        }));
    } catch (err) {
      $('#splash').innerHTML =
        '<div class="fatal"><h2>\u65e0\u6cd5\u52a0\u8f7d\u8d26\u672c\u6570\u636e</h2>' +
        '<p>\u8bf7\u5728\u9879\u76ee\u76ee\u5f55\u4e0b\u542f\u52a8\u672c\u5730\u670d\u52a1\u5668\u540e\u518d\u6253\u5f00\uff1a</p>' +
        '<code>python3 -m http.server</code>' +
        '<p>\u7136\u540e\u8bbf\u95ee http://localhost:8000</p></div>';
      return;
    }
    App.state = state;
    App.viewMonth = state.businessDate.slice(0, 7);

    $('#splash').style.display = 'none';
    $('#app').hidden = false;

    document.querySelectorAll('#tabbar .tab').forEach(b =>
      b.addEventListener('click', () => switchView(b.dataset.view)));

    $('#sheet-close').addEventListener('click', closeSheet);
    $('#sheet-backdrop').addEventListener('click', ev => {
      if (ev.target === $('#sheet-backdrop')) closeSheet();
    });
    $('#sheet-save').addEventListener('click', () => {
      if (!sheetFormApi || !editingId) return;
      const r = sheetFormApi.read();
      if (!r.ok) return;
      Store.update(App.state, editingId, r.values);
      App.viewMonth = r.values.date.slice(0, 7);
      closeSheet();
      renderCurrent();
      showToast('\u8d26\u5355\u5df2\u66f4\u65b0');
    });
    $('#sheet-delete').addEventListener('click', () => {
      if (!editingId) return;
      if (!window.confirm('\u786e\u5b9a\u5220\u9664\u8fd9\u7b14\u8d26\u5355\u5417\uff1f\u5220\u9664\u540e\u65e0\u6cd5\u6062\u590d\u3002')) return;
      Store.remove(App.state, editingId);
      closeSheet();
      renderCurrent();
      showToast('\u5df2\u5220\u9664\u8fd9\u7b14\u8d26\u5355');
    });
    window.addEventListener('keydown', ev => {
      if (ev.key === 'Escape' && editingId) closeSheet();
    });

    renderAddView();
    switchView('add');
  }

  document.addEventListener('DOMContentLoaded', boot);
})();
