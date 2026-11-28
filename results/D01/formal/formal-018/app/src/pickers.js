/* 选择器零件：分类、成员、日期、备注建议（记账页与修改页共用） */
window.HZ = window.HZ || {};

HZ.pickers = (function () {
  const U = HZ.ui;
  const D = HZ.date;

  function categoryHTML(selected, mode) {
    const cats = HZ.store.categories();
    const tiles = cats.map(function (c) {
      const on = c === selected;
      const color = HZ.store.categoryColor(c);
      return `<button type="button" class="${mode === 'tile' ? 'tile' : 'pill'}${on ? ' is-on' : ''}"` +
        ` data-action="pick-category" data-value="${U.esc(c)}" style="--c:${color}" aria-pressed="${on}">` +
        (mode === 'tile' ? `<span class="tile-ic">${U.icon(HZ.store.categoryIcon(c))}</span><span class="tile-name">${U.esc(c)}</span>`
          : `<span class="pill-dot" style="background:${color}"></span>${U.esc(c)}`) +
        `</button>`;
    }).join('');
    return `<div class="picker-grid${mode === 'tile' ? ' is-tile' : ' is-row'}">${tiles}` +
      `<button type="button" class="${mode === 'tile' ? 'tile is-add' : 'pill is-add'}" data-action="add-category" aria-label="新增分类">` +
      (mode === 'tile' ? `<span class="tile-ic">${U.icon('i-plus')}</span><span class="tile-name">新增</span>` : `${U.icon('i-plus')}分类`) +
      `</button></div>`;
  }

  function memberHTML(selected, mode) {
    const names = HZ.store.members();
    const items = names.map(function (n) {
      const on = n === selected;
      return `<button type="button" class="pill pill-member${on ? ' is-on' : ''}" data-action="pick-member" data-value="${U.esc(n)}"` +
        ` style="--c:${HZ.store.memberColor(n)}" aria-pressed="${on}">${U.avatar(n, 'xs')}${U.esc(n)}</button>`;
    }).join('');
    return `<div class="picker-grid is-row">${items}` +
      `<button type="button" class="pill is-add" data-action="add-member">${U.icon('i-plus')}成员</button></div>`;
  }

  function dateHTML(value) {
    const today = D.today();
    const y = D.toISO(new Date(Date.now() - 86400000));
    const d = D.fromISO(value);
    const week = d ? D.WEEK[d.getDay()] : '';
    return `<div class="date-picker">` +
      `<button type="button" class="pill${value === today ? ' is-on' : ''}" data-action="pick-date" data-value="${today}">今天</button>` +
      `<button type="button" class="pill${value === y ? ' is-on' : ''}" data-action="pick-date" data-value="${y}">昨天</button>` +
      `<label class="date-field${value !== today && value !== y ? ' is-on' : ''}">` +
      `${U.icon('i-cal')}<input type="date" value="${U.esc(value)}" data-action="set-date" aria-label="账单日期">` +
      `<span class="date-text">${week}</span></label></div>`;
  }

  function noteHTML(value, category, member) {
    const tips = category ? HZ.store.recentNotes(category, member) : [];
    return `<div class="note-row">` +
      `<label class="note-field"><span class="note-tag">备注</span>` +
      `<input type="text" id="note-input" maxlength="40" placeholder="选填，例如：买菜、加油" value="${U.esc(value)}"></label>` +
      (tips.length ? `<div class="note-tips">` + tips.map(function (t) {
        return `<button type="button" class="tip" data-action="use-note" data-value="${U.esc(t)}">${U.esc(t)}</button>`;
      }).join('') + `</div>` : '') + `</div>`;
  }

  /* 新增成员 / 分类：弹层输入，校验名称后回传 */
  function openAdd(kind, cb) {
    const word = kind === 'member' ? '家庭成员' : '支出分类';
    const list = kind === 'member' ? HZ.store.members() : HZ.store.categories();
    const s = U.sheet({
      title: '新增' + word,
      subtitle: `会出现在记账选项里，也会跟着账单一起更新`,
      body: `<label class="form-row"><span>${word}名字</span>` +
        `<input type="text" id="nk-input" maxlength="6" placeholder="2-6 个字，例如${kind === 'member' ? '“奶奶”' : '“宠物”'}" data-autofocus></label>` +
        `<p class="existing">已有：${list.map(U.esc).join('、') || '暂无'}</p>` +
        `<div class="err-slot" id="nk-err"></div>`,
      footer: `<button class="btn btn-ghost" data-action="close-sheet">取消</button>` +
        `<button class="btn btn-primary" id="nk-ok">添加</button>`,
      onMount: function (api) {
        const input = api.body.querySelector('#nk-input');
        const err = api.body.querySelector('#nk-err');
        function ok() {
          const name = input.value.trim();
          const res = kind === 'member' ? HZ.store.addMember(name) : HZ.store.addCategory(name);
          if (!res.ok) { U.fieldError(err, res.reason); U.shake(input); return; }
          api.close();
          U.toast('已添加' + word + '「' + res.name + '」');
          if (cb) cb(res.name);
        }
        api.el.querySelector('#nk-ok').onclick = ok;
        input.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); ok(); } });
        input.addEventListener('input', function () { U.fieldError(err, ''); });
      }
    });
    return s;
  }

  return { categoryHTML: categoryHTML, memberHTML: memberHTML, dateHTML: dateHTML, noteHTML: noteHTML, openAdd: openAdd };
})();
