(function () {
  'use strict';

  var STORAGE_KEY = 'familyLedger.v1';

  var CATEGORY_COLORS = {
    '\u9910\u996e': '#f97316',
    '\u65e5\u7528': '#14b8a6',
    '\u4ea4\u901a': '#3b82f6',
    '\u6559\u80b2': '#a855f7',
    '\u5065\u5eb7': '#ef4444',
    '\u5c45\u4f4f': '#eab308'
  };
  var PALETTE = ['#f97316', '#14b8a6', '#3b82f6', '#a855f7', '#ef4444', '#eab308', '#ec4899', '#64748b'];
  var MEMBER_COLORS = ['#ec4899', '#3b82f6', '#22c55e', '#f59e0b', '#8b5cf6', '#64748b'];

  function categoryColor(name) {
    if (CATEGORY_COLORS[name]) return CATEGORY_COLORS[name];
    var names = state.data ? state.data.categories : [];
    var i = names.indexOf(name);
    return PALETTE[(i < 0 ? 0 : i) % PALETTE.length];
  }
  function memberColor(name) {
    var names = state.data ? state.data.members : [];
    var i = names.indexOf(name);
    return MEMBER_COLORS[(i < 0 ? 0 : i) % MEMBER_COLORS.length];
  }

  var state = {
    data: null,
    viewMonth: '',
    search: '',
    editingId: null, // null = closed, 'new' = adding, otherwise expense id
    form: { category: null, member: null },
    deleteArmed: false
  };

  var $ = function (id) { return document.getElementById(id); };
  var els = {};
  ['todayLabel', 'monthLabel', 'monthTotal', 'monthMeta', 'prevMonth', 'nextMonth',
   'donutWrap', 'catLegend', 'memberBars', 'searchInput', 'listTitle', 'listHint',
   'billList', 'listEmpty', 'addBtn', 'backdrop', 'sheet', 'sheetTitle', 'amountInput',
   'categoryChips', 'memberChips', 'dateInput', 'noteInput', 'formError', 'deleteBtn',
   'cancelBtn', 'saveBtn', 'toast'].forEach(function (id) { els[id] = $(id); });

  // ---------- persistence ----------

  function persist() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state.data));
    } catch (e) { /* storage unavailable */ }
  }

  function boot() {
    var saved = null;
    try { saved = JSON.parse(localStorage.getItem(STORAGE_KEY)); } catch (e) {}
    if (saved && saved.version === 1 && Array.isArray(saved.expenses)) {
      state.data = saved;
      state.viewMonth = Core.monthKeyOf(saved.businessDate);
      renderAll();
      return;
    }
    fetch('fixture.json').then(function (r) {
      if (!r.ok) throw new Error('http ' + r.status);
      return r.json();
    }).then(initWithFixture).catch(function () {
      initWithFixture(typeof SEED_DATA !== 'undefined' ? SEED_DATA : { business_date: '2026-11-28', members: [], categories: [], expenses: [] });
    });
  }

  function initWithFixture(fx) {
    state.data = {
      version: 1,
      businessDate: fx.business_date,
      members: (fx.members || []).slice(),
      categories: (fx.categories || []).slice(),
      expenses: (fx.expenses || []).map(Core.normalizeExpense)
    };
    state.viewMonth = Core.monthKeyOf(state.data.businessDate);
    persist();
    renderAll();
  }

  // ---------- rendering ----------

  function renderAll() {
    els.todayLabel.textContent = '\u4eca\u5929 ' + Core.formatDateCn(state.data.businessDate, true) + ' \u00b7 ' + Core.weekdayCn(state.data.businessDate);
    renderSummary();
    renderList();
  }

  function currentMonthKey() { return Core.monthKeyOf(state.data.businessDate); }

  function renderSummary() {
    var mk = state.viewMonth;
    els.monthLabel.textContent = Core.monthLabel(mk);
    els.nextMonth.disabled = mk >= currentMonthKey();

    var stats = Core.computeMonthStats(state.data.expenses, mk);
    var prev = Core.computeMonthStats(state.data.expenses, Core.addMonths(mk, -1));

    els.monthTotal.textContent = '\u00a5' + Core.formatFen(stats.totalFen);

    var meta = stats.count + ' \u7b14';
    if (prev.totalFen > 0) {
      var diff = stats.totalFen - prev.totalFen;
      var pct = Core.percentOf(Math.abs(diff), prev.totalFen);
      var arrow = diff > 0 ? '\u2191' : diff < 0 ? '\u2193' : '';
      meta += ' \u00b7 \u8f83\u4e0a\u6708 ' + (diff === 0 ? '\u6301\u5e73' : (diff > 0 ? '+' : '-') + '\u00a5' + Core.formatFen(Math.abs(diff)) + ' (' + arrow + pct + '%)');
    } else {
      meta += ' \u00b7 \u4e0a\u6708\u65e0\u8bb0\u5f55';
    }
    els.monthMeta.textContent = meta;

    renderDonut(Core.sortedEntries(stats.byCategory), stats.totalFen);
    renderCategoryLegend(Core.sortedEntries(stats.byCategory), stats.totalFen);
    renderMemberBars(Core.sortedEntries(stats.byMember), stats.totalFen);
  }

  function renderDonut(entries, totalFen) {
    var wrap = els.donutWrap;
    wrap.innerHTML = '';
    var NS = 'http://www.w3.org/2000/svg';
    var svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('viewBox', '0 0 42 42');
    svg.setAttribute('class', 'donut');
    svg.setAttribute('role', 'img');

    var bg = document.createElementNS(NS, 'circle');
    bg.setAttribute('cx', '21'); bg.setAttribute('cy', '21'); bg.setAttribute('r', '15.915');
    bg.setAttribute('class', 'donut-bg');
    svg.appendChild(bg);

    var acc = 0;
    if (totalFen > 0) {
      entries.forEach(function (e) {
        var pct = (e.fen / totalFen) * 100;
        var seg = document.createElementNS(NS, 'circle');
        seg.setAttribute('cx', '21'); seg.setAttribute('cy', '21'); seg.setAttribute('r', '15.915');
        seg.setAttribute('class', 'donut-seg');
        seg.setAttribute('stroke', categoryColor(e.name));
        seg.setAttribute('stroke-dasharray', pct + ' ' + (100 - pct));
        seg.setAttribute('stroke-dashoffset', String(25 - acc));
        svg.appendChild(seg);
        acc += pct;
      });
    }

    var t1 = document.createElementNS(NS, 'text');
    t1.setAttribute('x', '21'); t1.setAttribute('y', '20.2'); t1.setAttribute('class', 'donut-total');
    t1.textContent = totalFen > 0 ? '\u00a5' + Core.formatFen(totalFen) : '\u00a50.00';
    svg.appendChild(t1);
    var t2 = document.createElementNS(NS, 'text');
    t2.setAttribute('x', '21'); t2.setAttribute('y', '25.4'); t2.setAttribute('class', 'donut-cap');
    t2.textContent = Core.monthLabel(state.viewMonth) + '\u652f\u51fa';
    svg.appendChild(t2);

    wrap.appendChild(svg);
  }

  function renderCategoryLegend(entries, totalFen) {
    var ul = els.catLegend;
    ul.innerHTML = '';
    if (!entries.length) {
      var li0 = document.createElement('li');
      li0.className = 'legend-empty';
      li0.textContent = '\u672c\u6708\u8fd8\u6ca1\u6709\u652f\u51fa\u8bb0\u5f55';
      ul.appendChild(li0);
      return;
    }
    entries.forEach(function (e) {
      var li = document.createElement('li');
      var dot = document.createElement('span');
      dot.className = 'dot';
      dot.style.background = categoryColor(e.name);
      var name = document.createElement('span');
      name.className = 'legend-name';
      name.textContent = e.name;
      var amt = document.createElement('span');
      amt.className = 'legend-amt';
      amt.textContent = '\u00a5' + Core.formatFen(e.fen);
      var pct = document.createElement('span');
      pct.className = 'legend-pct';
      pct.textContent = Core.percentOf(e.fen, totalFen) + '%';
      li.appendChild(dot); li.appendChild(name); li.appendChild(amt); li.appendChild(pct);
      ul.appendChild(li);
    });
  }

  function renderMemberBars(entries, totalFen) {
    var wrap = els.memberBars;
    wrap.innerHTML = '';
    if (!entries.length) {
      var p = document.createElement('p');
      p.className = 'legend-empty';
      p.textContent = '\u672c\u6708\u8fd8\u6ca1\u6709\u652f\u51fa\u8bb0\u5f55';
      wrap.appendChild(p);
      return;
    }
    var maxFen = entries[0].fen;
    entries.forEach(function (e) {
      var row = document.createElement('div');
      row.className = 'member-row';
      var name = document.createElement('span');
      name.className = 'member-name';
      name.textContent = e.name;
      var track = document.createElement('div');
      track.className = 'member-track';
      var bar = document.createElement('div');
      bar.className = 'member-bar';
      bar.style.width = Math.max(4, Math.round((e.fen / maxFen) * 100)) + '%';
      bar.style.background = memberColor(e.name);
      track.appendChild(bar);
      var amt = document.createElement('span');
      amt.className = 'member-amt';
      amt.textContent = '\u00a5' + Core.formatFen(e.fen) + ' \u00b7 ' + Core.percentOf(e.fen, totalFen) + '%';
      row.appendChild(name); row.appendChild(track); row.appendChild(amt);
      wrap.appendChild(row);
    });
  }

  function renderList() {
    var ul = els.billList;
    ul.innerHTML = '';
    var searching = state.search.trim() !== '';
    var expenses, withYear;

    if (searching) {
      expenses = Core.filterByQuery(state.data.expenses, state.search);
      els.listTitle.textContent = '\u641c\u7d22\u7ed3\u679c';
      els.listHint.hidden = false;
      els.listHint.textContent = '\u5728\u5168\u90e8\u5386\u53f2\u8d26\u5355\u4e2d\u627e\u5230 ' + expenses.length + ' \u7b14';
      withYear = true;
    } else {
      var mk = state.viewMonth;
      expenses = state.data.expenses.filter(function (e) { return Core.monthKeyOf(e.date) === mk; });
      els.listTitle.textContent = Core.monthLabel(mk) + '\u8d26\u5355';
      els.listHint.hidden = true;
      withYear = mk.slice(0, 4) !== currentMonthKey().slice(0, 4);
    }

    if (!expenses.length) {
      els.listEmpty.hidden = false;
      els.listEmpty.textContent = searching
        ? '\u6ca1\u6709\u627e\u5230\u76f8\u5173\u8d26\u5355\uff0c\u6362\u4e2a\u5173\u952e\u8bcd\u8bd5\u8bd5'
        : '\u672c\u6708\u8fd8\u6ca1\u6709\u8d26\u5355\uff0c\u70b9\u53f3\u4e0b\u89d2\u300c\u8bb0\u4e00\u7b14\u300d\u5f00\u59cb\u8bb0\u8d26';
      return;
    }
    els.listEmpty.hidden = true;

    Core.groupByDateDesc(expenses).forEach(function (group) {
      var head = document.createElement('li');
      head.className = 'day-head';
      var left = document.createElement('span');
      left.textContent = Core.formatDateCn(group.date, withYear) + ' \u00b7 ' + Core.weekdayCn(group.date);
      var right = document.createElement('span');
      right.className = 'day-total';
      right.textContent = '\u00a5' + Core.formatFen(group.totalFen);
      head.appendChild(left); head.appendChild(right);
      ul.appendChild(head);

      group.items.forEach(function (e) {
        var li = document.createElement('li');
        li.className = 'bill';
        li.setAttribute('data-id', e.id);
        li.setAttribute('role', 'button');
        li.tabIndex = 0;

        var dot = document.createElement('span');
        dot.className = 'bill-dot';
        dot.style.background = categoryColor(e.category);

        var main = document.createElement('div');
        main.className = 'bill-main';
        var title = document.createElement('div');
        title.className = 'bill-title';
        title.textContent = e.note || e.category;
        var sub = document.createElement('div');
        sub.className = 'bill-sub';
        var tag = document.createElement('span');
        tag.className = 'member-tag';
        tag.style.color = memberColor(e.member);
        tag.style.background = memberColor(e.member) + '1a';
        tag.textContent = e.member;
        var cat = document.createElement('span');
        cat.className = 'bill-cat';
        cat.textContent = e.category;
        sub.appendChild(tag); sub.appendChild(cat);
        main.appendChild(title); main.appendChild(sub);

        var amt = document.createElement('div');
        amt.className = 'bill-amount';
        amt.textContent = '\u00a5' + Core.formatFen(e.amountFen);

        li.appendChild(dot); li.appendChild(main); li.appendChild(amt);
        ul.appendChild(li);
      });
    });
  }

  // ---------- bill list interaction ----------

  function onBillActivate(target) {
    var li = target.closest ? target.closest('.bill') : null;
    if (!li) return;
    openSheet(li.getAttribute('data-id'));
  }
  els.billList.addEventListener('click', function (ev) { onBillActivate(ev.target); });
  els.billList.addEventListener('keydown', function (ev) {
    if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); onBillActivate(ev.target); }
  });

  els.searchInput.addEventListener('input', function () {
    state.search = els.searchInput.value;
    renderList();
  });

  els.prevMonth.addEventListener('click', function () {
    state.viewMonth = Core.addMonths(state.viewMonth, -1);
    renderSummary(); renderList();
  });
  els.nextMonth.addEventListener('click', function () {
    if (state.viewMonth >= currentMonthKey()) return;
    state.viewMonth = Core.addMonths(state.viewMonth, 1);
    renderSummary(); renderList();
  });

  // ---------- sheet ----------

  function buildChips(container, names, selected, colorFn, onPick) {
    container.innerHTML = '';
    names.forEach(function (name) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'chip' + (name === selected ? ' selected' : '');
      if (colorFn) {
        var dot = document.createElement('span');
        dot.className = 'chip-dot';
        dot.style.background = colorFn(name);
        b.appendChild(dot);
      }
      var t = document.createElement('span');
      t.textContent = name;
      b.appendChild(t);
      if (name === selected) b.style.borderColor = colorFn ? colorFn(name) : '';
      b.addEventListener('click', function () { onPick(name); });
      container.appendChild(b);
    });
  }

  function renderChips() {
    buildChips(els.categoryChips, state.data.categories, state.form.category, categoryColor, function (name) {
      state.form.category = state.form.category === name ? null : name;
      clearError(); renderChips();
    });
    buildChips(els.memberChips, state.data.members, state.form.member, memberColor, function (name) {
      state.form.member = state.form.member === name ? null : name;
      clearError(); renderChips();
    });
  }

  function openSheet(idOrNull) {
    var expense = null;
    if (idOrNull && idOrNull !== 'new') {
      expense = state.data.expenses.filter(function (e) { return e.id === idOrNull; })[0] || null;
      if (!expense) return;
    }
    state.editingId = expense ? expense.id : 'new';
    state.deleteArmed = false;
    els.deleteBtn.hidden = !expense;
    els.deleteBtn.textContent = '\u5220\u9664';
    els.deleteBtn.classList.remove('armed');
    els.sheetTitle.textContent = expense ? '\u4fee\u6539\u8d26\u5355' : '\u8bb0\u4e00\u7b14';
    els.amountInput.value = expense ? Core.fenToInputValue(expense.amountFen) : '';
    els.dateInput.value = expense ? expense.date : state.data.businessDate;
    els.noteInput.value = expense ? expense.note : '';
    state.form.category = expense ? expense.category : null;
    state.form.member = expense ? expense.member : null;
    clearError();
    renderChips();
    els.backdrop.hidden = false;
    els.sheet.hidden = false;
    requestAnimationFrame(function () { els.sheet.classList.add('open'); });
    els.amountInput.focus();
  }

  function closeSheet() {
    state.editingId = null;
    state.deleteArmed = false;
    els.sheet.classList.remove('open');
    els.backdrop.hidden = true;
    setTimeout(function () { if (!els.sheet.classList.contains('open')) els.sheet.hidden = true; }, 220);
  }

  function showError(msg) {
    els.formError.textContent = msg;
    els.formError.hidden = false;
    els.sheet.classList.remove('shake');
    void els.sheet.offsetWidth;
    els.sheet.classList.add('shake');
  }
  function clearError() { els.formError.hidden = true; }

  els.addBtn.addEventListener('click', function () { openSheet('new'); });
  els.cancelBtn.addEventListener('click', closeSheet);
  els.backdrop.addEventListener('click', closeSheet);
  document.addEventListener('keydown', function (ev) {
    if (ev.key === 'Escape' && state.editingId) closeSheet();
  });

  els.saveBtn.addEventListener('click', function () {
    var parsed = Core.parseAmountToFen(els.amountInput.value);
    if (!parsed.ok) return showError(parsed.error);
    if (!state.form.category) return showError('\u8bf7\u9009\u62e9\u7c7b\u522b');
    if (!state.form.member) return showError('\u8bf7\u9009\u62e9\u6210\u5458');
    var date = els.dateInput.value;
    if (!Core.isValidDate(date)) return showError('\u8bf7\u9009\u62e9\u6709\u6548\u7684\u65e5\u671f');
    var note = els.noteInput.value.trim();

    if (state.editingId === 'new') {
      var expense = {
        id: Core.newId(state.data.expenses),
        date: date, member: state.form.member, category: state.form.category,
        amountFen: parsed.fen, note: note
      };
      state.data.expenses.push(expense);
      state.viewMonth = Core.monthKeyOf(date);
      persist(); closeSheet(); renderAll();
      toast('\u5df2\u8bb0\u5f55 \u00a5' + Core.formatFen(parsed.fen));
    } else {
      var target = state.data.expenses.filter(function (e) { return e.id === state.editingId; })[0];
      if (!target) { closeSheet(); return; }
      target.date = date; target.member = state.form.member; target.category = state.form.category;
      target.amountFen = parsed.fen; target.note = note;
      persist(); closeSheet(); renderAll();
      toast('\u5df2\u66f4\u65b9\u4e3a \u00a5' + Core.formatFen(parsed.fen));
    }
  });

  els.deleteBtn.addEventListener('click', function () {
    if (!state.deleteArmed) {
      state.deleteArmed = true;
      els.deleteBtn.textContent = '\u786e\u8ba4\u5220\u9664\uff1f';
      els.deleteBtn.classList.add('armed');
      setTimeout(function () {
        if (state.deleteArmed && state.editingId) {
          state.deleteArmed = false;
          els.deleteBtn.textContent = '\u5220\u9664';
          els.deleteBtn.classList.remove('armed');
        }
      }, 3000);
      return;
    }
    var id = state.editingId;
    state.data.expenses = state.data.expenses.filter(function (e) { return e.id !== id; });
    persist(); closeSheet(); renderAll();
    toast('\u5df2\u5220\u9664\u8be5\u8d26\u5355');
  });

  var toastTimer = null;
  function toast(msg) {
    els.toast.textContent = msg;
    els.toast.hidden = false;
    els.toast.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () {
      els.toast.classList.remove('show');
      setTimeout(function () { els.toast.hidden = true; }, 250);
    }, 1800);
  }

  document.addEventListener('DOMContentLoaded', boot);
})();
