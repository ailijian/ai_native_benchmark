/* 修改 / 删除一笔账：记错了随时能找到、随时能改 */
window.HZ = window.HZ || {};

HZ.editor = (function () {
  const U = HZ.ui;
  const P = HZ.pickers;
  const D = HZ.date;
  const M = HZ.money;

  function open(id) {
    const rec = HZ.store.get(id);
    if (!rec) { U.toast('这笔账已经不在了', { tone: 'bad' }); return null; }

    const form = {
      amount: M.format(rec.amountFen),
      category: rec.category,
      member: rec.member,
      date: rec.date,
      note: rec.note || ''
    };

    function metaHTML(r) {
      const created = String(r.createdAt || '').slice(0, 10);
      return `记于 ${D.dayLabel(r.date)}` +
        `${r.edits ? ' · 已修改 ' + r.edits + ' 次' : ''}` +
        `${created ? ' · 首次记录 ' + created : ''}`;
    }

    const api = U.sheet({
      title: '修改这笔支出',
      subtitle: metaHTML(rec),
      wide: true,
      body: '',
      footer: `<button class="btn btn-danger-ghost" id="ed-del">${U.icon('i-trash')}删除</button>` +
        `<span class="foot-spacer"></span>` +
        `<button class="btn btn-primary" id="ed-save">保存修改</button>`,
      onMount: function (a) { render(a); saveHandler(a); delHandler(a); }
    });

    function render(a) {
      a.body.innerHTML =
        `<label class="form-row"><span>金额</span>` +
        `<div class="amount-field"><i>¥</i><input type="text" inputmode="decimal" id="ed-amount" value="${U.esc(form.amount)}" autocomplete="off"></div></label>` +
        `<div class="err-slot" id="ed-err"></div>` +
        `<div class="form-row"><span>分类</span>${P.categoryHTML(form.category, 'pill')}</div>` +
        `<div class="form-row"><span>谁花的</span>${P.memberHTML(form.member)}</div>` +
        `<div class="form-row"><span>日期</span>${P.dateHTML(form.date)}</div>` +
        `<div class="form-row"><span>备注</span>${P.noteHTML(form.note, form.category, form.member)}</div>`;

      const err = a.body.querySelector('#ed-err');
      const amountInput = a.body.querySelector('#ed-amount');
      const noteInput = a.body.querySelector('#note-input');
      amountInput.oninput = function () { U.fieldError(err, ''); };
      if (noteInput) noteInput.oninput = function () { form.note = noteInput.value; };

      a.body.querySelectorAll('[data-action="pick-category"]').forEach(function (b) {
        b.onclick = function () { form.category = b.dataset.value; render(a); };
      });
      a.body.querySelectorAll('[data-action="pick-member"]').forEach(function (b) {
        b.onclick = function () { form.member = b.dataset.value; render(a); };
      });
      a.body.querySelectorAll('[data-action="pick-date"]').forEach(function (b) {
        b.onclick = function () { form.date = b.dataset.value; render(a); };
      });
      a.body.querySelectorAll('[data-action="use-note"]').forEach(function (b) {
        b.onclick = function () { form.note = b.dataset.value; if (noteInput) noteInput.value = form.note; };
      });
      const di = a.body.querySelector('[data-action="set-date"]');
      if (di) di.onchange = function () {
        if (!D.isValid(di.value)) { U.fieldError(err, '日期格式不正确，例如 2026-11-05'); return; }
        form.date = di.value;
        render(a);
      };
      const addCat = a.body.querySelector('[data-action="add-category"]');
      if (addCat) addCat.onclick = function () { P.openAdd('category', function (n) { form.category = n; render(a); }); };
      const addMem = a.body.querySelector('[data-action="add-member"]');
      if (addMem) addMem.onclick = function () { P.openAdd('member', function (n) { form.member = n; render(a); }); };
    }

    function saveHandler(a) {
      a.el.querySelector('#ed-save').onclick = function () {
        const err = a.body.querySelector('#ed-err');
        const parsed = M.parse(a.body.querySelector('#ed-amount').value);
        if (!parsed.ok) { U.fieldError(err, parsed.reason); U.shake(a.body.querySelector('#ed-amount')); return; }
        if (!form.category) { U.fieldError(err, '请选择一个分类'); return; }
        if (!form.member) { U.fieldError(err, '请选择是谁花的'); return; }
        if (!D.isValid(form.date)) { U.fieldError(err, '请选择正确的日期'); return; }
        const noteEl = a.body.querySelector('#note-input');
        HZ.store.update(rec.id, {
          amountFen: parsed.fen, category: form.category, member: form.member,
          date: form.date, note: noteEl ? noteEl.value : form.note
        });
        a.close();
        U.toast(`已更新：${form.category} ${M.yuan(parsed.fen)}`);
        HZ.app.refresh();
      };
    }

    function delHandler(a) {
      const btn = a.el.querySelector('#ed-del');
      const origin = btn.innerHTML;
      let armed = false;
      let timer = null;
      btn.onclick = function () {
        if (!armed) {
          armed = true;
          btn.classList.add('is-armed');
          btn.innerHTML = U.icon('i-alert') + '再点一次确认删除';
          timer = setTimeout(function () {
            armed = false;
            btn.classList.remove('is-armed');
            btn.innerHTML = origin;
          }, 4000);
          return;
        }
        clearTimeout(timer);
        const removed = HZ.store.remove(rec.id);
        a.close();
        HZ.app.refresh();
        if (removed) {
          U.toast(`已删除 ${removed.record.category} ${M.yuan(removed.record.amountFen)}`, {
            actionLabel: '撤销',
            onAction: function () {
              HZ.store.reinstate(removed.record, removed.index);
              HZ.app.refresh();
              U.toast('已恢复这笔账');
            }
          });
        }
      };
    }

    return api;
  }

  return { open: open };
})();
