/* 账单明细：找得到、改得动 */
window.HZ = window.HZ || {};
HZ.views = HZ.views || {};

HZ.views.bills = (function () {
  const U = HZ.ui;
  const D = HZ.date;
  const M = HZ.money;
  const filters = { month: '', category: '', member: '', text: '', date: '' };

  function set(next) {
    Object.keys(filters).forEach(function (k) { if (k in next) filters[k] = next[k]; });
  }
  function clear() {
    filters.month = ''; filters.category = ''; filters.member = ''; filters.text = ''; filters.date = '';
  }
  function isFiltered() {
    return !!(filters.month || filters.category || filters.member || filters.text || filters.date);
  }
  function active() {
    return HZ.stats.query(filters);
  }

  function select(id, label, value, options) {
    return `<label class="sel"><span>${label}</span><select id="${id}" data-action="set-filter">` +
      options.map(function (o) {
        return `<option value="${U.esc(o.value)}"${o.value === value ? ' selected' : ''}>${U.esc(o.label)}</option>`;
      }).join('') + `</select></label>`;
  }

  function render() {
    const months = HZ.stats.overall().months.map(function (k) {
      return { value: k, label: D.monthLabel(k) };
    });
    const list = active();
    const total = list.reduce(function (s, e) { return s + e.amountFen; }, 0);
    const groups = HZ.stats.groupByDay(list);

    return `<div class="bills">
      <section class="card tools">
        <label class="search">
          ${U.icon('i-search')}
          <input type="search" id="bill-q" placeholder="搜备注、成员、分类或日期" value="${U.esc(filters.text)}" autocomplete="off">
          ${filters.text ? `<button type="button" class="search-x" data-action="clear-text" aria-label="清空搜索">${U.icon('i-close')}</button>` : ''}
        </label>
        <div class="sels">
          ${select('f-month', '月份', filters.month, [{ value: '', label: '全部月份' }].concat(months))}
          ${select('f-category', '分类', filters.category, [{ value: '', label: '全部分类' }].concat(HZ.store.categories().map(function (c) { return { value: c, label: c }; })))}
          ${select('f-member', '成员', filters.member, [{ value: '', label: '全部成员' }].concat(HZ.store.members().map(function (m) { return { value: m, label: m }; })))}
        </div>
        ${filters.date ? `<div class="day-chip">${U.icon('i-cal')}${D.dayLabel(filters.date)}<button type="button" data-action="clear-date" aria-label="取消按日筛选">${U.icon('i-close')}</button></div>` : ''}
      </section>

      <div class="bills-sum">
        <span>${isFiltered() ? '筛选出' : '共'} <b>${list.length}</b> 笔 · <b>${M.yuan(total)}</b></span>
        ${isFiltered() ? `<button type="button" class="link-btn" data-action="clear-filters">清除筛选</button>` : `<span class="muted">点任意一笔即可修改</span>`}
      </div>

      ${list.length ? groups.map(groupHTML).join('') : emptyHTML()}
    </div>`;
  }

  function groupHTML(g) {
    return `<section class="day-group">
      <header class="day-head"><span>${D.dayLabel(g.date)}${D.relative(g.date) ? '<i>' + D.relative(g.date) + '</i>' : ''}</span><b>${M.yuan(g.fen)}</b></header>
      <ul class="day-list">${g.items.map(rowHTML).join('')}</ul>
    </section>`;
  }

  function rowHTML(e) {
    const color = HZ.store.categoryColor(e.category);
    return `<li><button type="button" class="bill-row" data-action="open-bill" data-id="${e.id}">` +
      `<span class="br-ic" style="background:${color}">${U.icon(HZ.store.categoryIcon(e.category))}</span>` +
      `<span class="br-main"><span class="br-title">${U.esc(e.note || e.category)}</span>` +
      `<span class="br-tags"><em class="tag tag-cat" style="color:${color};border-color:${color}">${U.esc(e.category)}</em>` +
      `<em class="tag tag-mem">${U.esc(e.member)}</em>${e.edits ? '<em class="tag tag-edit">已修改</em>' : ''}</span></span>` +
      `<span class="br-num">${M.format(e.amountFen)}</span></button></li>`;
  }

  function emptyHTML() {
    return `<section class="card empty"><p><b>${isFiltered() ? '没有符合条件的账单' : '还没有记过账'}</b></p>` +
      `<p class="muted">${isFiltered() ? '换个关键词，或把筛选条件清掉看看' : '点击下方“记一笔”，30 秒记完一条'}</p>` +
      (isFiltered()
        ? `<button class="btn btn-ghost" data-action="clear-filters">清除筛选</button>`
        : `<button class="btn btn-primary" data-action="goto-add">${U.icon('i-plus')}记一笔</button>`) + `</section>`;
  }

  function mount() {
    const q = document.getElementById('bill-q');
    if (q) {
      let t = null;
      q.oninput = function () {
        clearTimeout(t);
        const v = q.value;
        t = setTimeout(function () { filters.text = v; HZ.app.render({ keepFocus: { id: 'bill-q', pos: v.length } }); }, 220);
      };
    }
    document.querySelectorAll('[data-action="set-filter"]').forEach(function (sel) {
      sel.onchange = function () {
        filters[{ 'f-month': 'month', 'f-category': 'category', 'f-member': 'member' }[sel.id]] = sel.value;
        HZ.app.render();
      };
    });
    bind('clear-text', function () { filters.text = ''; HZ.app.render(); });
    bind('clear-date', function () { filters.date = ''; HZ.app.render(); });
    bind('clear-filters', function () { clear(); HZ.app.render(); });
    bind('goto-add', function () { HZ.app.go('add'); });
    document.querySelectorAll('[data-action="open-bill"]').forEach(function (b) {
      b.onclick = function () { HZ.editor.open(b.dataset.id); };
    });
  }

  function bind(action, fn) { const el = document.querySelector('[data-action="' + action + '"]'); if (el) el.onclick = fn; }

  return { render: render, mount: mount, title: '账单明细', set: set, clear: clear, filters: filters };
})();
