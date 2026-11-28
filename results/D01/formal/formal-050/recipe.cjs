const {buildRecipe, tools} = require('../../../../runners/d01/recipe.cjs');

module.exports = s => {
  const {loc, within, click, type} = tools(s);
  const total = '#month-total';
  const home = async () => {
    if (!await loc(total).isVisible()) await click('[data-view=overview]', '月度总览');
  };
  const rowFor = row => within('#bill-rows tr', row.note);
  const find = async row => {
    if (!await loc('#search').isVisible()) await click('[data-view=bills]', '账单明细');
    await type('#search', row.note, '搜索账单备注');
    await s.observed(rowFor(row), '匹配账单');
  };
  const choose = (part, v) => s.click(within('#'+part+'-options button', v), '选择'+v);
  const selected = part => loc('#'+part+'-options [aria-pressed=true]').innerText();
  const ui=buildRecipe(s, {
    home, total,
    category: (n,v) => s.money(within('.legend-row',n).locator('.value'),v,n),
    member: (n,v) => s.money(within('.member-row',n).locator('.member-line b'),v,n),
    add: () => click('#add','记一笔'), amount: '#amount', date: '#expense-date', note: '#note',
    set: {category: v => choose('category', v), member: v => choose('member', v)},
    read: {category: () => selected('category'), member: () => selected('member')},
    submit: '#expense-form button[type=submit]', error: '#form-error',
    close: () => click('#cancel','取消并返回'),
    find, edit: async row => { await find(row); await s.click(rowFor(row).locator('.edit-btn'), '编辑匹配账单'); },
    countInitial: async () => {
      await home();
      const count = loc('#record-count');
      await s.check((await s.observed(count,'本月记账笔数'))==='12', '仍有12笔账单');
    },
    month: v => click(v === '2026-10' ? '#prev-month' : '#next-month','切换月份'),
  });
  const submitInvalid=ui.submitInvalid;
  ui.submitInvalid=async key=>{
    if(key==='amount') s.log('read','提交前金额框实际显示 '+await ui.amount().inputValue());
    return submitInvalid(key);
  };
  return ui;
};
