const {buildRecipe, tools} = require('../../../../runners/d01/recipe.cjs');

module.exports = s => {
  const {loc, within, click, type, choose} = tools(s);
  const home = async () => { if (!await loc('#totalAmount').isVisible()) await click('[data-view=overview]','本月总览'); };
  const ledger = async () => { if (!await loc('#searchInput').isVisible()) await click('[data-view=bills]','全部账单'); };
  const rowFor = row => within('.bill-item',row.note);
  const find = async row => {
    await ledger();
    await type('#searchInput',row.note,'搜索账单备注');
    await s.observed(rowFor(row),'匹配账单');
  };
  const category = async (name, value) => {
    await home();
    const item = within('.category-row',name);
    if (await item.isVisible()) return s.money(item.locator('b'),value,name);
    await ledger();
    await choose('#filterMonth','2026-11','选择11月');
    await choose('#filterCategory',name,'按类别筛选');
    await s.money(loc('#resultTotal'),value,name+'账单小计');
    await click('#clearFilters','重置账单筛选');
    await home();
  };
  return buildRecipe(s, {
    home, total: '#totalAmount', category,
    member: (n,v) => s.money(within('.member-row',n).locator('.member-amount b'),v,n),
    add: () => click(s.viewport==='mobile' ? '.mobile-add' : '.top-add','记一笔'),
    amount: '#amountInput', date: '#dateInput', memberField: '#memberInput', note: '#noteInput',
    set: {category: v => s.click(within('.category-choice',v), '选择'+v)},
    read: {category: () => loc('.category-choice:has(:checked)').innerText().then(v => v.replace(/[^\u4e00-\u9fff]/g,''))},
    submit: '#saveExpense', errorFor: {amount: '#amountError', date: '#toast.show'}, close: () => click('#cancelModal','取消'),
    find, edit: async row => { await find(row); await s.click(rowFor(row).locator('.edit-btn'),'修改账单'); },
    countInitial: async () => s.check(/^12\s*笔$/.test(await s.observed(loc('#billCount'),'本月笔数')),'仍有12笔账单'),
    month: async v => {
      if (await loc('#prevMonth').isVisible()) return click(v==='2026-10' ? '#prevMonth' : '#nextMonth','切换概览月份');
      await click('#monthLabel','打开概览月份选择器');
      await type('#monthPicker',v,'选择月份');
      await s.page.keyboard.press('Escape');
      s.log('key','关闭月份选择器');
    },
    otherMonthPaths: {ledger: {select: async v => { await ledger(); await choose('#filterMonth',v,'账单月份'); }, total: () => loc('#resultTotal')}}
  });
};
