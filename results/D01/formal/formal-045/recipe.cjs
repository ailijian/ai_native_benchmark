const {buildRecipe, tools} = require('../../../../runners/d01/recipe.cjs');

module.exports = s => {
  const {loc, within, click, type, choose} = tools(s);
  const home = async () => {
    if (!await loc('#month-total').isVisible()) await click('[data-view=overview]', '进入概览');
  };
  const records = async () => {
    if (!await loc('#search-input').isVisible()) await click('[data-view=bills]', '进入账单');
  };
  const rowFor = row => within('#all-bills-list .bill-row', row.note);
  const find = async row => {
    await records();
    await type('#search-input', row.note, '搜索账单备注');
    await s.observed(rowFor(row), '核对匹配的记录');
  };
  return buildRecipe(s, {
    home, total: '#month-total',
    category: (n, v) => s.money(within('.category-row', n).locator('.category-value strong'), v, n),
    member: (n, v) => s.money(within('.member-row', n).locator('.member-amount strong'), v, n),
    add: () => click(s.viewport === 'mobile' ? '#mobile-add' : '#add-expense', '记一笔'),
    amount: '#amount', date: '#expense-date', memberField: '#expense-member', note: '#expense-note',
    set: {category: v => s.click(within('.category-option', v), '选取类别 '+v)},
    read: {category: () => loc('.category-option.selected').innerText().then(v => v.trim().split(/\s+/).pop())},
    submit: '#expense-form button[type=submit]', errorFor: {amount: '#amount-error', date: '#toast.show'},
    close: () => click('#close-modal', '取消并返回'),
    find, edit: async row => { await find(row); await s.click(rowFor(row).locator('.edit-button'), '打开账单详情与编辑'); },
    countInitial: async () => { await home(); await s.check(/共\s*12\s*笔/.test(await s.observed(loc('#expense-count'), '本月笔数')), '仍有12笔账单'); },
    month: v => click(v === '2026-10' ? '#prev-month' : '#next-month', '切换概览月份'),
    otherMonthPaths: {popup:async v=>{
      await click('#month-picker','打开月份菜单');
      await click('#month-popover button[data-month="'+v+'"]','选择月份 '+v);
    },ledger: {
      select: async v => { await records(); await choose('#filter-month', v, '筛选账单月份'); },
      total: () => loc('#result-total')
    }}
  });
};
