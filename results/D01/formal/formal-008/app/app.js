'use strict';

var STORAGE_KEY = "family-ledger.v1";

var state = {
  expenses: [],
  viewMonth: "",
  search: "",
  memberFilter: null,
  editingId: null,
  lastCategory: null,
  lastMember: null,
  pendingDeleteId: null,
  sheetCat: null,
  sheetMember: null
};

function loadExpenses() {
  try {
    var raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    var data = JSON.parse(raw);
    if (data && Array.isArray(data.expenses)) return data.expenses;
    return null;
  } catch (err) {
    return null;
  }
}

function persist() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify({ version: 1, expenses: state.expenses }));
}

function findById(id) {
  for (var i = 0; i < state.expenses.length; i++) {
    if (state.expenses[i].id === id) return state.expenses[i];
  }
  return null;
}

/* ---------- 渲染（纯函数，返回 HTML 字符串） ---------- */

function renderMonthLabelHtml(mk) {
  return esc(monthLabel(mk));
}

function renderHeroHtml(stats, mk) {
  if (stats.count === 0) {
    return '<div class="hero-label">' + esc(monthLabel(mk)) + ' · 支出</div>' +
      '<div class="hero-total">¥0.00</div>' +
      '<div class="hero-sub">本月还没有账单</div>';
  }
  var topPct = Math.round(stats.topCategory.total * 100 / stats.total);
  return '<div class="hero-label">' + esc(monthLabel(mk)) + ' · 支出</div>' +
    '<div class="hero-total">¥' + fenToStr(stats.total) + '</div>' +
    '<div class="hero-sub">共 ' + stats.count + ' 笔 · 日均 ¥' + fenToStr(stats.dailyAvgFen) + '</div>' +
    '<div class="hero-top">最大开销：' + categoryMeta(stats.topCategory.name).icon +
    ' ' + esc(stats.topCategory.name) + ' ¥' + fenToStr(stats.topCategory.total) + '（' + topPct + '%）</div>';
}

function statRowHtml(icon, name, total, pct, barPct, color, avatarText) {
  var lead = avatarText
    ? '<span class="stat-avatar" style="background:' + color + '">' + esc(avatarText) + '</span>'
    : '<span class="stat-icon" style="background:' + color + '1f">' + icon + '</span>';
  return '<div class="stat-row">' + lead +
    '<div class="stat-mid">' +
      '<div class="stat-top"><span class="stat-name">' + esc(name) + '</span>' +
      '<span class="stat-amt">¥' + fenToStr(total) + '</span></div>' +
      '<div class="bar"><i style="width:' + barPct + '%;background:' + color + '"></i></div>' +
    '</div>' +
    '<span class="stat-pct">' + pct + '%</span>' +
  '</div>';
}

function renderCatStatsHtml(stats) {
  if (!stats.byCategory.length) return '<div class="stat-empty">本月暂无数据</div>';
  var max = stats.byCategory[0].total;
  return stats.byCategory.map(function (g) {
    var meta = categoryMeta(g.name);
    var pct = Math.round(g.total * 100 / stats.total);
    var barPct = Math.max(3, Math.round(g.total * 100 / max));
    return statRowHtml(meta.icon, g.name, g.total, pct, barPct, meta.color, null);
  }).join("");
}

function renderMemberStatsHtml(stats) {
  if (!stats.byMember.length) return '<div class="stat-empty">本月暂无数据</div>';
  var max = stats.byMember[0].total;
  return stats.byMember.map(function (g) {
    var color = memberColor(g.name);
    var pct = Math.round(g.total * 100 / stats.total);
    var barPct = Math.max(3, Math.round(g.total * 100 / max));
    return statRowHtml(null, g.name, g.total, pct, barPct, color, g.name.slice(0, 1));
  }).join("");
}

function renderMemberFilterHtml(members, active) {
  var chips = ['<button class="chip' + (active ? '' : ' active') + '" data-action="filter-member" data-member="">全部</button>'];
  members.forEach(function (m) {
    chips.push('<button class="chip' + (active === m ? ' active' : '') + '" data-action="filter-member" data-member="' + esc(m) + '">' +
      '<span class="dot" style="background:' + memberColor(m) + '"></span>' + esc(m) + '</button>');
  });
  return chips.join("");
}

function renderTxHtml(e) {
  var meta = categoryMeta(e.category);
  var note = e.note ? '<span class="tx-note">' + esc(e.note) + '</span>' : '';
  return '<div class="tx" data-action="edit-tx" data-id="' + esc(e.id) + '" role="button" tabindex="0">' +
    '<span class="tx-icon" style="background:' + meta.color + '1f">' + meta.icon + '</span>' +
    '<span class="tx-main">' +
      '<span class="tx-title">' + esc(e.category) + note + '</span>' +
      '<span class="tx-sub"><span class="dot" style="background:' + memberColor(e.member) + '"></span>' + esc(e.member) + '</span>' +
    '</span>' +
    '<span class="tx-right"><span class="tx-amount">¥' + fenToStr(e.amount_fen) + '</span>' +
    '<span class="tx-edit">修改</span></span>' +
  '</div>';
}

