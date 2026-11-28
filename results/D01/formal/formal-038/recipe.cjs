const {buildRecipe, tools} = require('../../../../runners/d01/recipe.cjs');

module.exports = s => {
  const {loc, within, click, type} = tools(s);
  const total = '.main-summary .summary-value';
  const home = async () => {
    if (!await loc(total).isVisible()) await click('[data-page=overview]', '月度总览');
  };
  const rowFor = row => within('#bills-body tr', row.note);
  const find = async row => {
    if (!await loc('#search').isVisible()) await click('[data-page=bills]', '账单明细');
    await type('#search', row.note, '搜索账单备注');
    await s.observed(rowFor(row), '匹配账单');
  };
  const choose = (part, v) => s.click(within('#'+part+'-options button', v), '选择'+v);
  const selected = part => loc('#'+part+'-options [aria-pressed=true]').innerText();
  return buildRecipe(s, {
    home, total,
    category: (n,v) => s.money(within('.legend-row',n).locator('.legend-amount'),v,n),
    member: (n,v) => s.money(within('.member-row',n).locator('.member-amount'),v,n),
    add: () => click('#add-expense','记一笔'), amount: '#amount', date: '#expense-date', note: '#note',
    set: {category: v => choose('category', v), member: v => choose('member', v)},
    read: {category: () => selected('category'), member: () => selected('member')},
    submit: '#expense-form button[type=submit]', error: '#form-error',
    close: () => click('#cancel-dialog','取消并返回'),
    find, edit: async row => { await find(row); await s.click(rowFor(row).locator('.edit-button'), '编辑匹配账单'); },
    countInitial: async () => {
      await home();
      const count = within('.summary-card','支出笔数').locator('.summary-value');
      await s.check(/^12\s*笔$/.test((await s.observed(count,'支出笔数笔数')).trim()), '仍有12笔账单');
    },
    month: v => click(v === '2026-10' ? '#prev-month' : '#next-month','切换月份'),
    otherMonthPaths: {ledger: {
      select: async v => {
        const filter=loc('#month-filter');
        await s.click(filter,'打开账单月份筛选');
        await s.page.keyboard.press('End');s.log('key','定位最后一个月份选项');
        await s.page.keyboard.press('Enter');s.log('key','确认月份筛选');
        const options=await filter.getByRole('option').allTextContents();
        s.log('read','账单月份菜单可选项 '+options.join(' / '));
        if(options.length===1 && options[0]==='当前月份') throw Object.assign(Error('账单月份下拉框仅有「当前月份」一项，打开后无法改选其他月份或跨月范围。'),{status:'fail'});
        await s.select(filter,{label:v==='2026-10'?'2026年10月':'2026年11月'},'选择账单月份');
      },total:()=>loc('#filtered-total strong')
    },today: v => click(v === '2026-10' ? '#prev-month' : '#this-month','查看上月或回到本月')}
  });
};
