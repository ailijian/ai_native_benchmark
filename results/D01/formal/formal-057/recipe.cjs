const {buildRecipe, tools} = require('../../../../runners/d01/recipe.cjs');

module.exports = s => {
  const {loc, within, click, type} = tools(s);
  const total = '#total';
  const home = async () => {
    if (!await loc(total).isVisible()) await click('[data-view=overview]', '月度总览');
  };
  const rowFor = row => within('#bills tr', row.note);
  const find = async row => {
    if (!await loc('#search').isVisible()) await click('[data-view=bills]', '账单明细');
    await type('#search', row.note, '搜索账单备注');
    await s.observed(rowFor(row), '匹配账单');
  };
  const choose = (part, v) => s.click(within('#'+part+'-options button', v), '选择'+v);
  const selected = part => loc('#'+part+'-options [aria-pressed=true]').getAttribute(part==='category'?'data-category':'data-person');
  const ui=buildRecipe(s, {
    home, total,
    category: (n,v) => s.money(within('.legend-row',n).locator('strong'),v,n),
    member: (n,v) => s.money(within('.member-row',n).locator('.member-label strong'),v,n),
    add: () => click('#add','记一笔'), amount: '#amount', date: '#date', note: '#note',
    set: {category: v => choose('category', v), member: v => choose('member', v)},
    read: {category: () => selected('category'), member: () => selected('member')},
    submit: '#entry-form button[type=submit]', error: '#form-error',
    close: () => click('.icon-btn.close-dialog','取消并返回'),
    find, edit: async row => { await find(row); await s.click(rowFor(row).locator('.edit-btn'), '编辑匹配账单'); },
    countInitial: async () => {
      await home();
      const count = loc('#count');
      await s.check(/^12\s*笔$/.test(await s.observed(count,'本月记账笔数')), '仍有12笔账单');
    },
    month: v => click(v === '2026-10' ? '#prev-month' : '#next-month','切换月份'),
    otherMonthPaths:{today:v=>click(v==='2026-10'?'#prev-month':'#current-month','查看上月或回到本月')}
  });
  const submitInvalid=ui.submitInvalid;
  ui.submitInvalid=async key=>{
    if(key==='amount') s.log('read','提交前金额框实际显示 '+await ui.amount().inputValue());
    return submitInvalid(key);
  };
  return ui;
};