function renderListHtml(expenses, mk, search, member, today) {
  var list = filterExpenses(expenses, mk, search, member);
  if (!list.length) {
    if (search || member) {
      return '<div class="empty"><div class="empty-icon">🔍</div>没有找到符合条件的账单<br>换个关键词或筛选试试</div>';
    }
    return '<div class="empty"><div class="empty-icon">🌱</div>' + esc(monthLabel(mk)) + '还没有账单<br>点右下角「＋」记一笔</div>';
  }
  var html = "";
  var curDate = null;
  list.forEach(function (e) {
    if (e.date !== curDate) {
      curDate = e.date;
      var dayItems = list.filter(function (x) { return x.date === curDate; });
      html += '<div class="day-head"><span>' + dayLabel(curDate) + (curDate === today ? ' · 今天' : '') + '</span>' +
        '<span class="day-total">¥' + fenToStr(sumFen(dayItems)) + '</span></div>';
    }
    html += renderTxHtml(e);
  });
  return html;
}

function renderSheetCatsHtml(selected) {
  return SEED.categories.map(function (c) {
    var meta = categoryMeta(c);
    return '<button class="chip' + (selected === c ? ' active' : '') + '" data-action="pick-cat" data-name="' + esc(c) + '">' +
      meta.icon + ' ' + esc(c) + '</button>';
  }).join("");
}

function renderSheetMembersHtml(selected) {
  return SEED.members.map(function (m) {
    return '<button class="chip' + (selected === m ? ' active' : '') + '" data-action="pick-member" data-name="' + esc(m) + '">' +
      '<span class="dot" style="background:' + memberColor(m) + '"></span>' + esc(m) + '</button>';
  }).join("");
}

function expenseLabel(e) {
  return e.category + (e.note ? ' · ' + e.note : '') + ' ¥' + fenToStr(e.amount_fen);
}

/* ---------- DOM 交互 ---------- */

var el = {};

function boot() {
  ["prevMonth", "nextMonth", "monthLabel", "hero", "catStats", "memberStats",
   "search", "memberFilter", "txList", "fab", "overlay", "sheet", "sheetTitle",
   "fAmount", "fCats", "fMembers", "fDate", "fNote", "eAmount", "eCat", "eMember",
   "eDate", "eNote", "btnDelete", "btnCancel", "btnSave", "confirmDlg", "confirmText",
   "btnConfirmCancel", "btnConfirmOk", "toast"].forEach(function (id) {
    el[id] = document.getElementById(id);
  });

  var saved = loadExpenses();
  if (saved) {
    state.expenses = saved;
  } else {
    state.expenses = SEED.expenses.map(function (e) {
      return { id: e.id, date: e.date, member: e.member, category: e.category, amount_fen: e.amount_fen, note: e.note };
    });
    persist();
  }
  state.viewMonth = monthKeyOf(todayStr());

  el.prevMonth.addEventListener("click", function () { state.viewMonth = shiftMonth(state.viewMonth, -1); renderAll(); });
  el.nextMonth.addEventListener("click", function () { state.viewMonth = shiftMonth(state.viewMonth, 1); renderAll(); });
  el.search.addEventListener("input", function () { state.search = el.search.value; renderList(); });
  el.fab.addEventListener("click", function () { openSheet(null); });
  el.btnCancel.addEventListener("click", closeSheet);
  el.btnSave.addEventListener("click", saveFromSheet);
  el.btnDelete.addEventListener("click", function () { askDelete(state.editingId); });
  el.overlay.addEventListener("click", function () { closeSheet(); closeConfirm(); });
  el.btnConfirmCancel.addEventListener("click", closeConfirm);
  el.btnConfirmOk.addEventListener("click", doDelete);
  document.addEventListener("keydown", function (ev) {
    if (ev.key === "Escape") { closeSheet(); closeConfirm(); }
  });

  document.addEventListener("click", function (ev) {
    var t = ev.target.closest ? ev.target.closest("[data-action]") : null;
    if (!t) return;
    var action = t.getAttribute("data-action");
    if (action === "edit-tx") openSheet(t.getAttribute("data-id"));
    else if (action === "filter-member") {
      state.memberFilter = t.getAttribute("data-member") || null;
      renderFilters(); renderList();
    } else if (action === "pick-cat") {
      state.sheetCat = t.getAttribute("data-name");
      el.fCats.innerHTML = renderSheetCatsHtml(state.sheetCat);
      hideError(el.eCat);
    } else if (action === "pick-member") {
      state.sheetMember = t.getAttribute("data-name");
      el.fMembers.innerHTML = renderSheetMembersHtml(state.sheetMember);
      hideError(el.eMember);
    }
  });

  document.addEventListener("keydown", function (ev) {
    if (ev.key === "Enter" && !el.sheet.classList.contains("hidden") && ev.target.tagName !== "BUTTON") {
      saveFromSheet();
    }
  });

  el.txList.addEventListener("keydown", function (ev) {
    if (ev.key === "Enter") {
      var t = ev.target.closest ? ev.target.closest("[data-action=\"edit-tx\"]") : null;
      if (t) openSheet(t.getAttribute("data-id"));
    }
  });

  el.fAmount.addEventListener("input", function () { hideError(el.eAmount); });
  el.fDate.addEventListener("input", function () { hideError(el.eDate); });
  el.fNote.addEventListener("input", function () { hideError(el.eNote); });

  renderAll();
}

