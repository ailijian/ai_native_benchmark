/* 记一笔：分类、成员、日期选一下，数字键盘直接输金额，一下就能存 */
window.HZ = window.HZ || {};
HZ.views = HZ.views || {};

HZ.views.add = (function () {
  const U = HZ.ui;
  const P = HZ.pickers;
  const D = HZ.date;
  const M = HZ.money;

  const draft = { raw: '', category: '', member: '', note: '', date: D.today() };

  /* 键盘输入的是“分”：1234 -> 12.34；带小数点时按小数处理 */
  function rawToFen(raw) {
    if (!raw) return 0;
    const p = String(raw).split('.');
    const dec = ((p[1] || '') + '00').slice(0, 2);
    return (parseInt(p[0] || '0', 10) * 100) + parseInt(dec, 10);
  }

  function press(key) {
    const hint = document.getElementById('ro-hint');
    function say(t) { if (hint) { hint.textContent = t; hint.classList.add('is-flash'); setTimeout(function () { hint.classList.remove('is-flash'); }, 900); } }
    if (/^\d$/.test(key)) {
      if (draft.raw.length >= 10) return say('金额已经很大了');
      draft.raw = (draft.raw === '0' || draft.raw === '') ? key : draft.raw + key;
      if (draft.raw.indexOf('.') === -1) draft.raw = draft.raw.replace(/^0+(?=\d)/, '');
      return sync();
    }
    if (key === '.') {
      if (draft.raw.indexOf('.') !== -1) return say('只能有一个小数点');
      draft.raw = (draft.raw || '0') + '.';
      return sync();
    }
    if (key === 'del') { draft.raw = draft.raw.slice(0, -1); return sync(); }
    if (key === 'clear') { draft.raw = ''; return sync(); }
    return undefined;
  }

  function fen() { return rawToFen(draft.raw); }

  function sync() {
    const num = document.getElementById('ro-num');
    const save = document.querySelector('.key-save .ks-text');
    if (num) num.textContent = M.format(fen());
    if (num) num.classList.toggle('is-zero', fen() === 0);
    if (save) save.textContent = fen() > 0 ? '保存 ' + M.yuan(fen()) : '保存';
    U.fieldError(document.getElementById('err-amount'), '');
    return draft.raw;
  }

  const HINT_KEY = 'huazhang-hint-v1';
  function hintHTML() {
    let off = false;
    try { off = !!localStorage.getItem(HINT_KEY); } catch (e) { off = false; }
    if (off) return '';
    return `<div class="hint-bar">${U.icon('i-info')}<span>示例账单已经放进来了，可以直接改；所有记录只存在这台设备的浏览器里。</span>` +
      `<button type="button" class="hint-x" data-action="dismiss-hint" aria-label="关闭提示">${U.icon('i-close')}</button></div>`;
  }

  function render() {
    const cur = HZ.stats.month(D.monthKey(D.today()));
    if (!draft.member && HZ.store.members().length === 1) draft.member = HZ.store.members()[0];
    return `<div class="add-layout">
      ${hintHTML()}
      <section class="card">
        <div class="strip">
          <span class="strip-month">${D.monthLabel(D.monthKey(D.today()))}已记</span>
          <b>${M.yuan(cur.totalFen)}</b>
          <span class="strip-sub">${cur.count} 笔</span>
          <button type="button" class="link-btn" data-action="goto-overview">看本月去向 ›</button>
        </div>
        <div class="field-block" id="blk-category">
          <div class="field-label">花在什么上</div>
          ${P.categoryHTML(draft.category, 'tile')}
          <div class="err-slot" id="err-category"></div>
        </div>
        <div class="field-block" id="blk-member">
          <div class="field-label">谁花的钱</div>
          ${P.memberHTML(draft.member)}
          <div class="err-slot" id="err-member"></div>
        </div>
        <div class="field-block">
          <div class="field-label">哪一天</div>
          ${P.dateHTML(draft.date)}
        </div>
        <div class="field-block">
          ${P.noteHTML(draft.note, draft.category, draft.member)}
        </div>
      </section>

      <section class="card pad-card">
        <div class="readout">
          <span class="ro-cur">¥</span><span class="ro-num is-zero" id="ro-num">0.00</span>
        </div>
        <p class="ro-hint" id="ro-hint">这笔钱花在了哪儿？边输边看</p>
        <div class="err-slot" id="err-amount"></div>
        <div class="keypad" role="group" aria-label="金额键盘">
          ${['1', '2', '3', 'del', '4', '5', '6', 'clear', '7', '8', '9', '.'].map(function (k) {
            if (k === 'del') return `<button type="button" class="key k-fn" data-key="del" aria-label="退格">${U.icon('i-backspace')}</button>`;
            if (k === 'clear') return `<button type="button" class="key k-fn" data-key="clear">清空</button>`;
            if (k === '.') return `<button type="button" class="key k-fn" data-key="dot">.</button>`;
            return `<button type="button" class="key k-num" data-key="${k}">${k}</button>`;
          }).join('')}
          <button type="button" class="key k-num k-wide" data-key="0">0</button>
          <button type="button" class="key k-save" data-key="save"><span class="ks-text">保存</span></button>
        </div>
      </section>
    </div>`;
  }

  function save() {
    const errA = document.getElementById('err-amount');
    const errC = document.getElementById('err-category');
    const errM = document.getElementById('err-member');
    if (fen() <= 0) {
      U.fieldError(errA, draft.raw ? '金额要大于 0' : '先用键盘输入金额');
      U.shake(document.getElementById('ro-num'));
      return;
    }
    if (!draft.category) {
      U.fieldError(errC, '选一个分类，月底才好统计');
      U.shake(document.getElementById('blk-category'));
      return;
    }
    if (!draft.member) {
      U.fieldError(errM, '选一位家庭成员');
      U.shake(document.getElementById('blk-member'));
      return;
    }
    if (!D.isValid(draft.date)) {
      U.fieldError(errA, '日期不正确');
      return;
    }
    const rec = HZ.store.add({
      date: draft.date, member: draft.member, category: draft.category,
      amountFen: fen(), note: draft.note
    });
    const snap = { raw: draft.raw, fen: fen(), category: draft.category };
    draft.raw = '';
    draft.note = '';
    const noteInput = document.getElementById('note-input');
    if (noteInput) noteInput.value = '';
    HZ.app.refresh();
    U.toast(`已记下 ${rec.category} ${M.yuan(rec.amountFen)}`, {
      html: false,
      actionLabel: '撤销',
      onAction: function () {
        HZ.store.remove(rec.id);
        draft.raw = String(snap.raw);
        HZ.app.refresh();
        U.toast('已撤销这笔记录，可以再改');
      }
    });
  }

  function mount() {
    sync();
    document.querySelectorAll('.keypad .key').forEach(function (b) {
      b.onclick = function () {
        const k = b.dataset.key;
        if (k === 'save') return save();
        press(k);
        b.classList.add('is-tap');
        setTimeout(function () { b.classList.remove('is-tap'); }, 130);
      };
    });
    document.querySelectorAll('[data-action="pick-category"]').forEach(function (b) {
      b.onclick = function () { draft.category = b.dataset.value; reRender(); };
    });
    document.querySelectorAll('[data-action="pick-member"]').forEach(function (b) {
      b.onclick = function () { draft.member = b.dataset.value; reRender(); };
    });
    document.querySelectorAll('[data-action="pick-date"]').forEach(function (b) {
      b.onclick = function () { draft.date = b.dataset.value; reRender(); };
    });
    const sd = document.querySelector('[data-action="set-date"]');
    if (sd) sd.onchange = function () {
      if (!D.isValid(sd.value)) { U.fieldError(document.getElementById('err-member'), '日期格式不正确'); return; }
      draft.date = sd.value;
      reRender();
    };
    document.querySelectorAll('[data-action="use-note"]').forEach(function (b) {
      b.onclick = function () { draft.note = b.dataset.value; const n = document.getElementById('note-input'); if (n) n.value = draft.note; };
    });
    const ni = document.getElementById('note-input');
    if (ni) ni.oninput = function () { draft.note = ni.value; };
    document.querySelector('[data-action="add-category"]').onclick = function () {
      P.openAdd('category', function (name) { draft.category = name; reRender(); });
    };
    document.querySelector('[data-action="add-member"]').onclick = function () {
      P.openAdd('member', function (name) { draft.member = name; reRender(); });
    };
    const hint = document.querySelector('[data-action="dismiss-hint"]');
    if (hint) hint.onclick = function () {
      try { localStorage.setItem(HINT_KEY, '1'); } catch (e) {}
      const bar = document.querySelector('.hint-bar');
      if (bar) bar.parentNode.removeChild(bar);
    };
    if (ni) ni.onkeydown = function (e) { if (e.key === 'Enter') { e.preventDefault(); save(); } };
  }

  /* 只重绘选择区，保住键盘手感 */
  function reRender() {
    const host = document.getElementById('view');
    host.innerHTML = render();
    mount();
    HZ.app.updateNav();
  }

  function onKey(ev) {
    if (!HZ.app || HZ.app.current !== 'add') return;
    if (HZ.ui.hasSheet && HZ.ui.hasSheet()) return;
    const t = ev.target;
    if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA')) return;
    if (/^\d$/.test(ev.key)) { press(ev.key); ev.preventDefault(); }
    else if (ev.key === '.') { press('.'); ev.preventDefault(); }
    else if (ev.key === 'Backspace') { press('del'); ev.preventDefault(); }
    else if (ev.key === 'Enter') { save(); ev.preventDefault(); }
  }

  return { render: render, mount: mount, title: '记一笔', reRender: reRender, onKey: onKey };
})();
