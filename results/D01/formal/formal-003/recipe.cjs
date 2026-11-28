const {buildRecipe, tools} = require('../../../../runners/d01/recipe.cjs');

module.exports = s => {
  const {loc, within, click, type, choose} = tools(s);
  const home = async () => {
    if (!await loc('#monthTotal').isVisible()) await click('[data-view=overview]', '进入概览');
  };
  const records = async () => {
    if (!await loc('#recordSearch').isVisible()) await click('[data-view=records]', '进入账单');
  };
  const rowFor = row => within('#fullRecordList .transaction', row.note);
  const find = async row => {
    await records();
    await type('#recordSearch', row.note, '搜索账单备注');
    await s.observed(rowFor(row), '核对匹配的记录');
  };
  return buildRecipe(s, {
    home, total: '#monthTotal',
    category: (n, v) => s.money(within('.category-row', n).locator('.category-value'), v, n),
    member: (n, v) => s.money(within('.member-item', n).locator('.member-amount'), v, n),
    add: () => click(s.viewport === 'mobile' ? '#mobileAdd' : '#openAdd', '记一笔'),
    amount: '#amount', date: '#date', memberField: '#member', note: '#note',
    set: {category: v => s.click(within('.category-option', v), '选取类别 '+v)},
    read: {category: () => loc('.category-option.selected').innerText().then(v => v.trim().split(/\s+/).pop())},
    submit: '#expenseForm button[type=submit]', errorFor: {amount: '#amountError', date: '#formError'},
    close: () => click('#cancelModal', '取消并返回'),
    find, edit: async row => { await find(row); await s.click(rowFor(row), '打开账单详情与编辑'); },
    countInitial: async () => { await home(); await s.check((await s.observed(loc('#billCount'), '本月笔数')) === '12', '仍有12笔账单'); },
    month: v => click(v === '2026-10' ? '#prevMonth' : '#nextMonth', '切换概览月份'),
    otherMonthPaths: {ledger: {
      select: async v => { await records(); await choose('#recordMonth', v, '筛选账单月份'); },
      total: () => loc('#recordsTotal')
    }}
  });
};