function currentStats() {
  return computeMonthStats(state.expenses, state.viewMonth, todayStr());
}

function renderAll() {
  var stats = currentStats();
  el.monthLabel.innerHTML = renderMonthLabelHtml(state.viewMonth);
  el.hero.innerHTML = renderHeroHtml(stats, state.viewMonth);
  el.catStats.innerHTML = renderCatStatsHtml(stats);
  el.memberStats.innerHTML = renderMemberStatsHtml(stats);
  renderFilters();
  renderList();
}

function renderFilters() {
  el.memberFilter.innerHTML = renderMemberFilterHtml(SEED.members, state.memberFilter);
}

function renderList() {
  el.txList.innerHTML = renderListHtml(state.expenses, state.viewMonth, state.search, state.memberFilter, todayStr());
}

function showError(node, msg) { node.textContent = msg; node.classList.remove("hidden"); }
function hideError(node) { node.classList.add("hidden"); }
function clearErrors() {
  [el.eAmount, el.eCat, el.eMember, el.eDate, el.eNote].forEach(function (n) { n.textContent = ""; n.classList.add("hidden"); });
}

function openSheet(id) {
  closeConfirm();
  clearErrors();
  state.editingId = id || null;
  var e = id ? findById(id) : null;
  el.sheetTitle.textContent = e ? "修改账单" : "记一笔";
  el.fAmount.value = e ? fenToInputText(e.amount_fen) : "";
  el.fDate.value = e ? e.date : todayStr();
  el.fNote.value = e ? (e.note || "") : "";
  state.sheetCat = e ? e.category : state.lastCategory;
  state.sheetMember = e ? e.member : state.lastMember;
  el.fCats.innerHTML = renderSheetCatsHtml(state.sheetCat);
  el.fMembers.innerHTML = renderSheetMembersHtml(state.sheetMember);
  el.btnDelete.classList.toggle("hidden", !e);
  el.overlay.classList.remove("hidden");
  el.sheet.classList.remove("hidden");
  document.body.classList.add("noscroll");
  setTimeout(function () { el.fAmount.focus(); }, 60);
}

function closeSheet() {
  el.sheet.classList.add("hidden");
  if (el.confirmDlg.classList.contains("hidden")) {
    el.overlay.classList.add("hidden");
    document.body.classList.remove("noscroll");
  }
  state.editingId = null;
}

function saveFromSheet() {
  var result = validateExpenseInput({
    amountText: el.fAmount.value,
    date: el.fDate.value,
    member: state.sheetMember,
    category: state.sheetCat,
    note: el.fNote.value
  });
  clearErrors();
  if (!result.ok) {
    if (result.errors.amount) showError(el.eAmount, result.errors.amount);
    if (result.errors.category) showError(el.eCat, result.errors.category);
    if (result.errors.member) showError(el.eMember, result.errors.member);
    if (result.errors.date) showError(el.eDate, result.errors.date);
    if (result.errors.note) showError(el.eNote, result.errors.note);
    return;
  }
  var v = result.value;
  state.lastCategory = v.category;
  state.lastMember = v.member;
  if (state.editingId) {
    var e = findById(state.editingId);
    e.date = v.date; e.member = v.member; e.category = v.category;
    e.amount_fen = v.amount_fen; e.note = v.note;
  } else {
    state.expenses.push({
      id: genId(), date: v.date, member: v.member, category: v.category,
      amount_fen: v.amount_fen, note: v.note
    });
  }
  persist();
  state.viewMonth = monthKeyOf(v.date);
  var isEdit = !!state.editingId;
  closeSheet();
  renderAll();
  showToast(isEdit ? "已保存修改" : "已记一笔");
}

function askDelete(id) {
  var e = findById(id);
  if (!e) return;
  state.pendingDeleteId = id;
  el.confirmText.textContent = "确定删除「" + expenseLabel(e) + "」吗？删除后无法恢复。";
  el.sheet.classList.add("hidden");
  el.confirmDlg.classList.remove("hidden");
  el.overlay.classList.remove("hidden");
}

function closeConfirm() {
  el.confirmDlg.classList.add("hidden");
  state.pendingDeleteId = null;
  if (el.sheet.classList.contains("hidden")) {
    el.overlay.classList.add("hidden");
    document.body.classList.remove("noscroll");
  }
}

function doDelete() {
  if (!state.pendingDeleteId) return;
  state.expenses = state.expenses.filter(function (e) { return e.id !== state.pendingDeleteId; });
  persist();
  state.pendingDeleteId = null;
  el.confirmDlg.classList.add("hidden");
  closeSheet();
  renderAll();
  showToast("已删除");
}

var toastTimer = null;
function showToast(msg) {
  el.toast.textContent = msg;
  el.toast.classList.remove("hidden");
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(function () { el.toast.classList.add("hidden"); }, 1800);
}

if (typeof document !== "undefined") {
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
}
