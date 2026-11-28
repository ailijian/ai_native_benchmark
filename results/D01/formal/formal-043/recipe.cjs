const {buildRecipe, tools} = require('../../../../runners/d01/recipe.cjs');

module.exports = s => {
  const {loc, within, click, type, choose} = tools(s);
  const home = async () => {
    if (!await loc('#monthTotal').isVisible()) await click('[data-view=overview]', '进入概览');
  };
  const records = async () => {
    if (!await loc('#recordSearch').isVisible()) await click('[data-view=records]', '进入账单');
  };
  const rowFor = row => within('#recordsList .expense-item', row.note);
  const find = async row => {
    await records();
    await type('#recordSearch', row.note, '搜索账单备注');
    await s.observed(rowFor(row), '核对匹配的记录');
  };
  const ui=buildRecipe(s, {
    home, total: '#monthTotal',
    category: (n, v) => s.money(within('.rank-row', n).locator('strong'), v, n),
    member: (n, v) => s.money(within('.member-row', n).locator('strong'), v, n),
    add: () => click(s.viewport === 'mobile' ? '.mobile-add' : '.add-button', '记一笔'),
    amount: '#expenseAmount', date: '#expenseDate', memberField: '#expenseMember', note: '#expenseNote',
    set: {category: v => s.click(within('.category-choice', v), '选取类别 '+v)},
    read: {category: () => loc('.category-choice.selected span').innerText()},
    submit: '#expenseForm button[type=submit]', errorFor: {amount: '#amountError', date: '#dateError'},
    close: () => click('[data-close-dialog].icon-button', '取消并返回'),
    find, edit: async row => { await find(row); await s.click(rowFor(row).locator('.edit-button'), '打开账单详情与编辑'); },
    countInitial: async () => { await home(); await s.check(/^12\s*笔$/.test(await s.observed(loc('#monthCount'), '本月笔数')), '仍有12笔账单'); },
    month: v => type('#overviewMonth',v,'选择概览月份'),
    otherMonthPaths: {ledger: {
      select: async v => { await records(); await choose('#recordMonth', v, '筛选账单月份'); },
      total: () => loc('#resultTotal')
    }}
  });
  const submitInvalid=ui.submitInvalid;
  ui.submitInvalid=async key=>{
    if(key==='amount') s.log('read','提交前金额框实际显示 '+await ui.amount().inputValue());
    return submitInvalid(key);
  };
  return ui;
};
