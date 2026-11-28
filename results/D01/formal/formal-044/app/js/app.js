// 应用装配：状态、事件与视图刷新（不含业务计算）
var FLApp = (function () {
  'use strict';

  var ALL = '__all__';
  var state = { tab: 'overview', month: null, filters: { month: ALL, member: ALL, category: ALL, keyword: '' } };
  var model, el, sheetSel = { category: null, member: null }, editingId = null, lastInput = null;

  function $(id) { return document.getElementById(id); }

  function init() {
    var storage = null;
    try { storage = window.localStorage; } catch (e) { storage = null; }
    model = FLModel.create({ storage: storage, seed: FL_SEED });
    state.month = FLModel.monthOf(model.businessDate);
    state.filters.month = ALL;
    el = { view: $('view'), monthNav: $('month-nav'), monthLabel: $('month-label'), backdrop: $('backdrop'), sheet: $('sheet'), toast: $('toast') };

    document.querySelectorAll('.tab').forEach(function (b) {
      b.addEventListener('click', function () { switchTab(b.dataset.tab); });
    });
    $('btn-add').addEventListener('click', function () { openSheet(null); });
    $('month-prev').addEventListener('click', function () { shiftMonth(-1); });
    $('month-next').addEventListener('click', function () { shiftMonth(1); });
    $('sheet-close').addEventListener('click', closeSheet);
    el.backdrop.addEventListener('click', closeSheet);
    $('expense-form').addEventListener('submit', onSubmit);
    $('f-delete').addEventListener('click', onDelete);
    $('f-cats').addEventListener('click', function (ev) {
      var c = ev.target.closest('.chip'); if (!c) return;
      sheetSel.category = c.dataset.val; paintChips();
    });
    $('f-members').addEventListener('click', function (ev) {
      var c = ev.target.closest('.chip'); if (!c) return;
      sheetSel.member = c.dataset.val; paintChips();
    });
    render();
  }

  function shiftMonth(delta) {
    var y = +state.month.slice(0, 4), m = +state.month.slice(5, 7) + delta;
    if (m < 1) { m = 12; y--; } if (m > 12) { m = 1; y++; }
    state.month = y + '-' + (m < 10 ? '0' + m : m);
    render();
  }

  function switchTab(tab) {
    state.tab = tab;
    document.querySelectorAll('.tab').forEach(function (b) { b.classList.toggle('on', b.dataset.tab === tab); });
    render();
  }

  function render() {
    if (state.tab === 'overview') {
      el.monthNav.hidden = false;
      el.monthLabel.textContent = FLRender.monthLabel(state.month);
      var stats = model.monthStats(state.month);
      var recent = model.search({ month: state.month });
      el.view.innerHTML = FLRender.overviewHtml(stats, recent, model.members);
      el.view.querySelectorAll('.stat-row').forEach(function (r) {
        r.addEventListener('click', function () {
          var parts = r.dataset.jump.split(':');
          state.filters = { month: state.month, member: ALL, category: ALL, keyword: '' };
          if (parts[0] === 'cat') state.filters.category = parts[1]; else state.filters.member = parts[1];
          switchTab('list');
        });
      });
      $('month-next').disabled = state.month >= FLModel.monthOf(model.businessDate);
    } else {
      el.monthNav.hidden = true;
      el.view.innerHTML = detailShellHtml();
      bindFilters();
      renderDetailList();
    }
  }

  function selectHtml(id, label, options, value) {
    var h = '<label class="sr-only" for="' + id + '">' + label + '</label><select id="' + id + '">';
    options.forEach(function (o) {
      h += '<option value="' + FLRender.escapeHtml(o.v) + '"' + (o.v === value ? ' selected' : '') + '>' + FLRender.escapeHtml(o.t) + '</option>';
    });
    return h + '</select>';
  }

  function detailShellHtml() {
    var f = state.filters;
    var months = [{ v: ALL, t: '全部月份' }].concat(model.monthKeys().map(function (k) { return { v: k, t: FLRender.monthLabel(k) }; }));
    var members = [{ v: ALL, t: '全部成员' }].concat(model.members.map(function (m) { return { v: m, t: m }; }));
    var cats = [{ v: ALL, t: '全部类别' }].concat(model.categories.map(function (c) { return { v: c, t: c }; }));
    return '<section class="card filters">' +
      '<input id="flt-kw" type="search" placeholder="搜索备注、成员、类别或金额" value="' + FLRender.escapeHtml(f.keyword) + '">' +
      '<div class="flt-row">' + selectHtml('flt-month', '月份', months, f.month) +
      selectHtml('flt-member', '成员', members, f.member) + selectHtml('flt-cat', '类别', cats, f.category) + '</div></section>' +
      '<div id="detail-list"></div>';
  }

  function bindFilters() {
    $('flt-kw').addEventListener('input', function (e) { state.filters.keyword = e.target.value; renderDetailList(); });
    $('flt-month').addEventListener('change', function (e) { state.filters.month = e.target.value; renderDetailList(); });
    $('flt-member').addEventListener('change', function (e) { state.filters.member = e.target.value; renderDetailList(); });
    $('flt-cat').addEventListener('change', function (e) { state.filters.category = e.target.value; renderDetailList(); });
  }

  function filteredForDetail() {
    var f = state.filters;
    return model.search({
      month: f.month === ALL ? '' : f.month,
      member: f.member === ALL ? '' : f.member,
      category: f.category === ALL ? '' : f.category,
      keyword: f.keyword
    });
  }

  function renderDetailList() {
    var box = $('detail-list');
    if (!box) return;
    box.innerHTML = FLRender.listHtml(filteredForDetail(), model.members);
    box.querySelectorAll('.exp-item').forEach(function (li) {
      li.addEventListener('click', function () { openSheet(li.dataset.id); });
      li.addEventListener('keydown', function (e) { if (e.key === 'Enter') openSheet(li.dataset.id); });
    });
  }

  // —— 记账 / 编辑抽屉 ——
  function paintChips() {
    $('f-cats').innerHTML = FLRender.chipsHtml(model.categories, sheetSel.category, 'category');
    $('f-members').innerHTML = FLRender.chipsHtml(model.members, sheetSel.member, 'member');
  }

  function openSheet(id) {
    editingId = id;
    lastInput = document.activeElement;
    var item = id ? model.get(id) : null;
    var meta = model.meta();
    $('sheet-title').textContent = item ? '编辑账单' : '记一笔';
    $('f-amount').value = item ? (item.amountFen / 100).toFixed(2).replace(/\.?0+$/, '') : '';
    $('f-date').value = item ? item.date : model.businessDate;
    $('f-date').max = model.businessDate;
    $('f-note').value = item ? item.note : '';
    sheetSel.category = item ? item.category : (meta.lastCategory || null);
    sheetSel.member = item ? item.member : (meta.lastMember || null);
    paintChips();
    setErrors({});
    $('f-delete').hidden = !item;
    el.backdrop.hidden = false;
    el.sheet.hidden = false;
    document.body.classList.add('sheet-open');
    setTimeout(function () { $('f-amount').focus(); }, 50);
  }

  function closeSheet() {
    el.sheet.hidden = true;
    el.backdrop.hidden = true;
    document.body.classList.remove('sheet-open');
    editingId = null;
    if (lastInput && lastInput.focus) lastInput.focus();
  }

  function formInput() {
    return {
      amount: $('f-amount').value,
      member: sheetSel.member || '',
      category: sheetSel.category || '',
      date: $('f-date').value,
      note: $('f-note').value
    };
  }

  function setErrors(errors) {
    document.querySelectorAll('.err').forEach(function (p) { p.textContent = errors[p.dataset.err] || ''; });
    document.querySelectorAll('.chip-group-missing').forEach(function (c) { c.classList.remove('chip-group-missing'); });
    if (errors.category) $('f-cats').classList.add('chip-group-missing');
    if (errors.member) $('f-members').classList.add('chip-group-missing');
  }

  function onSubmit(ev) {
    ev.preventDefault();
    var input = formInput();
    var res = editingId ? model.update(editingId, input) : model.add(input);
    if (!res.ok) { setErrors(res.errors); return; }
    var wasEdit = !!editingId;
    closeSheet();
    if (!wasEdit) state.month = FLModel.monthOf(res.item.date);
    toast(wasEdit ? '已保存修改' : '已记录 ' + FLRender.money(res.item.amountFen));
    render();
  }

  function onDelete() {
    if (!editingId) return;
    if (!window.confirm('确定删除这笔账单吗？删除后统计会同步更新。')) return;
    model.remove(editingId);
    closeSheet();
    toast('已删除');
    render();
  }

  var toastTimer = null;
  function toast(msg) {
    el.toast.textContent = msg;
    el.toast.hidden = false;
    el.toast.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.toast.hidden = true; el.toast.classList.remove('show'); }, 1800);
  }

  return { init: init };
})();

if (typeof document !== 'undefined') {
  document.addEventListener('DOMContentLoaded', FLApp.init);
}
