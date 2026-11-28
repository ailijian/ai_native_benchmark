/* 通用交互零件：提示条、弹层、头像、金额文本 */
window.HZ = window.HZ || {};

HZ.ui = (function () {
  const M = HZ.money;
  let sheetStack = [];
  let toastTimer = null;

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c];
    });
  }

  function icon(id, cls) {
    return `<svg class="ic${cls ? ' ' + cls : ''}" aria-hidden="true"><use href="#${id}"/></svg>`;
  }

  function avatar(name, size) {
    const color = HZ.store.memberColor(name);
    const nm = String(name || '?').trim();
    const ch = nm.length > 1 ? nm.slice(-1) : nm;
    return `<span class="avatar${size ? ' av-' + size : ''}" style="background:${color}" aria-hidden="true">${esc(ch)}</span>`;
  }

  function money(fen, cls) {
    return `<span class="money${cls ? ' ' + cls : ''}"><i>¥</i>${M.format(fen)}</span>`;
  }

  /* ---------- 轻提示，可带一个撤销按钮 ---------- */
  function toast(text, opts) {
    const o = opts || {};
    const root = document.getElementById('toast-root');
    root.innerHTML = `<div class="toast${o.tone === 'bad' ? ' is-bad' : ''}">` +
      `<span class="toast-text">${o.html ? text : esc(text)}</span>` +
      (o.actionLabel ? `<button class="toast-action" type="button">${esc(o.actionLabel)}</button>` : '') +
      `<button class="toast-x" type="button" aria-label="关闭提示">${icon('i-close')}</button></div>`;
    const box = root.querySelector('.toast');
    root.querySelector('.toast-x').onclick = closeToast;
    const btn = root.querySelector('.toast-action');
    if (btn) btn.onclick = function () { if (o.onAction) o.onAction(); closeToast(); };
    clearTimeout(toastTimer);
    toastTimer = setTimeout(closeToast, o.ms || (o.actionLabel ? 5200 : 2600));
    return box;
  }

  function closeToast() {
    const root = document.getElementById('toast-root');
    if (!root.firstChild) return;
    clearTimeout(toastTimer);
    root.innerHTML = '';
  }

  /* ---------- 底部弹层（桌面居中对话框） ---------- */
  function sheet(cfg) {
    const root = document.getElementById('sheet-root');
    const wrap = document.createElement('div');
    wrap.className = 'sheet-wrap';
    wrap.innerHTML = `<div class="sheet-backdrop" data-action="close-sheet"></div>` +
      `<div class="sheet${cfg.wide ? ' is-wide' : ''}" role="dialog" aria-modal="true" aria-label="${esc(cfg.title || '详情')}">` +
      `<div class="sheet-grab"></div>` +
      `<header class="sheet-head"><div class="sheet-titles"><h2>${esc(cfg.title || '')}</h2>` +
      (cfg.subtitle ? `<p>${cfg.subtitle}</p>` : '') + `</div>` +
      `<button class="icon-btn" type="button" data-action="close-sheet" aria-label="关闭">${icon('i-close')}</button></header>` +
      `<div class="sheet-body" id="sheet-body"></div>` +
      (cfg.footer ? `<footer class="sheet-foot">${cfg.footer}</footer>` : '') + `</div>`;
    root.appendChild(wrap);
    document.body.classList.add('has-sheet');
    requestAnimationFrame(function () { wrap.classList.add('is-open'); });

    const api = {
      el: wrap,
      body: wrap.querySelector('#sheet-body'),
      close: function () {
        wrap.classList.remove('is-open');
        setTimeout(function () {
          if (wrap.parentNode) wrap.parentNode.removeChild(wrap);
          if (!root.firstChild) document.body.classList.remove('has-sheet');
        }, 220);
        sheetStack = sheetStack.filter(function (s) { return s !== api; });
        if (cfg.onClose) cfg.onClose();
      }
    };
    sheetStack.push(api);
    api.body.innerHTML = cfg.body || '';
    if (cfg.onMount) cfg.onMount(api);
    const focusable = api.body.querySelector('[data-autofocus]') || api.body.querySelector('input, button');
    if (focusable && window.matchMedia('(min-width: 900px)').matches) focusable.focus();
    wrap.addEventListener('click', function (ev) {
      if (ev.target.closest('[data-action="close-sheet"]')) api.close();
    });
    return api;
  }

  function closeSheets() {
    sheetStack.slice().forEach(function (s) { s.close(); });
  }

  document.addEventListener('keydown', function (ev) {
    if (ev.key === 'Escape') {
      if (sheetStack.length) sheetStack[sheetStack.length - 1].close();
      else closeToast();
    }
  });

  function shake(el) {
    if (!el) return;
    el.classList.remove('is-shake');
    void el.offsetWidth;
    el.classList.add('is-shake');
  }

  function fieldError(slot, msg) {
    if (!slot) return;
    slot.innerHTML = msg ? icon('i-alert') + `<span>${esc(msg)}</span>` : '';
    slot.classList.toggle('is-on', !!msg);
  }

  function hasSheet() { return sheetStack.length > 0; }

  return { hasSheet: hasSheet, esc: esc, icon: icon, avatar: avatar, money: money, toast: toast, closeToast: closeToast, sheet: sheet, closeSheets: closeSheets, shake: shake, fieldError: fieldError };
})();
