/* 应用骨架：三个主页面 + 顶部/侧边导航 + 本地存储状态 */
window.HZ = window.HZ || {};

(function () {
  const U = HZ.ui;
  const D = HZ.date;
  const M = HZ.money;

  const TABS = [
    { id: 'add', label: '记一笔', icon: 'i-plus', sub: '选分类、按数字，一下就存好' },
    { id: 'overview', label: '本月', icon: 'i-chart', sub: '看看钱去了哪里' },
    { id: 'bills', label: '账单', icon: 'i-list', sub: '找得到、改得动' }
  ];

  HZ.app = {
    current: 'add',
    params: {},

    init: function () {
      HZ.store.init();
      renderNav();
      window.addEventListener('hashchange', function () { route(); });
      document.addEventListener('keydown', function (ev) {
        if (HZ.app.current === 'add' && !U.hasSheet() && !ev.metaKey && !ev.ctrlKey) HZ.views.add.onKey(ev);
      });
      document.addEventListener('click', function (ev) {
        if (ev.target.closest('[data-action="open-manage"]')) { ev.preventDefault(); HZ.manage.open(); }
        if (ev.target.closest('[data-action="goto-overview"]')) { ev.preventDefault(); HZ.app.go('overview'); }
      });
      route(true);
      if (!HZ.store.storageOK) {
        U.toast('这台设备的浏览器存储不可用，账单只能临时看看，关掉网页会丢失', { tone: 'bad', ms: 9000 });
      }
    },

    go: function (id, params) {
      const q = params ? '?' + Object.keys(params).map(function (k) { return k + '=' + encodeURIComponent(params[k]); }).join('&') : '';
      const hash = '#/' + id + q;
      if (location.hash === hash) route();
      else location.hash = hash;
    },

    render: function (opts) {
      const tab = TABS.find(function (t) { return t.id === HZ.app.current; });
      const view = HZ.views[HZ.app.current];
      const host = document.getElementById('view');
      const o = opts || {};
      const focused = document.activeElement;
      const keep = focused && o.keepFocus && focused.id === o.keepFocus.id
        ? { start: focused.selectionStart, end: focused.selectionEnd } : null;
      host.innerHTML = view.render();
      view.mount();
      if (keep) {
        const again = document.getElementById(o.keepFocus.id);
        if (again) { again.focus(); try { again.setSelectionRange(keep.start, keep.end); } catch (e) {} }
      } else if (o.focusSearch) {
        const again = document.getElementById(o.focusSearch);
        if (again) again.focus();
      }
      updateChrome(tab);
      updateNav();
    },

    refresh: function () { HZ.app.render(); },

    updateNav: updateNav
  };

  function renderNav() {
    const html = TABS.map(function (t) {
      return `<button type="button" class="nav-item" data-tab="${t.id}">` +
        `<span class="nav-ic">${U.icon(t.icon)}</span><span class="nav-label">${t.label}</span></button>`;
    }).join('');
    document.getElementById('nav-desktop').innerHTML = html;
    document.getElementById('nav-mobile').innerHTML = html;
    document.querySelectorAll('.nav-item').forEach(function (b) {
      b.onclick = function () { HZ.app.go(b.dataset.tab); };
    });
  }

  function updateNav() {
    document.querySelectorAll('.nav-item').forEach(function (b) {
      const on = b.dataset.tab === HZ.app.current;
      b.classList.toggle('is-on', on);
      b.setAttribute('aria-current', on ? 'page' : 'false');
    });
  }

  function updateChrome(tab) {
    document.getElementById('page-title').textContent = tab.label;
    document.getElementById('brand-sub').textContent = D.dayLabel(D.today());
    const cur = HZ.stats.month(D.monthKey(D.today()));
    let sub = tab.sub;
    if (HZ.app.current === 'overview') {
      const s = HZ.stats.month(HZ.views.overview.getMonth());
      sub = `${s.label} · ${s.count} 笔 · ${M.yuan(s.totalFen)}`;
    } else if (HZ.app.current === 'bills') {
      const n = HZ.stats.overall();
      sub = `全部 ${n.count} 笔 · ${M.yuan(n.totalFen)}`;
    } else if (cur.count) {
      sub = `${cur.label}已记 ${cur.count} 笔 · ${M.yuan(cur.totalFen)}`;
    }
    document.getElementById('page-sub').textContent = sub;

    const days = HZ.stats.streak();
    document.getElementById('side-total').innerHTML =
      `<span class="st-label">${cur.label}支出</span><span class="st-num">${M.format(cur.totalFen)}</span>` +
      `<span class="st-sub">${cur.count} 笔${days ? ' · 连续记账 ' + days + ' 天' : ''}</span>`;
    document.title = '家庭记账本 · ' + tab.label;
  }

  function route(first) {
    const raw = (location.hash || '').replace(/^#\//, '');
    const pair = raw.split('?');
    const id = TABS.some(function (t) { return t.id === pair[0]; }) ? pair[0] : 'add';
    const params = Object.create(null);
    (pair[1] || '').split('&').filter(Boolean).forEach(function (kv) {
      const p = kv.split('=');
      params[decodeURIComponent(p[0])] = decodeURIComponent(p[1] || '');
    });
    HZ.app.current = id;
    HZ.app.params = params;
    U.closeSheets();
    if (id === 'bills') {
      HZ.views.bills.clear();
      if (Object.keys(params).length) HZ.views.bills.set(params);
    }
    if (id === 'overview' && params.month) HZ.views.overview.setMonth(params.month);
    HZ.app.render({ focusSearch: id === 'bills' && params.focus === 'search' ? 'bill-q' : null });
    if (!first) window.scrollTo(0, 0);
    document.getElementById('view').scrollTop = 0;
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', HZ.app.init);
  else HZ.app.init();
})();
