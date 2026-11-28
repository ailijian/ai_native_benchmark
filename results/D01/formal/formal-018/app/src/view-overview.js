/* 本月总览：钱花在哪、谁花得多、哪天高峰，一眼看完 */
window.HZ = window.HZ || {};
HZ.views = HZ.views || {};

HZ.views.overview = (function () {
  const U = HZ.ui;
  const D = HZ.date;
  const M = HZ.money;
  let month = D.monthKey(D.today());

  function setMonth(key) {
    if (!/^\d{4}-\d{2}$/.test(key)) return;
    month = key;
  }

  function ensureDefault() {
    const cur = D.monthKey(D.today());
    if (month === cur && !HZ.stats.overall().months.length) {
      const latest = HZ.stats.latestMonthWithData();
      if (latest !== cur) month = latest;
    }
  }

  function summaryText(s) {
    if (!s.count) return '';
    const top = s.byCategory[0];
    const mem = s.byMember[0];
    const bits = [];
    if (top) bits.push(`${top.name}占比最高，${M.yuan(top.fen)}（${top.pct}%）`);
    if (mem && s.byMember.length > 1) bits.push(`${mem.name}支出最多`);
    if (s.busiest && s.busiest.fen > 0) bits.push(`${D.dayShort(s.busiest.iso)}一天花了 ${M.yuan(s.busiest.fen)}，是本月的峰值`);
    if (s.diffPct != null && Math.abs(s.diffPct) >= 5) {
      bits.push(`比${D.monthLabel(D.shiftMonth(s.key, -1))}${s.diffPct > 0 ? '多' : '少'}了 ${Math.abs(s.diffPct).toFixed(1)}%`);
    }
    return bits.join('；') + '。';
  }

  function render() {
    ensureDefault();
    const s = HZ.stats.month(month);
    const cur = D.monthKey(D.today());
    const hasData = s.count > 0;
    const diff = diffHTML(s);

    return `<div class="ov">
      <div class="month-nav">
        <button class="icon-btn" data-action="month-prev" aria-label="上一月">${U.icon('i-left')}</button>
        <div class="mn-mid"><b>${s.label}</b>` +
        `<i>${s.isCurrent ? '本月进行中' : '已结账月份'}</i></div>
        <button class="icon-btn" data-action="month-next" aria-label="下一月"${month >= cur ? ' disabled' : ''}>${U.icon('i-right')}</button>
        ${month !== cur ? `<button class="link-btn mn-today" data-action="month-today">回到本月</button>` : '<span class="mn-today"></span>'}
      </div>

      <section class="card total-card${hasData ? '' : ' is-empty'}">
        <div class="tc-text">
          <span class="tc-label">${s.isCurrent ? '本月已经花了' : '全月支出'}</span>
          <div class="tc-num">${U.money(s.totalFen, 'big')}</div>
          <div class="tc-meta">${hasData
            ? `<span>${s.count} 笔</span><span>日均 ${M.yuan(s.avgPerDay)}</span><span>平均每笔 ${M.yuan(s.avgPerBill)}</span>`
            : '<span>这个月还没有账单</span>'}</div>
          ${diff}
        </div>
        ${HZ.charts.donutHTML(s.byCategory, s.totalFen, { label: s.isCurrent ? '本月支出' : '当月支出' })}
      </section>

      ${hasData ? renderBody(s) : emptyHTML(s)}`;
  }

  function diffHTML(s) {
    if (s.diffPct == null) return `<p class="tc-diff is-flat">没有上月账单可比</p>`;
    if (!s.prevFen) return `<p class="tc-diff is-flat">上月没有支出记录</p>`;
    const up = s.diffFen > 0;
    const flat = Math.abs(s.diffPct) < 0.05;
    const cls = flat ? 'is-flat' : (up ? 'is-up' : 'is-down');
    return `<p class="tc-diff ${cls}">${U.icon(flat || !up ? 'i-arrow-down' : 'i-arrow-up')}` +
      (flat ? '与上月基本持平' : `${up ? '多' : '少'}花 ${M.yuan(Math.abs(s.diffFen))}（${Math.abs(s.diffPct).toFixed(1)}%）`) +
      `<i>对比 ${D.monthLabel(D.shiftMonth(s.key, -1))}</i></p>`;
  }

  function emptyHTML(s) {
    return `<section class="card empty">
      <p><b>${s.label}还没有账单</b></p>
      <p class="muted">${HZ.stats.overall().months.length ? '换个月份看看，或把这个月的支出记下来' : '从第一笔开始，月底就能看到这里的变化'}</p>
      <button class="btn btn-primary" data-action="goto-add">${U.icon('i-plus')}记一笔</button>
    </section>`;
  }

  function renderBody(s) {
    return `<section class="card is-half">
      <div class="card-head"><h3>钱花在哪几类</h3><span class="card-sub">点一行看明细</span></div>
      <ul class="legend">${s.byCategory.map(function (r) {
        return `<li class="legend-row" data-action="filter-category" data-month="${s.key}" data-value="${U.esc(r.name)}">` +
          `<span class="lg-ic" style="background:${hexa(r.color, .14)};color:${r.color}">${U.icon(r.icon)}</span>` +
          `<span class="lg-name">${U.esc(r.name)}<i>${r.count} 笔</i></span>` +
          `<span class="lg-bar"><b style="width:${Math.max(r.pct, 1.5)}%;background:${r.color}"></b></span>` +
          `<span class="lg-num">${M.format(r.fen)}<i>${r.pct}%</i></span></li>`;
      }).join('')}</ul>
    </section>

    <section class="card is-half">
      <div class="card-head"><h3>谁花得多</h3><span class="card-sub">按本人口记统计</span></div>
      <ul class="bars">${s.byMember.map(function (r) {
        return `<li class="bar-row" data-action="filter-member" data-month="${s.key}" data-value="${U.esc(r.name)}">` +
          `<span class="br-name">${U.avatar(r.name, 'sm')}${U.esc(r.name)}</span>` +
          `<span class="br-track"><b style="width:${Math.max(M.pct(r.fen, s.totalFen), 2)}%;background:${r.color}"></b></span>` +
          `<span class="br-num">${M.yuan(r.fen)}<i>${M.pct(r.fen, s.totalFen)}%</i></span></li>`;
      }).join('')}</ul>
    </section>

    <section class="card is-full">
      <div class="card-head"><h3>每日节奏</h3><span class="card-sub">点柱子看那天</span></div>
      ${HZ.charts.dailyHTML(s.daily, s.avgPerDay)}
      <p class="card-foot">${s.busiest && s.busiest.fen ? `<span>${D.dayLabel(s.busiest.iso)} 花得最多 ${M.yuan(s.busiest.fen)}</span>` : ''}<span class="cf-avg">虚线为日均 ${M.yuan(s.avgPerDay)}</span></p>
    </section>

    <section class="card is-half">
      <div class="card-head"><h3>本月最大的几笔</h3><span class="card-sub">点开可修改</span></div>
      <ul class="toplist">${s.top.map(function (e) {
        return `<li class="row-btn" data-action="open-bill" data-id="${e.id}">` +
          `<span class="tl-ic" style="background:${hexa(HZ.store.categoryColor(e.category), .14)};color:${HZ.store.categoryColor(e.category)}">${U.icon(HZ.store.categoryIcon(e.category))}</span>` +
          `<span class="tl-main"><b>${U.esc(e.note || e.category)}</b><i>${D.dayLabel(e.date)} · ${U.esc(e.member)}</i></span>` +
          `<span class="tl-num">${M.format(e.amountFen)}</span></li>`;
      }).join('')}</ul>
    </section>

    ${sparkHTML(s)}

    <section class="card insight is-half"><p>${summaryText(s)}</p></section>`;
  }

  /* 近半年支出对比，点柱子切换月份 */
  function sparkHTML(s) {
    const totals = HZ.stats.totalsByMonth();
    const keys = [];
    for (let i = 5; i >= 0; i--) keys.push(D.shiftMonth(s.key, -i));
    const max = Math.max.apply(null, [1].concat(keys.map(function (k) { return totals[k] || 0; })));
    const cols = keys.map(function (k) {
      const fen = totals[k] || 0;
      const h = fen ? Math.max((fen / max) * 100, 4) : 0;
      return `<button type="button" class="sp-col${k === s.key ? ' is-on' : ''}${fen ? '' : ' is-zero'}" data-action="set-month" data-value="${k}">` +
        `<span class="sp-val">${fen ? M.short(fen) : ''}</span>` +
        `<span class="sp-track"><b style="height:${h}%"></b></span>` +
        `<span class="sp-label">${Number(k.slice(5))}月</span></button>`;
    }).join('');
    return `<section class="card is-full spark-card">
      <div class="card-head"><h3>近半年走势</h3><span class="card-sub">每月合计（元），点柱子切月份</span></div>
      <div class="spark">${cols}</div>
    </section>`;
  }

  function hexa(hex, a) {
    const n = parseInt(String(hex).slice(1), 16);
    return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${a})`;
  }

  function mount() {
    bind('[data-action="month-prev"]', function () { setMonth(D.shiftMonth(month, -1)); HZ.app.render(); });
    bind('[data-action="month-next"]', function () { setMonth(D.shiftMonth(month, 1)); HZ.app.render(); });
    bind('[data-action="month-today"]', function () { setMonth(D.monthKey(D.today())); HZ.app.render(); });
    document.querySelectorAll('[data-action="filter-category"]').forEach(function (el) {
      el.onclick = function () { HZ.app.go('bills', { month: el.dataset.month, category: el.dataset.value }); };
    });
    document.querySelectorAll('[data-action="filter-member"]').forEach(function (el) {
      el.onclick = function () { HZ.app.go('bills', { month: el.dataset.month, member: el.dataset.value }); };
    });
    document.querySelectorAll('[data-action="pick-day"]').forEach(function (el) {
      if (!el.dataset.date) return;
      el.onclick = function () { HZ.app.go('bills', { date: el.dataset.date }); };
    });
    document.querySelectorAll('[data-action="open-bill"]').forEach(function (el) {
      el.onclick = function () { HZ.editor.open(el.dataset.id); };
    });
    document.querySelectorAll('[data-action="set-month"]').forEach(function (b) {
      b.onclick = function () { setMonth(b.dataset.value); HZ.app.render(); };
    });
    bind('[data-action="goto-add"]', function () { HZ.app.go('add'); });
  }

  function bind(sel, fn) { const el = document.querySelector(sel); if (el) el.onclick = fn; }

  function getMonth() { return month; }

  return { render: render, mount: mount, title: '本月总览', setMonth: setMonth, getMonth: getMonth };
})();
