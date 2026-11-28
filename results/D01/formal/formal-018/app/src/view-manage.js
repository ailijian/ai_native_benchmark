/* 成员与分类管理：家里多一个人、多一类开销，随时能调 */
window.HZ = window.HZ || {};

HZ.manage = (function () {
  const U = HZ.ui;
  const M = HZ.money;

  function hexa(hex, a) {
    const n = parseInt(String(hex).slice(1), 16);
    return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${a})`;
  }

  function sectionHTML(kind) {
    const isMember = kind === 'member';
    const names = isMember ? HZ.store.members() : HZ.store.categories();
    const usage = HZ.store.usageMap(kind);
    const rows = names.map(function (n) {
      const cnt = usage[n] || 0;
      const badge = isMember
        ? U.avatar(n, 'sm')
        : `<span class="mg-ic" style="background:${hexa(HZ.store.categoryColor(n), .15)};color:${HZ.store.categoryColor(n)}">${U.icon(HZ.store.categoryIcon(n))}</span>`;
      return `<li class="mg-row">${badge}<span class="mg-name">${U.esc(n)}</span>` +
        `<span class="mg-stat">${cnt ? cnt + ' 笔 · ' + M.yuan(HZ.store.fenByKind(kind, n)) : '还没用过'}</span>` +
        `<button class="mini-btn" data-action="mg-rename" data-kind="${kind}" data-value="${U.esc(n)}">改名</button>` +
        `<button class="mini-btn is-danger" data-action="mg-remove" data-kind="${kind}" data-value="${U.esc(n)}"${cnt ? ' aria-disabled="true"' : ''} aria-label="删除 ${U.esc(n)}">${U.icon('i-trash')}</button></li>`;
    }).join('');
    return `<section class="mg-sec"><h3>${isMember ? '家庭成员' : '支出分类'}</h3><ul class="mg-list">${rows}</ul>` +
      `<div class="mg-add"><input type="text" maxlength="6" id="mg-new-${kind}" placeholder="${isMember ? '新成员名字' : '新分类名字'}">` +
      `<button class="btn btn-ghost btn-sm" data-action="mg-add" data-kind="${kind}">${U.icon('i-plus')}添加</button>` +
      `<div class="err-slot" id="mg-err-${kind}"></div></div></section>`;
  }

  function bodyHTML() {
    const s = HZ.stats.overall();
    return {
      body: `<p class="mg-note">成员和分类跟着账单走：记账时新加的名字，会出现在这里；这里的名字也会出现在记账选项里。</p>` +
        sectionHTML('member') + sectionHTML('category') +
        `<section class="mg-sec"><h3>数据</h3>
          <p class="mg-desc">账单只存在这台设备的浏览器里，关掉网页也不会丢；不需要账号，也不会上传到任何地方。</p>
          <div class="mg-data">
            <button class="btn btn-ghost btn-sm" data-action="mg-sample">恢复示例账单</button>
            <button class="btn btn-danger-ghost btn-sm" data-action="mg-clear">清空所有账单</button>
          </div>
          <div class="err-slot" id="mg-err-data"></div>
        </section>`,
      subtitle: `已记录 <b>${s.count}</b> 笔 · <b>${M.yuan(s.totalFen)}</b>`
    };
  }

  function open() {
    let api = null;

    function full(a) {
      const host = a || api;
      const parts = bodyHTML();
      host.body.innerHTML = parts.body;
      host.el.querySelector('.sheet-titles p').innerHTML = parts.subtitle;
      wire(host);
    }

    api = U.sheet({
      title: '管理账本',
      subtitle: '',
      wide: true,
      body: '',
      footer: `<button class="btn btn-primary" data-action="close-sheet">完成</button>`,
      onMount: full
    });

    function add(kind, host) {
      const input = host.body.querySelector('#mg-new-' + kind);
      const err = host.body.querySelector('#mg-err-' + kind);
      const res = kind === 'member' ? HZ.store.addMember(input.value) : HZ.store.addCategory(input.value);
      if (!res.ok) { U.fieldError(err, res.reason); U.shake(input); return; }
      U.fieldError(err, '');
      input.value = '';
      full(host);
      HZ.app.refresh();
      U.toast(`已添加「${res.name}」`);
    }

    /* 危险操作采用二段确认，不弹窗打断 */
    function arm(btn, verb, fn) {
      if (btn.dataset.armed) { fn(); return; }
      if (!btn.dataset.label) btn.dataset.label = btn.textContent;
      btn.dataset.armed = '1';
      btn.textContent = '再点一次' + verb;
      setTimeout(function () {
        if (!btn.dataset.armed) return;
        delete btn.dataset.armed;
        btn.textContent = btn.dataset.label;
      }, 4000);
    }

    function wire(host) {
      host.body.querySelectorAll('[data-action="mg-add"]').forEach(function (b) {
        b.onclick = function () { add(b.dataset.kind, host); };
      });
      ['member', 'category'].forEach(function (kind) {
        const input = host.body.querySelector('#mg-new-' + kind);
        if (input) input.onkeydown = function (e) { if (e.key === 'Enter') { e.preventDefault(); add(kind, host); } };
      });
      host.body.querySelectorAll('[data-action="mg-rename"]').forEach(function (b) {
        b.onclick = function () { rename(b.dataset.kind, b.dataset.value, host); };
      });
      host.body.querySelectorAll('[data-action="mg-remove"]').forEach(function (b) {
        b.onclick = function () {
          const kind = b.dataset.kind, name = b.dataset.value;
          const used = HZ.store.usage(kind, name);
          if (used) { U.toast(`“${name}”还有 ${used} 笔账单在用，先把这些账改到别的${kind === 'member' ? '成员' : '分类'}`, { tone: 'bad' }); return; }
          const list = kind === 'member' ? HZ.store.members() : HZ.store.categories();
          if (list.length <= 1) { U.toast(`至少保留一个${kind === 'member' ? '成员' : '分类'}`, { tone: 'bad' }); return; }
          if (kind === 'member') HZ.store.removeMember(name); else HZ.store.removeCategory(name);
          full(host);
          HZ.app.refresh();
          U.toast(`已删除「${name}」`);
        };
      });
      const samp = host.body.querySelector('[data-action="mg-sample"]');
      if (samp) samp.onclick = function () {
        arm(samp, '确认恢复', function () {
          HZ.store.resetToSample();
          full(host);
          HZ.app.refresh();
          U.toast('已恢复到示例账单');
        });
      };
      const clr = host.body.querySelector('[data-action="mg-clear"]');
      if (clr) clr.onclick = function () {
        arm(clr, '确认清空', function () {
          const backup = HZ.store.peek().expenses.slice();
          HZ.store.clearAll();
          full(host);
          HZ.app.refresh();
          U.toast('已清空全部账单', {
            actionLabel: '撤销',
            onAction: function () {
              backup.forEach(function (e) { HZ.store.reinstate(e, 0); });
              HZ.app.refresh();
              full(host);
              U.toast('已恢复账单');
            }
          });
        });
      };
    }

    function rename(kind, from, host) {
      U.sheet({
        title: '改名字',
        subtitle: `“${U.esc(from)}” 改为`,
        body: `<label class="form-row"><span>新名字</span><input type="text" maxlength="6" id="rn-input" value="${U.esc(from)}" data-autofocus></label>` +
          `<p class="mg-desc">已经记下的账单会一起改成新名字，统计同步更新。</p><div class="err-slot" id="rn-err"></div>`,
        footer: `<button class="btn btn-ghost" data-action="close-sheet">取消</button><button class="btn btn-primary" id="rn-ok">保存</button>`,
        onMount: function (a2) {
          const input = a2.body.querySelector('#rn-input');
          input.select();
          a2.el.querySelector('#rn-ok').onclick = function () {
            const res = kind === 'member' ? HZ.store.renameMember(from, input.value) : HZ.store.renameCategory(from, input.value);
            if (!res.ok) { U.fieldError(a2.body.querySelector('#rn-err'), res.reason); U.shake(input); return; }
            a2.close();
            full(host);
            HZ.app.refresh();
            U.toast('已改名，相关账单同步更新');
          };
        }
      });
    }

    return api;
  }

  return { open: open };
})();
